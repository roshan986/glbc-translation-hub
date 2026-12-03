import {
  collection,
  doc,
  getDoc,
  getDocFromCache,
  getDocs,
  getDocsFromCache,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  writeBatch,
  serverTimestamp,
  increment,
  Timestamp,
  deleteField,
  type DocumentReference,
  type DocumentData,
  type DocumentSnapshot,
  type Query,
  type QuerySnapshot,
  type WriteBatch
} from 'firebase/firestore';
import { db } from './firebase';
import type {
  VerseItem,
  TeamMember,
  BookAnalytics,
  ReviewerRole,
  CommentItem,
  DisciplineKey,
  TeamPermissionsMap,
  VerseConfirms,
  VerseReviews,
  ParsedImportVerse,
  MemberScope,
  ActivityThreadDoc,
  ActivityEventDoc,
  UserNotificationState,
  NotificationDiscipline,
  NotificationEventType
} from '../types';
import { computeVerseApprovals, isMemberScopedToVerse, sanitizeEmailKey } from '../utils/approvalEngine';
import { buildActivityThreadId } from '../utils/notificationEngine';
import { computeBookAnalyticsFromDocs } from '../utils/analyticsHelpers';
import { parseAllReviewsToComments } from '../utils/commentSync';
import { getBookTotalVerses, getBookChaptersCount, getKjvVerse, mergeWithCanonicalChapter } from './kjvService';
import { getRoleAvatarColor } from '../utils/userUtils';

// Test artifacts identified during Testing/testing.docx audit (VULN-02)
const TEST_ARTIFACT_NAMES = ['dr. paul', 'anita', 'fr. thomas', 'glbc coordinator (demo)'];

export function isTestArtifactAuthor(name?: string): boolean {
  if (!name) return false;
  const clean = name.trim().toLowerCase();
  return TEST_ARTIFACT_NAMES.some((t) => clean === t || clean.startsWith(t + ' '));
}

export function bookIdFromName(book: string): string {
  return book.trim().toLowerCase().replace(/\s+/g, '_');
}

export function verseIdFromChapterVerse(chapter: number, verseNumber: number): string {
  return `${chapter}_${verseNumber}`;
}

export function roleToDisciplineKey(role: ReviewerRole | string): DisciplineKey | 'final' | 'drafter' {
  const r = String(role || '').toUpperCase();
  if (r.includes('TECH')) return 'tech';
  if (r.includes('STYLE') || r.includes('LANG')) return 'style';
  if (r.includes('ORTHO')) return 'ortho';
  if (r.includes('THEO')) return 'theo';
  if (r.includes('COMM')) return 'comm';
  if (r.includes('FINAL')) return 'final';
  return 'drafter';
}

export function disciplineKeyToRoleName(key: DisciplineKey | 'final'): string {
  switch (key) {
    case 'tech':
      return 'Technical Reviewer';
    case 'style':
      return 'Style & Language Reviewer';
    case 'ortho':
      return 'Orthographic Reviewer';
    case 'theo':
      return 'Theological Reviewer';
    case 'comm':
      return 'Committee';
    case 'final':
      return 'Final Editor';
  }
}

export function deriveVerseStatus(confirms: Partial<VerseConfirms>): VerseItem['status'] {
  if (confirms.final) return 'Done';
  if (confirms.comm) return 'Needs Final';
  if (confirms.tech && confirms.style && confirms.ortho && confirms.theo) return 'Awaiting Committee';
  if (confirms.tech || confirms.style || confirms.ortho || confirms.theo) return 'Under Review';
  if (confirms.drafter) return 'Awaiting Review';
  return 'Not Started';
}

function formatFirestoreTimestamp(ts: unknown): string {
  if (!ts) return 'Saved in Firestore';
  if (typeof ts === 'string') return ts;
  if (ts instanceof Timestamp) {
    return ts.toDate().toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }
  if (typeof (ts as { toDate?: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate().toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }
  return 'Saved in Firestore';
}

export function getBackendMode(): 'firestore' | 'sheets' {
  if (db) {
    // Enforce Firebase Cloud Firestore exclusively whenever Firebase is configured.
    // Purge any stale 'glbc_backend_mode' override (e.g. 'sheets' set on older builds).
    if (typeof window !== 'undefined') {
      try {
        if (localStorage.getItem('glbc_backend_mode')) {
          localStorage.removeItem('glbc_backend_mode');
        }
      } catch {}
    }
    return 'firestore';
  }
  return 'sheets';
}

export function setBackendMode(mode: 'firestore' | 'sheets'): void {
  if (typeof window === 'undefined') return;
  if (db) {
    localStorage.removeItem('glbc_backend_mode');
    return;
  }
  localStorage.setItem('glbc_backend_mode', mode);
}

export async function checkFirestoreHasMigratedData(): Promise<{
  hasBooks: boolean;
  hasTeam: boolean;
  bookCount: number;
  teamCount: number;
}> {
  if (!db) return { hasBooks: false, hasTeam: false, bookCount: 0, teamCount: 0 };
  try {
    const [booksSnap, teamSnap] = await Promise.all([
      getDocs(query(collection(db, 'books'), limit(10))),
      getDocs(query(collection(db, 'team'), limit(10)))
    ]);
    return {
      hasBooks: !booksSnap.empty,
      hasTeam: !teamSnap.empty,
      bookCount: booksSnap.size,
      teamCount: teamSnap.size
    };
  } catch {
    return { hasBooks: false, hasTeam: false, bookCount: 0, teamCount: 0 };
  }
}

// =============================================================================
// REAL-TIME SUBSCRIPTIONS (Team Directory & RBAC)
// =============================================================================

function hydrateTeamMemberDoc(docId: string, data: Record<string, unknown>): TeamMember {
  const roles = Array.isArray(data.roles) && data.roles.length > 0 ? (data.roles as string[]) : ['Drafter'];
  return {
    name: String(data.name || ''),
    email: String(data.email || docId).toLowerCase().trim(),
    phone: String(data.phone || ''),
    role: roles[0],
    roles,
    active: data.active !== false,
    scope: data.scope as MemberScope | undefined
  };
}

export function subscribeFirestoreTeam(
  onUpdate: (team: TeamMember[]) => void,
  onError?: (err: Error) => void
): () => void {
  if (!db) return () => {};
  return onSnapshot(
    collection(db, 'team'),
    (snap) => {
      const members: TeamMember[] = snap.docs.map((d) => hydrateTeamMemberDoc(d.id, d.data()));
      onUpdate(members);
    },
    (err) => {
      console.warn('Firestore team onSnapshot notice:', err.message);
      if (onError) onError(err);
    }
  );
}

export function subscribeFirestoreRbac(
  onUpdate: (data: { permissions: TeamPermissionsMap; adminEmails: string[] }) => void,
  onError?: (err: Error) => void
): () => void {
  if (!db) return () => {};
  return onSnapshot(
    doc(db, 'settings', 'rbac'),
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data();
      onUpdate({
        permissions: (data.permissions || {}) as TeamPermissionsMap,
        adminEmails: Array.isArray(data.adminEmails) ? data.adminEmails : []
      });
    },
    (err) => {
      console.warn('Firestore RBAC onSnapshot notice:', err.message);
      if (onError) onError(err);
    }
  );
}

// =============================================================================
// BOOKS & VERSES READS
// =============================================================================

export interface FirestoreSyncMeta {
  fromCache: boolean;
  hasPendingWrites: boolean;
}

function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

async function getDocResilient(ref: DocumentReference<DocumentData>): Promise<DocumentSnapshot<DocumentData> | null> {
  if (isBrowserOffline()) {
    try {
      return await getDocFromCache(ref);
    } catch {
      return null;
    }
  }
  try {
    return await getDoc(ref);
  } catch {
    try {
      return await getDocFromCache(ref);
    } catch {
      return null;
    }
  }
}

async function getDocsResilient(q: Query<DocumentData>): Promise<QuerySnapshot<DocumentData> | null> {
  if (isBrowserOffline()) {
    try {
      return await getDocsFromCache(q);
    } catch {
      return null;
    }
  }
  try {
    return await getDocs(q);
  } catch {
    try {
      return await getDocsFromCache(q);
    } catch {
      return null;
    }
  }
}

async function commitBatchResilient(batch: WriteBatch): Promise<{ queuedOffline: boolean }> {
  const commitPromise = batch.commit();
  if (isBrowserOffline()) {
    // Firestore persists the batch to local IndexedDB queue immediately;
    // commitPromise resolves only after reconnection.
    void commitPromise.catch((err) => console.warn('Deferred offline batch sync notice:', err));
    return { queuedOffline: true };
  }
  await commitPromise;
  return { queuedOffline: false };
}

const prefetchedBooks = new Set<string>();

/**
 * Silently warms Firestore IndexedDB cache for all initialized translation books
 * (verses + comment threads across all chapters) when online, so desktop browsers
 * and phones have every chapter ready offline even before opening them.
 */
export async function prefetchActiveBooksToOfflineCache(bookNames: string[]): Promise<void> {
  if (!db || isBrowserOffline()) return;
  const targets = bookNames.filter((b) => b && !prefetchedBooks.has(bookIdFromName(b)));
  if (targets.length === 0) return;

  for (const bookName of targets) {
    if (isBrowserOffline()) break;
    const bookId = bookIdFromName(bookName);
    prefetchedBooks.add(bookId);
    try {
      await getDoc(doc(db, 'books', bookId));
      const versesSnap = await getDocs(collection(db, 'books', bookId, 'verses'));
      // Warm comment threads in small parallel batches
      const batchSize = 8;
      for (let i = 0; i < versesSnap.docs.length; i += batchSize) {
        if (isBrowserOffline()) break;
        const slice = versesSnap.docs.slice(i, i + batchSize);
        await Promise.all(
          slice.map((vDoc) =>
            getDocs(collection(db!, 'books', bookId, 'verses', vDoc.id, 'comments')).catch(() => null)
          )
        );
      }
    } catch (err) {
      prefetchedBooks.delete(bookId);
      console.warn(`Background offline prefetch notice for ${bookName}:`, err);
    }
  }
}

export async function fetchFirestoreBooks(): Promise<string[]> {
  if (!db) return ['Romans'];
  const snap = await getDocsResilient(collection(db, 'books'));
  if (!snap || snap.empty) return [];
  return snap.docs
    .map((d) => String(d.data().name || d.id))
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));
}

/**
 * Live real-time listener for initialized books in Firestore (`books/*`).
 * Ensures creating or deleting a book in Firebase Console immediately reflects
 * across Settings, Sidebar, Book Switcher, and Analytics without page reload.
 */
export function subscribeFirestoreBooks(
  onUpdate: (books: string[]) => void
): () => void {
  if (!db) return () => {};
  return onSnapshot(
    collection(db, 'books'),
    (snap) => {
      const list = snap.docs
        .map((d) => String(d.data().name || d.id))
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b));
      onUpdate(list);
    },
    (err) => {
      console.warn('subscribeFirestoreBooks error:', err);
    }
  );
}

function hydrateVerseFromDoc(
  docId: string,
  data: Record<string, unknown>,
  comments: CommentItem[],
  team: TeamMember[],
  bookName: string
): VerseItem {
  const chapter = Number(data.chapter || 1);
  const verseNumber = Number(data.verseNumber || 1);
  const confirms: VerseConfirms = {
    drafter: Boolean((data.confirms as Partial<VerseConfirms> | undefined)?.drafter),
    tech: Boolean((data.confirms as Partial<VerseConfirms> | undefined)?.tech),
    style: Boolean((data.confirms as Partial<VerseConfirms> | undefined)?.style),
    ortho: Boolean((data.confirms as Partial<VerseConfirms> | undefined)?.ortho),
    theo: Boolean((data.confirms as Partial<VerseConfirms> | undefined)?.theo),
    comm: Boolean((data.confirms as Partial<VerseConfirms> | undefined)?.comm),
    final: Boolean((data.confirms as Partial<VerseConfirms> | undefined)?.final)
  };
  const reviews: VerseReviews = {
    tech: String((data.reviews as Partial<VerseReviews> | undefined)?.tech || ''),
    style: String((data.reviews as Partial<VerseReviews> | undefined)?.style || ''),
    ortho: String((data.reviews as Partial<VerseReviews> | undefined)?.ortho || ''),
    theo: String((data.reviews as Partial<VerseReviews> | undefined)?.theo || ''),
    conclusion: String((data.reviews as Partial<VerseReviews> | undefined)?.conclusion || ''),
    final: String(data.finalReading || (data.reviews as Partial<VerseReviews> | undefined)?.final || '')
  };

  const reviewerApprovals = (data.reviewerApprovals || {}) as VerseItem['reviewerApprovals'];
  const stageSnapshots = (data.stageSnapshots || {}) as VerseItem['stageSnapshots'];

  const approvals = computeVerseApprovals(
    reviews,
    confirms,
    team,
    reviewerApprovals,
    stageSnapshots,
    { book: bookName, chapter, verseNumber }
  );

  const visibleComments = comments.filter((c) => !c.deleted);

  return {
    row: Number(data.row || verseNumber + 1),
    verseId: docId,
    book: bookName,
    verse: String(data.verse || `${bookName.slice(0, 3)} ${chapter}:${verseNumber}`),
    chapter,
    verseNumber,
    status: (data.status as VerseItem['status']) || deriveVerseStatus(confirms),
    oldReading: String(data.oldReading || ''),
    proposed: String(data.proposed || ''),
    proposedHtml: data.proposedHtml ? String(data.proposedHtml) : undefined,
    drafterCmt: String(data.drafterCmt || ''),
    drafterCmtHtml: data.drafterCmtHtml ? String(data.drafterCmtHtml) : undefined,
    drafterName: data.drafterName ? String(data.drafterName) : undefined,
    drafterEmail: data.drafterEmail ? String(data.drafterEmail) : undefined,
    version: String(data.version || '1.0'),
    lastEdited: formatFirestoreTimestamp(data.updatedAt),
    confirms,
    reviews,
    reviewerApprovals,
    stageSnapshots,
    finalReading: data.finalReading ? String(data.finalReading) : undefined,
    finalReadingHtml: data.finalReadingHtml ? String(data.finalReadingHtml) : undefined,
    finalLocked: Boolean(data.finalLocked || confirms.final),
    comments: visibleComments,
    approvals
  };
}

async function fetchVerseComments(bookId: string, verseDocId: string): Promise<CommentItem[]> {
  if (!db) return [];
  const cSnap = await getDocsResilient(
    query(collection(db, 'books', bookId, 'verses', verseDocId, 'comments'), orderBy('createdAt', 'asc'))
  );
  if (!cSnap) return [];
  return cSnap.docs.map((cDoc) => {
    const cData = cDoc.data();
    const roleName = String(cData.authorRole || disciplineKeyToRoleName(cData.discipline || 'tech'));
    return {
      id: cDoc.id,
      discipline: cData.discipline,
      authorName: String(cData.authorName || 'Team Member'),
      authorEmail: cData.authorEmail ? String(cData.authorEmail) : undefined,
      authorRole: roleName,
      avatarColor: getRoleAvatarColor(roleName),
      timeAgo: formatFirestoreTimestamp(cData.createdAt),
      text: String(cData.text || ''),
      isApproval: Boolean(cData.isApproval),
      approvalStatus: cData.approvalStatus,
      deleted: Boolean(cData.deleted)
    };
  });
}

export async function fetchFirestoreVerses(
  book: string,
  chapter: number,
  team: TeamMember[]
): Promise<VerseItem[]> {
  if (!db) return [];
  const bookId = bookIdFromName(book);
  const [bookSnap, snap] = await Promise.all([
    getDocResilient(doc(db, 'books', bookId)),
    getDocsResilient(query(collection(db, 'books', bookId, 'verses'), where('chapter', '==', chapter)))
  ]);
  const isBookInitialized = Boolean(bookSnap?.exists()) || Boolean(snap && !snap.empty);

  if (!snap || snap.empty) {
    return await mergeWithCanonicalChapter(book, chapter, [], isBookInitialized);
  }

  const hydrated = await Promise.all(
    snap.docs.map(async (vDoc) => {
      const comments = await fetchVerseComments(bookId, vDoc.id);
      return hydrateVerseFromDoc(vDoc.id, vDoc.data(), comments, team, book);
    })
  );

  return await mergeWithCanonicalChapter(book, chapter, hydrated, isBookInitialized);
}

/**
 * Real-time Cloud Firestore listener for all verses & comments in an active (book, chapter).
 * Uses docChanges() to only re-fetch comments subcollections for changed verses, and merges
 * against the canonical KJV chapter scaffold so missing drafter verses never shift verse numbers.
 * Offline-resilient: uses persistentLocalCache + canonical KJV fallback so uncached books never render blank.
 */
export function subscribeFirestoreChapterVerses(
  book: string,
  chapter: number,
  getTeam: () => TeamMember[],
  onUpdate: (verses: VerseItem[], meta?: FirestoreSyncMeta) => void,
  onError?: (err: Error) => void
): () => void {
  if (!db) return () => {};

  const bookId = bookIdFromName(book);
  const versesRef = collection(db, 'books', bookId, 'verses');
  const q = query(versesRef, where('chapter', '==', chapter));
  const commentsByVerseId = new Map<string, CommentItem[]>();
  let isDisposed = false;
  let seq = 0;
  let cachedBookInitialized: boolean | null = null;

  const unsubscribe = onSnapshot(
    q,
    { includeMetadataChanges: true },
    async (snap) => {
      const mySeq = ++seq;
      const syncMeta: FirestoreSyncMeta = {
        fromCache: snap.metadata.fromCache,
        hasPendingWrites: snap.metadata.hasPendingWrites
      };
      try {
        if (cachedBookInitialized === null) {
          if (!snap.empty) {
            cachedBookInitialized = true;
          } else {
            const bSnap = await getDocResilient(doc(db!, 'books', bookId));
            cachedBookInitialized = Boolean(bSnap?.exists());
          }
        }
        const isBookInitialized = cachedBookInitialized || !snap.empty;

        if (snap.empty) {
          const mergedEmpty = await mergeWithCanonicalChapter(book, chapter, [], isBookInitialized);
          if (!isDisposed && mySeq === seq) onUpdate(mergedEmpty, syncMeta);
          return;
        }

        const changedIds = new Set<string>();
        for (const change of snap.docChanges()) {
          if (change.type === 'removed') {
            commentsByVerseId.delete(change.doc.id);
          } else {
            changedIds.add(change.doc.id);
          }
        }

        // Also load comments for any doc not yet cached
        for (const vDoc of snap.docs) {
          if (!commentsByVerseId.has(vDoc.id)) {
            changedIds.add(vDoc.id);
          }
        }

        if (changedIds.size > 0) {
          await Promise.all(
            Array.from(changedIds).map(async (vId) => {
              const comments = await fetchVerseComments(bookId, vId);
              commentsByVerseId.set(vId, comments);
            })
          );
        }

        if (isDisposed || mySeq !== seq) return;

        const currentTeam = getTeam();
        const hydrated = snap.docs
          .map((vDoc) =>
            hydrateVerseFromDoc(
              vDoc.id,
              vDoc.data(),
              commentsByVerseId.get(vDoc.id) || [],
              currentTeam,
              book
            )
          );

        const merged = await mergeWithCanonicalChapter(book, chapter, hydrated, isBookInitialized);
        if (!isDisposed && mySeq === seq) onUpdate(merged, syncMeta);
      } catch (err) {
        console.warn('subscribeFirestoreChapterVerses snapshot processing error:', err);
        try {
          const fallback = await mergeWithCanonicalChapter(book, chapter, [], false);
          if (!isDisposed && mySeq === seq) onUpdate(fallback, syncMeta);
        } catch {}
      }
    },
    async (err) => {
      console.warn('subscribeFirestoreChapterVerses listener error:', err.message);
      try {
        const fallback = await mergeWithCanonicalChapter(book, chapter, [], false);
        if (!isDisposed) onUpdate(fallback, { fromCache: true, hasPendingWrites: false });
      } catch {}
      if (onError) onError(err);
    }
  );

  return () => {
    isDisposed = true;
    unsubscribe();
  };
}

export async function fetchFirestoreAnalytics(book: string, team?: TeamMember[]): Promise<BookAnalytics> {
  const total = getBookTotalVerses(book);
  const emptyAnalytics: BookAnalytics = {
    book,
    isUninitialized: true,
    total,
    completed: 0,
    completionRate: 0,
    stages: {
      notStarted: total,
      awaitingReview: 0,
      underReview: 0,
      awaitingCommittee: 0,
      needsFinal: 0,
      done: 0
    },
    bottlenecks: {
      technical: 0,
      style: 0,
      orthographic: 0,
      theological: 0,
      committee: 0,
      finalEditor: 0
    }
  };

  if (!db) return emptyAnalytics;
  const bookId = bookIdFromName(book);
  const bookSnap = await getDocResilient(doc(db, 'books', bookId));
  if (!bookSnap || !bookSnap.exists()) return emptyAnalytics;

  const [versesSnap, teamSnap] = await Promise.all([
    getDocsResilient(collection(db, 'books', bookId, 'verses')),
    team && team.length > 0
      ? Promise.resolve(null)
      : getDocsResilient(collection(db, 'team'))
  ]);

  const resolvedTeam = team && team.length > 0
    ? team
    : (teamSnap ? teamSnap.docs.map((d) => hydrateTeamMemberDoc(d.id, d.data())) : []);

  if (!versesSnap) return emptyAnalytics;

  const docsForAnalytics = versesSnap.docs.map((vDoc) => {
    const data = vDoc.data();
    return {
      chapter: Number(data.chapter || 1),
      verseNumber: Number(data.verseNumber || 1),
      status: data.status as VerseItem['status'] | undefined,
      proposed: String(data.proposed || ''),
      proposedHtml: data.proposedHtml ? String(data.proposedHtml) : undefined,
      finalReading: data.finalReading ? String(data.finalReading) : undefined,
      confirms: (data.confirms || {}) as Partial<VerseConfirms>,
      reviews: (data.reviews || {}) as Partial<VerseReviews>,
      reviewerApprovals: data.reviewerApprovals as VerseItem['reviewerApprovals'],
      stageSnapshots: data.stageSnapshots as VerseItem['stageSnapshots']
    };
  });

  return computeBookAnalyticsFromDocs(book, docsForAnalytics, resolvedTeam);
}

/**
 * CAR-02: Live real-time analytics subscription.
 * Sets up an onSnapshot listener on the book's verses sub-collection and
 * re-computes full BookAnalytics on every write, then calls onUpdate.
 * Returns an unsubscribe function; call it when the component unmounts or
 * the book selection changes.
 */
export function subscribeFirestoreAnalytics(
  book: string,
  getTeam: () => TeamMember[],
  onUpdate: (analytics: BookAnalytics) => void
): () => void {
  if (!db) return () => {};
  const firestore = db;

  const bookId = bookIdFromName(book);
  const total = getBookTotalVerses(book);
  const emptyAnalytics: BookAnalytics = {
    book,
    isUninitialized: true,
    total,
    completed: 0,
    completionRate: 0,
    stages: {
      notStarted: total,
      awaitingReview: 0,
      underReview: 0,
      awaitingCommittee: 0,
      needsFinal: 0,
      done: 0
    },
    bottlenecks: {
      technical: 0,
      style: 0,
      orthographic: 0,
      theological: 0,
      committee: 0,
      finalEditor: 0
    }
  };

  // Track both the parent book document and its verses sub-collection in real time
  // so deleting a book in Firebase Console immediately marks it uninitialized.
  let bookExists = false;
  let latestVersesSnap: import('firebase/firestore').QuerySnapshot | null = null;
  let disposed = false;

  const emitAnalytics = async () => {
    if (disposed) return;
    if (!bookExists) {
      onUpdate(emptyAnalytics);
      return;
    }
    if (!latestVersesSnap) return;

    let resolvedTeam = getTeam();
    if (!resolvedTeam || resolvedTeam.length === 0) {
      try {
        const teamSnap = await getDocs(collection(firestore, 'team'));
        resolvedTeam = teamSnap.docs.map((d) => hydrateTeamMemberDoc(d.id, d.data()));
      } catch {
        resolvedTeam = [];
      }
    }
    if (disposed) return;

    const docsForAnalytics = latestVersesSnap.docs.map((vDoc) => {
      const data = vDoc.data();
      return {
        chapter: Number(data.chapter || 1),
        verseNumber: Number(data.verseNumber || 1),
        status: data.status as VerseItem['status'] | undefined,
        proposed: String(data.proposed || ''),
        proposedHtml: data.proposedHtml ? String(data.proposedHtml) : undefined,
        finalReading: data.finalReading ? String(data.finalReading) : undefined,
        confirms: (data.confirms || {}) as Partial<VerseConfirms>,
        reviews: (data.reviews || {}) as Partial<VerseReviews>,
        reviewerApprovals: data.reviewerApprovals as VerseItem['reviewerApprovals'],
        stageSnapshots: data.stageSnapshots as VerseItem['stageSnapshots']
      };
    });

    onUpdate(computeBookAnalyticsFromDocs(book, docsForAnalytics, resolvedTeam));
  };

  const unsubBookDoc = onSnapshot(
    doc(firestore, 'books', bookId),
    (bookSnap) => {
      bookExists = bookSnap.exists();
      void emitAnalytics();
    },
    () => {
      bookExists = false;
      onUpdate(emptyAnalytics);
    }
  );

  const versesRef = collection(firestore, 'books', bookId, 'verses');
  const unsubVerses = onSnapshot(
    versesRef,
    (snap) => {
      latestVersesSnap = snap;
      void emitAnalytics();
    },
    () => {
      onUpdate(emptyAnalytics);
    }
  );

  return () => {
    disposed = true;
    unsubBookDoc();
    unsubVerses();
  };
}

// =============================================================================
// BOOK INITIALIZATION & VERSE WRITES
// =============================================================================

async function logAuditEvent(actorEmail: string, action: string, details: Record<string, unknown>): Promise<void> {
  if (!db) return;
  try {
    await addDoc(collection(db, 'audit_logs'), {
      actorEmail: actorEmail.toLowerCase(),
      action,
      details,
      createdAt: serverTimestamp()
    });
  } catch (err) {
    console.warn('Audit log write skipped:', err);
  }
}

export async function initFirestoreBook(bookName: string, adminEmail: string): Promise<{ success: boolean; message: string }> {
  if (!db) return { success: false, message: 'Firestore is not initialized.' };
  const bookId = bookIdFromName(bookName);
  const total = getBookTotalVerses(bookName);

  await setDoc(
    doc(db, 'books', bookId),
    {
      id: bookId,
      name: bookName,
      totalVerses: total,
      completedCount: 0,
      targetDate: null,
      initializedAt: serverTimestamp(),
      initializedBy: adminEmail.toLowerCase()
    },
    { merge: true }
  );

  await logAuditEvent(adminEmail, 'INIT_BOOK', { bookName, totalVerses: total });
  return {
    success: true,
    message: `Book "${bookName}" initialized in Cloud Firestore (${total} canonical verses).`
  };
}

async function ensureVerseDoc(params: {
  book: string;
  chapter: number;
  verseNumber: number;
  row?: number;
  verseRef?: string;
  oldReading?: string;
  proposed?: string;
  proposedHtml?: string;
  drafterCmt?: string;
  drafterCmtHtml?: string;
}) {
  if (!db) throw new Error('Firestore not initialized');
  const bookId = bookIdFromName(params.book);
  const vId = verseIdFromChapterVerse(params.chapter, params.verseNumber);
  const vRef = doc(db, 'books', bookId, 'verses', vId);
  const snap = await getDocResilient(vRef);

  if (!snap || !snap.exists()) {
    const kjvFallback = params.oldReading || (await getKjvVerse(params.book, params.chapter, params.verseNumber)) || '';
    const initialDoc = {
      verseId: `${params.chapter}:${params.verseNumber}`,
      verse: params.verseRef || `${params.book.slice(0, 3)} ${params.chapter}:${params.verseNumber}`,
      book: params.book,
      chapter: params.chapter,
      verseNumber: params.verseNumber,
      row: params.row || params.verseNumber + 1,
      status: params.proposed ? 'Awaiting Review' : 'Not Started',
      oldReading: kjvFallback,
      proposed: params.proposed || '',
      proposedHtml: params.proposedHtml || '',
      drafterCmt: params.drafterCmt || '',
      drafterCmtHtml: params.drafterCmtHtml || '',
      confirms: {
        drafter: Boolean(params.proposed),
        tech: false,
        style: false,
        ortho: false,
        theo: false,
        comm: false,
        final: false
      },
      reviews: {
        tech: '',
        style: '',
        ortho: '',
        theo: '',
        conclusion: '',
        final: ''
      },
      reviewerApprovals: {
        tech: {},
        style: {},
        ortho: {},
        theo: {},
        comm: {}
      },
      stageSnapshots: {},
      finalReading: '',
      finalLocked: false,
      updatedAt: serverTimestamp()
    };
    const initBatch = writeBatch(db);
    initBatch.set(vRef, initialDoc);
    await commitBatchResilient(initBatch);
    return { ref: vRef, data: initialDoc };
  }

  return { ref: vRef, data: snap.data() };
}

export async function submitFirestoreReview(payload: {
  book: string;
  chapter: number;
  verseNumber: number;
  row: number;
  verseRef: string;
  oldReading?: string;
  role: ReviewerRole;
  comment?: string;
  confirm?: 'Y' | 'N';
  userName: string;
  userEmail: string;
  team: TeamMember[];
}): Promise<{ success: boolean; newStatus?: VerseItem['status']; queuedOffline?: boolean; error?: string }> {
  if (!db) return { success: false, error: 'Firestore not initialized' };

  try {
    const discKey = roleToDisciplineKey(payload.role);
    if (discKey === 'drafter' || discKey === 'final') {
      return { success: false, error: 'Invalid review discipline role' };
    }

    const bookId = bookIdFromName(payload.book);
    const vId = verseIdFromChapterVerse(payload.chapter, payload.verseNumber);
    const { ref: vRef, data } = await ensureVerseDoc({
      book: payload.book,
      chapter: payload.chapter,
      verseNumber: payload.verseNumber,
      row: payload.row,
      verseRef: payload.verseRef,
      oldReading: payload.oldReading
    });

    if (data.finalLocked || (data.confirms as VerseConfirms | undefined)?.final || data.status === 'Done') {
      return { success: false, error: 'This verse is finalized and locked.' };
    }

    const emailLower = payload.userEmail.trim().toLowerCase();
    const emailKey = sanitizeEmailKey(emailLower);
    const isApproval = payload.confirm === 'Y';
    const cleanComment = (payload.comment || '').trim();

    const batch = writeBatch(db);

    // 1. Append structured comment doc for either deliberation text OR Confirm (Y) badge
    if (cleanComment || isApproval) {
      const commentRef = doc(collection(db, 'books', bookId, 'verses', vId, 'comments'));
      batch.set(commentRef, {
        discipline: discKey,
        authorName: payload.userName,
        authorEmail: emailLower,
        authorRole: disciplineKeyToRoleName(discKey),
        text: cleanComment || 'Approved',
        isApproval,
        approvalStatus: payload.confirm || 'N',
        createdAt: serverTimestamp(),
        deleted: false
      });

      const notifEventType: NotificationEventType = cleanComment ? 'comment' : 'approval';
      const threadId = buildActivityThreadId(bookId, payload.chapter, payload.verseNumber, discKey);
      const threadRef = doc(db, 'activity_threads', threadId);
      const previewText = (cleanComment || 'Approved (Y)').slice(0, 140);

      batch.set(
        threadRef,
        {
          book: payload.book,
          bookId,
          chapter: payload.chapter,
          verseNumber: payload.verseNumber,
          verse: payload.verseRef,
          discipline: discKey,
          lastEventType: notifEventType,
          lastAuthorName: payload.userName,
          lastAuthorEmail: emailLower,
          lastPreview: previewText,
          totalCount: increment(1),
          commentCount: increment(cleanComment ? 1 : 0),
          approvalCount: increment(isApproval ? 1 : 0),
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );

      const eventRef = doc(collection(db, 'activity_events'));
      batch.set(eventRef, {
        threadId,
        book: payload.book,
        bookId,
        chapter: payload.chapter,
        verseNumber: payload.verseNumber,
        verse: payload.verseRef,
        discipline: discKey,
        eventType: notifEventType,
        authorName: payload.userName,
        authorEmail: emailLower,
        authorRole: disciplineKeyToRoleName(discKey),
        preview: previewText,
        createdAt: serverTimestamp()
      });
    }

    // 2. Update discrete per-reviewer approval record
    const existingReviewerApprovals = ((data.reviewerApprovals || {}) as NonNullable<VerseItem['reviewerApprovals']>);
    const discApprovals = { ...(existingReviewerApprovals[discKey] || {}) };

    if (isApproval) {
      discApprovals[emailKey] = {
        status: 'Y',
        memberName: payload.userName,
        email: emailLower,
        updatedAt: new Date().toISOString(),
        ...(cleanComment ? { note: cleanComment } : {})
      };
    } else if (!discApprovals[emailKey]) {
      discApprovals[emailKey] = {
        status: 'N',
        memberName: payload.userName,
        email: emailLower,
        updatedAt: new Date().toISOString(),
        ...(cleanComment ? { note: cleanComment } : {})
      };
    }

    const updatedReviewerApprovals = {
      ...existingReviewerApprovals,
      [discKey]: discApprovals
    };

    const existingConfirms = (data.confirms || {}) as VerseConfirms;
    const existingStageSnapshots = ((data.stageSnapshots || {}) as NonNullable<VerseItem['stageSnapshots']>);
    const existingReviews = (data.reviews || {}) as VerseReviews;

    // 3. Recompute scoped stage consensus
    const computed = computeVerseApprovals(
      existingReviews,
      existingConfirms,
      payload.team,
      updatedReviewerApprovals,
      existingStageSnapshots,
      { book: payload.book, chapter: payload.chapter, verseNumber: payload.verseNumber }
    );

    const stageFullyApproved = computed[discKey].isFullyApproved;
    const updatedConfirms: VerseConfirms = {
      ...existingConfirms,
      [discKey]: stageFullyApproved
    };

    const updatedStageSnapshots = { ...existingStageSnapshots };
    if (stageFullyApproved && !updatedStageSnapshots[discKey]?.locked) {
      updatedStageSnapshots[discKey] = {
        locked: true,
        completedAt: new Date().toISOString(),
        approvedBy: Object.values(discApprovals)
          .filter((r) => r.status === 'Y')
          .map((r) => ({ name: r.memberName, email: r.email }))
      };
    }

    const newStatus = deriveVerseStatus(updatedConfirms);

    batch.update(vRef, {
      reviewerApprovals: updatedReviewerApprovals,
      confirms: updatedConfirms,
      stageSnapshots: updatedStageSnapshots,
      status: newStatus,
      updatedAt: serverTimestamp(),
      updatedBy: emailLower
    });

    const { queuedOffline } = await commitBatchResilient(batch);

    if (isApproval) {
      void logAuditEvent(emailLower, 'REVIEW_APPROVE', {
        book: payload.book,
        verse: payload.verseRef,
        discipline: discKey,
        stageCompleted: stageFullyApproved
      });
    }

    return { success: true, newStatus, queuedOffline };
  } catch (err) {
    console.error('submitFirestoreReview error:', err);
    return { success: false, error: String(err) };
  }
}

export async function submitFirestoreFinal(payload: {
  book: string;
  chapter: number;
  verseNumber: number;
  row: number;
  verseRef: string;
  oldReading?: string;
  finalReading: string;
  confirm?: 'Y' | 'N';
  userName: string;
  userEmail: string;
}): Promise<{ success: boolean; newStatus?: VerseItem['status']; locked?: boolean; queuedOffline?: boolean; error?: string }> {
  if (!db) return { success: false, error: 'Firestore not initialized' };

  try {
    const bookId = bookIdFromName(payload.book);
    const vId = verseIdFromChapterVerse(payload.chapter, payload.verseNumber);
    const { ref: vRef, data } = await ensureVerseDoc({
      book: payload.book,
      chapter: payload.chapter,
      verseNumber: payload.verseNumber,
      row: payload.row,
      verseRef: payload.verseRef,
      oldReading: payload.oldReading
    });

    const isDone = payload.confirm === 'Y';
    const emailLower = payload.userEmail.trim().toLowerCase();
    const updatedConfirms: VerseConfirms = {
      ...(data.confirms as VerseConfirms),
      final: isDone
    };
    const newStatus = deriveVerseStatus(updatedConfirms);

    const existingSnapshots = ((data.stageSnapshots || {}) as NonNullable<VerseItem['stageSnapshots']>);
    const updatedSnapshots = { ...existingSnapshots };
    if (isDone) {
      updatedSnapshots.final = {
        locked: true,
        completedAt: new Date().toISOString(),
        approvedBy: [{ name: payload.userName, email: emailLower }]
      };
    }

    const batch = writeBatch(db);
    batch.update(vRef, {
      finalReading: payload.finalReading,
      'reviews.final': payload.finalReading,
      confirms: updatedConfirms,
      finalLocked: isDone,
      stageSnapshots: updatedSnapshots,
      finalSignedBy: isDone ? { name: payload.userName, email: emailLower, signedAt: serverTimestamp() } : null,
      status: newStatus,
      updatedAt: serverTimestamp(),
      updatedBy: emailLower
    });

    if (isDone) {
      const commentRef = doc(collection(db, 'books', bookId, 'verses', vId, 'comments'));
      const finalPreview = 'Final Kannada reading signed off and locked.';
      batch.set(commentRef, {
        discipline: 'final',
        authorName: payload.userName,
        authorEmail: emailLower,
        authorRole: 'Final Editor',
        text: finalPreview,
        isApproval: true,
        approvalStatus: 'Y',
        createdAt: serverTimestamp(),
        deleted: false
      });

      const threadId = buildActivityThreadId(bookId, payload.chapter, payload.verseNumber, 'final');
      const threadRef = doc(db, 'activity_threads', threadId);
      batch.set(
        threadRef,
        {
          book: payload.book,
          bookId,
          chapter: payload.chapter,
          verseNumber: payload.verseNumber,
          verse: payload.verseRef,
          discipline: 'final',
          lastEventType: 'approval',
          lastAuthorName: payload.userName,
          lastAuthorEmail: emailLower,
          lastPreview: finalPreview,
          totalCount: increment(1),
          commentCount: increment(0),
          approvalCount: increment(1),
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );

      const eventRef = doc(collection(db, 'activity_events'));
      batch.set(eventRef, {
        threadId,
        book: payload.book,
        bookId,
        chapter: payload.chapter,
        verseNumber: payload.verseNumber,
        verse: payload.verseRef,
        discipline: 'final',
        eventType: 'approval',
        authorName: payload.userName,
        authorEmail: emailLower,
        authorRole: 'Final Editor',
        preview: finalPreview,
        createdAt: serverTimestamp()
      });
    }

    const { queuedOffline } = await commitBatchResilient(batch);

    if (isDone) {
      void logAuditEvent(emailLower, 'FINAL_SIGN_OFF', {
        book: payload.book,
        verse: payload.verseRef
      });
    }

    return { success: true, newStatus, locked: isDone, queuedOffline };
  } catch (err) {
    console.error('submitFirestoreFinal error:', err);
    return { success: false, error: String(err) };
  }
}

export async function unlockFirestoreFinalVerse(params: {
  book: string;
  chapter: number;
  verseNumber: number;
  verseRef: string;
  adminEmail: string;
}): Promise<{ success: boolean; newStatus?: VerseItem['status']; error?: string }> {
  if (!db) return { success: false, error: 'Firestore not initialized' };

  try {
    const bookId = bookIdFromName(params.book);
    const vId = verseIdFromChapterVerse(params.chapter, params.verseNumber);
    const vRef = doc(db, 'books', bookId, 'verses', vId);
    const snap = await getDoc(vRef);
    if (!snap.exists()) {
      return { success: false, error: 'Verse record not found in Firestore.' };
    }

    const data = snap.data();
    const emailLower = params.adminEmail.trim().toLowerCase();
    const updatedConfirms: VerseConfirms = {
      ...(data.confirms as VerseConfirms),
      final: false
    };
    const newStatus = deriveVerseStatus(updatedConfirms);

    const existingSnapshots = { ...((data.stageSnapshots || {}) as Record<string, unknown>) };
    delete existingSnapshots.final;

    await updateDoc(vRef, {
      finalLocked: false,
      confirms: updatedConfirms,
      stageSnapshots: existingSnapshots,
      finalSignedBy: deleteField(),
      status: newStatus,
      updatedAt: serverTimestamp(),
      updatedBy: emailLower
    });

    // Soft-delete previous Final sign-off approval entries so lock/unlock cycles stay clean
    const cSnap = await getDocs(
      query(
        collection(db, 'books', bookId, 'verses', vId, 'comments'),
        where('discipline', '==', 'final'),
        where('isApproval', '==', true)
      )
    );
    const batch = writeBatch(db);
    let hasCommentUpdates = false;
    cSnap.forEach((cDoc) => {
      if (cDoc.data().deleted !== true) {
        batch.update(cDoc.ref, {
          deleted: true,
          deletedBy: emailLower,
          deletedAt: serverTimestamp()
        });
        hasCommentUpdates = true;
      }
    });
    if (hasCommentUpdates) {
      await batch.commit();
    }

    await logAuditEvent(emailLower, 'UNLOCK_FINAL_VERSE', {
      book: params.book,
      verse: params.verseRef,
      reopenedStatus: newStatus
    });

    return { success: true, newStatus };
  } catch (err) {
    console.error('unlockFirestoreFinalVerse error:', err);
    return { success: false, error: String(err) };
  }
}

export async function softDeleteFirestoreComment(params: {
  book: string;
  chapter: number;
  verseNumber: number;
  commentId: string;
  adminEmail: string;
  revokeDiscipline?: DisciplineKey;
  revokeAuthorEmail?: string;
  team: TeamMember[];
}): Promise<{ success: boolean; error?: string }> {
  if (!db) return { success: false, error: 'Firestore not initialized' };
  try {
    const bookId = bookIdFromName(params.book);
    const vId = verseIdFromChapterVerse(params.chapter, params.verseNumber);
    const cRef = doc(db, 'books', bookId, 'verses', vId, 'comments', params.commentId);

    await updateDoc(cRef, {
      deleted: true,
      deletedBy: params.adminEmail.toLowerCase(),
      deletedAt: serverTimestamp()
    });

    // Bump parent verse updatedAt (and revoke approval if requested) so live listeners refresh immediately
    const vRef = doc(db, 'books', bookId, 'verses', vId);
    if (params.revokeDiscipline && params.revokeAuthorEmail) {
      const vSnap = await getDoc(vRef);
      if (vSnap.exists()) {
        const data = vSnap.data();
        const emailKey = sanitizeEmailKey(params.revokeAuthorEmail);
        const reviewerApprovals = { ...(data.reviewerApprovals || {}) } as NonNullable<VerseItem['reviewerApprovals']>;
        const discMap = { ...(reviewerApprovals[params.revokeDiscipline] || {}) };
        delete discMap[emailKey];
        reviewerApprovals[params.revokeDiscipline] = discMap;

        const stageSnapshots = { ...(data.stageSnapshots || {}) } as NonNullable<VerseItem['stageSnapshots']>;
        delete stageSnapshots[params.revokeDiscipline];

        const confirms = { ...(data.confirms || {}) } as VerseConfirms;
        confirms[params.revokeDiscipline] = false;

        const recomputed = computeVerseApprovals(
          data.reviews || {},
          confirms,
          params.team,
          reviewerApprovals,
          stageSnapshots,
          { book: params.book, chapter: params.chapter, verseNumber: params.verseNumber }
        );
        confirms[params.revokeDiscipline] = recomputed[params.revokeDiscipline].isFullyApproved;

        await updateDoc(vRef, {
          reviewerApprovals,
          stageSnapshots,
          confirms,
          status: deriveVerseStatus(confirms),
          updatedAt: serverTimestamp(),
          updatedBy: params.adminEmail.toLowerCase()
        });
      }
    } else {
      await updateDoc(vRef, {
        updatedAt: serverTimestamp(),
        updatedBy: params.adminEmail.toLowerCase()
      });
    }

    await logAuditEvent(params.adminEmail, 'DELETE_COMMENT', {
      book: params.book,
      verseId: vId,
      commentId: params.commentId,
      revokedApproval: Boolean(params.revokeDiscipline && params.revokeAuthorEmail)
    });

    return { success: true };
  } catch (err) {
    console.error('softDeleteFirestoreComment error:', err);
    return { success: false, error: String(err) };
  }
}

export async function importVersesToFirestore(payload: {
  book: string;
  verses: ParsedImportVerse[];
  importerName: string;
  importerEmail: string;
}): Promise<{ success: boolean; importedCount?: number; message?: string; error?: string }> {
  if (!db) return { success: false, error: 'Firestore not initialized' };

  try {
    const bookId = bookIdFromName(payload.book);
    // Ensure book doc exists
    await setDoc(
      doc(db, 'books', bookId),
      {
        id: bookId,
        name: payload.book,
        totalVerses: getBookTotalVerses(payload.book),
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );

    const chunkSize = 350;
    for (let i = 0; i < payload.verses.length; i += chunkSize) {
      const batch = writeBatch(db);
      const chunk = payload.verses.slice(i, i + chunkSize);

      for (const iv of chunk) {
        const vId = verseIdFromChapterVerse(iv.chapter, iv.verseNumber);
        const vRef = doc(db, 'books', bookId, 'verses', vId);
        const existingSnap = await getDoc(vRef);
        const existingData = existingSnap.exists() ? existingSnap.data() : null;

        const existingConfirms = (existingData?.confirms || {}) as Partial<VerseConfirms>;
        const updatedConfirms: VerseConfirms = {
          drafter: true,
          tech: Boolean(existingConfirms.tech),
          style: Boolean(existingConfirms.style),
          ortho: Boolean(existingConfirms.ortho),
          theo: Boolean(existingConfirms.theo),
          comm: Boolean(existingConfirms.comm),
          final: Boolean(existingConfirms.final)
        };

        batch.set(
          vRef,
          {
            verseId: `${iv.chapter}:${iv.verseNumber}`,
            verse: iv.verse,
            book: payload.book,
            chapter: iv.chapter,
            verseNumber: iv.verseNumber,
            row: iv.existingRow || existingData?.row || iv.verseNumber + 1,
            oldReading: iv.oldReading || existingData?.oldReading || '',
            proposed: iv.proposed,
            proposedHtml: iv.proposedHtml || '',
            drafterCmt: iv.drafterCmt || '',
            drafterCmtHtml: iv.drafterCmtHtml || '',
            drafterName: payload.importerName,
            drafterEmail: payload.importerEmail.toLowerCase(),
            confirms: updatedConfirms,
            status: deriveVerseStatus(updatedConfirms),
            reviews: existingData?.reviews || {
              tech: '',
              style: '',
              ortho: '',
              theo: '',
              conclusion: '',
              final: ''
            },
            reviewerApprovals: existingData?.reviewerApprovals || {
              tech: {},
              style: {},
              ortho: {},
              theo: {},
              comm: {}
            },
            stageSnapshots: existingData?.stageSnapshots || {},
            finalReading: existingData?.finalReading || '',
            finalLocked: Boolean(existingData?.finalLocked),
            updatedAt: serverTimestamp(),
            updatedBy: payload.importerEmail.toLowerCase()
          },
          { merge: true }
        );
      }

      await batch.commit();
    }

    await logAuditEvent(payload.importerEmail, 'IMPORT_DRAFTER_VERSES', {
      book: payload.book,
      count: payload.verses.length
    });

    return {
      success: true,
      importedCount: payload.verses.length,
      message: `Successfully imported ${payload.verses.length} verse(s) into Cloud Firestore with 1:1 Word colors & highlights.`
    };
  } catch (err) {
    console.error('importVersesToFirestore error:', err);
    return { success: false, error: String(err) };
  }
}

// =============================================================================
// TEAM MANAGEMENT, SCOPING & RBAC
// =============================================================================

export async function saveFirestoreMember(
  member: {
    name: string;
    role: string;
    roles: string[];
    phone: string;
    email: string;
    active: boolean;
    scope?: MemberScope;
    originalEmail?: string;
  },
  adminEmail: string
): Promise<{ success: boolean; message?: string; error?: string }> {
  if (!db) return { success: false, error: 'Firestore not initialized' };
  const emailLower = member.email.trim().toLowerCase();
  if (!emailLower) return { success: false, error: 'Google email is required for Firestore team records.' };

  try {
    // If email changed, remove old doc
    if (member.originalEmail && member.originalEmail.trim().toLowerCase() !== emailLower) {
      await deleteDoc(doc(db, 'team', member.originalEmail.trim().toLowerCase()));
    }

    const cleanRanges =
      member.scope?.mode === 'custom' && member.scope.ranges && member.scope.ranges.length > 0
        ? member.scope.ranges.map((r) => ({
            book: r.book,
            startChapter: r.startChapter,
            endChapter: r.endChapter,
            ...(r.startVerse !== undefined ? { startVerse: r.startVerse } : {}),
            ...(r.endVerse !== undefined ? { endVerse: r.endVerse } : {})
          }))
        : null;

    // Explicitly delete stale nested fields (like deprecated effectiveFrom or old ranges)
    // because Firestore setDoc(..., { merge: true }) otherwise preserves omitted nested map keys.
    const firestoreScope = cleanRanges
      ? { mode: 'custom', ranges: cleanRanges, effectiveFrom: deleteField() }
      : { mode: 'all', ranges: deleteField(), effectiveFrom: deleteField() };

    const plainScope: MemberScope = cleanRanges
      ? { mode: 'custom', ranges: cleanRanges }
      : { mode: 'all' };

    await setDoc(
      doc(db, 'team', emailLower),
      {
        email: emailLower,
        name: member.name.trim(),
        phone: member.phone.trim(),
        roles: member.roles.length > 0 ? member.roles : [member.role],
        active: member.active,
        scope: firestoreScope,
        updatedAt: serverTimestamp(),
        updatedBy: adminEmail.toLowerCase()
      },
      { merge: true }
    );

    await logAuditEvent(adminEmail, 'SAVE_TEAM_MEMBER', {
      memberEmail: emailLower,
      roles: member.roles,
      active: member.active,
      scope: plainScope
    });

    return {
      success: true,
      message: `Team member "${member.name}" saved in Cloud Firestore (synced in real time).`
    };
  } catch (err) {
    console.error('saveFirestoreMember error:', err);
    return { success: false, error: String(err) };
  }
}

export async function countBlockingPendingVersesForMember(
  memberEmail: string,
  memberRoles: string[],
  team: TeamMember[],
  memberScope?: MemberScope
): Promise<{ blockingCount: number; affectedVerses: Array<{ book: string; verseId: string; verse: string; discipline: DisciplineKey }> }> {
  if (!db) return { blockingCount: 0, affectedVerses: [] };
  const firestore = db;

  const emailLower = memberEmail.trim().toLowerCase();
  const emailKey = sanitizeEmailKey(emailLower);
  const memberDisciplines = Array.from(
    new Set(
      memberRoles
        .map((r) => roleToDisciplineKey(r))
        .filter((k): k is DisciplineKey => k !== 'drafter' && k !== 'final')
    )
  );
  if (memberDisciplines.length === 0) return { blockingCount: 0, affectedVerses: [] };

  const existingMember = (team || []).find((m) => (m.email || '').trim().toLowerCase() === emailLower);
  const effectiveScope = memberScope ?? existingMember?.scope;
  const scopedTargetMember: TeamMember = {
    name: existingMember?.name || emailLower,
    email: emailLower,
    phone: existingMember?.phone || '',
    role: memberRoles[0] || existingMember?.role || 'Technical Reviewer',
    roles: memberRoles,
    active: true,
    ...(effectiveScope ? { scope: effectiveScope } : {})
  };

  const booksSnap = await getDocs(collection(firestore, 'books'));
  // If member is restricted to specific books, avoid scanning unrelated books
  const scopedBookSet =
    effectiveScope?.mode === 'custom' && effectiveScope.ranges && effectiveScope.ranges.length > 0
      ? new Set(effectiveScope.ranges.map((r) => r.book.trim().toLowerCase()))
      : null;

  const targetBookDocs = booksSnap.docs.filter((bDoc) => {
    if (!scopedBookSet) return true;
    const bName = String(bDoc.data().name || bDoc.id).trim().toLowerCase();
    return scopedBookSet.has(bName);
  });

  const bookVerseSnapshots = await Promise.all(
    targetBookDocs.map(async (bDoc) => ({
      bookName: String(bDoc.data().name || bDoc.id),
      versesSnap: await getDocs(collection(firestore, 'books', bDoc.id, 'verses'))
    }))
  );

  const affectedVerses: Array<{ book: string; verseId: string; verse: string; discipline: DisciplineKey }> = [];

  for (const { bookName, versesSnap } of bookVerseSnapshots) {
    for (const vDoc of versesSnap.docs) {
      const data = vDoc.data();
      if (data.finalLocked) continue;
      const confirms = (data.confirms || {}) as Partial<VerseConfirms>;
      if (!confirms.drafter) continue;

      const verseContext = {
        book: bookName,
        chapter: Number(data.chapter || 1),
        verseNumber: Number(data.verseNumber || 1)
      };

      // Skip verses outside this member's assignment scope before computing approvals
      if (!isMemberScopedToVerse(scopedTargetMember, verseContext)) continue;

      const candidateDisciplines = memberDisciplines.filter((dk) => {
        if (confirms[dk]) return false;
        const discRecord = data.reviewerApprovals?.[dk]?.[emailKey];
        return discRecord?.status !== 'Y';
      });
      if (candidateDisciplines.length === 0) continue;

      // Compute once per verse instead of once per discipline
      const approv = computeVerseApprovals(
        data.reviews || {},
        confirms,
        team,
        data.reviewerApprovals,
        data.stageSnapshots,
        verseContext
      );

      for (const dk of candidateDisciplines) {
        if (approv[dk].pendingMembers.length === 1) {
          affectedVerses.push({
            book: bookName,
            verseId: vDoc.id,
            verse: String(data.verse || vDoc.id),
            discipline: dk
          });
        }
      }
    }
  }

  return { blockingCount: affectedVerses.length, affectedVerses };
}

export async function saveFirestorePermissions(
  permissions: TeamPermissionsMap,
  adminEmails: string[],
  updatedBy: string
): Promise<{ success: boolean; error?: string }> {
  if (!db) return { success: false, error: 'Firestore not initialized' };
  try {
    const normalizedAdmins = Array.from(new Set(adminEmails.map((e) => e.trim().toLowerCase()).filter(Boolean)));
    await setDoc(
      doc(db, 'settings', 'rbac'),
      {
        permissions,
        adminEmails: normalizedAdmins,
        updatedAt: serverTimestamp(),
        updatedBy: updatedBy.toLowerCase()
      },
      { merge: true }
    );
    await logAuditEvent(updatedBy, 'UPDATE_RBAC', {
      memberCount: Object.keys(permissions).length
    });
    return { success: true };
  } catch (err) {
    console.error('saveFirestorePermissions error:', err);
    return { success: false, error: String(err) };
  }
}

// =============================================================================
// ONE-TIME GOOGLE SHEETS -> FIRESTORE MIGRATION & TEST-ARTIFACT SCRUB
// =============================================================================

export interface MigrationSummary {
  booksCount: number;
  teamCount: number;
  versesCount: number;
  commentsCount: number;
  scrubbedArtifactsCount: number;
  books: string[];
}

export async function runSheetToFirestoreMigration(params: {
  appsScriptUrl: string;
  adminEmail: string;
  scrubTestArtifacts: boolean;
  dryRun: boolean;
  onProgress?: (msg: string) => void;
}): Promise<{ success: boolean; summary?: MigrationSummary; error?: string }> {
  if (!db) return { success: false, error: 'Cloud Firestore is not initialized.' };
  const baseUrl = params.appsScriptUrl.trim();
  if (!baseUrl.startsWith('https://script.google.com')) {
    return { success: false, error: 'A valid Google Apps Script URL is required to read live Sheet data.' };
  }

  const log = (msg: string) => {
    if (params.onProgress) params.onProgress(msg);
  };

  try {
    log('Fetching active books, team directory, and RBAC permissions from Google Sheets…');
    const [booksRes, configRes, permRes] = await Promise.all([
      fetch(`${baseUrl}?action=getBooks`, { redirect: 'follow' }).then((r) => r.json()),
      fetch(`${baseUrl}?action=getConfig`, { redirect: 'follow' }).then((r) => r.json()),
      fetch(`${baseUrl}?action=getPermissions`, { redirect: 'follow' }).then((r) => r.json()).catch(() => ({ success: false }))
    ]);

    if (!booksRes.success || !Array.isArray(booksRes.books)) {
      return { success: false, error: booksRes.error || 'Failed to read books from Google Sheets.' };
    }

    const validBooks: string[] = booksRes.books.filter((b: string) => {
      const clean = String(b || '').trim();
      return clean && !/^sheet\s*\d+$/i.test(clean) && !clean.toLowerCase().includes('config');
    });

    // Deduplicate team members by email into 1 document per person
    const rawTeam: TeamMember[] = Array.isArray(configRes.team) ? configRes.team : [];
    const unifiedMap = new Map<string, { name: string; email: string; phone: string; roles: Set<string>; active: boolean }>();

    for (const m of rawTeam) {
      const email = String(m.email || '').trim().toLowerCase();
      if (!email) continue;
      if (params.scrubTestArtifacts && isTestArtifactAuthor(m.name)) continue;

      if (!unifiedMap.has(email)) {
        unifiedMap.set(email, {
          name: String(m.name || '').trim(),
          email,
          phone: String(m.phone || '').trim(),
          roles: new Set([String(m.role || 'Drafter').trim()]),
          active: m.active !== false && (m.active as unknown) !== 'No'
        });
      } else {
        const ex = unifiedMap.get(email)!;
        if (m.role) ex.roles.add(String(m.role).trim());
        if (!ex.phone && m.phone) ex.phone = String(m.phone).trim();
        if (m.active !== undefined) ex.active = m.active !== false && (m.active as unknown) !== 'No';
      }
    }

    const teamDocs = Array.from(unifiedMap.values());
    let totalVerses = 0;
    let totalComments = 0;
    let scrubbedCount = 0;

    interface MigratedVerseBundle {
      bookName: string;
      verse: VerseItem;
      comments: CommentItem[];
    }
    const versesToWrite: MigratedVerseBundle[] = [];

    for (const bookName of validBooks) {
      const chapCount = getBookChaptersCount(bookName);
      log(`Reading ${bookName} (${chapCount} chapter${chapCount === 1 ? '' : 's'}) from Google Sheets…`);

      for (let ch = 1; ch <= chapCount; ch++) {
        const url = new URL(baseUrl);
        url.searchParams.set('action', 'getVerses');
        url.searchParams.set('book', bookName);
        url.searchParams.set('chapter', String(ch));

        const chRes = await fetch(url.toString(), { redirect: 'follow' }).then((r) => r.json());
        if (!chRes.success || !Array.isArray(chRes.verses)) continue;

        for (const rawV of chRes.verses as VerseItem[]) {
          // Only migrate verses that actually have draft/review/final data or exist in sheet
          const hasAnyContent =
            Boolean(rawV.proposed?.trim()) ||
            Boolean(rawV.drafterCmt?.trim()) ||
            Boolean(rawV.finalReading?.trim()) ||
            Boolean(rawV.reviews?.final?.trim()) ||
            Object.values(rawV.confirms || {}).some(Boolean) ||
            Object.values(rawV.reviews || {}).some((x) => Boolean(x && String(x).trim()));

          if (!hasAnyContent) continue;

          totalVerses++;
          const parsedComments = parseAllReviewsToComments(rawV.reviews, rawV.verse || String(rawV.row));
          const cleanComments: CommentItem[] = [];

          for (const c of parsedComments) {
            if (params.scrubTestArtifacts && isTestArtifactAuthor(c.authorName)) {
              scrubbedCount++;
              continue;
            }
            cleanComments.push(c);
          }

          totalComments += cleanComments.length;
          versesToWrite.push({ bookName, verse: rawV, comments: cleanComments });
        }
      }
    }

    const summary: MigrationSummary = {
      booksCount: validBooks.length,
      teamCount: teamDocs.length,
      versesCount: totalVerses,
      commentsCount: totalComments,
      scrubbedArtifactsCount: scrubbedCount,
      books: validBooks
    };

    if (params.dryRun) {
      log('Dry-run analysis complete.');
      return { success: true, summary };
    }

    // Write Team Directory
    log(`Writing ${teamDocs.length} team member record(s) to Firestore…`);
    const teamBatch = writeBatch(db);
    for (const td of teamDocs) {
      teamBatch.set(
        doc(db, 'team', td.email),
        {
          email: td.email,
          name: td.name,
          phone: td.phone,
          roles: Array.from(td.roles),
          active: td.active,
          scope: { mode: 'all' },
          updatedAt: serverTimestamp(),
          updatedBy: params.adminEmail.toLowerCase()
        },
        { merge: true }
      );
    }
    await teamBatch.commit();

    // Write RBAC Permissions
    const rawPerms: TeamPermissionsMap = (permRes?.success && permRes.permissions) ? permRes.permissions : {};
    await setDoc(
      doc(db, 'settings', 'rbac'),
      {
        permissions: rawPerms,
        adminEmails: [params.adminEmail.toLowerCase()],
        updatedAt: serverTimestamp(),
        updatedBy: params.adminEmail.toLowerCase()
      },
      { merge: true }
    );

    // Write Books metadata
    for (const bookName of validBooks) {
      const bookVerses = versesToWrite.filter((b) => b.bookName === bookName);
      const completedCount = bookVerses.filter((b) => b.verse.confirms?.final).length;
      await setDoc(
        doc(db, 'books', bookIdFromName(bookName)),
        {
          id: bookIdFromName(bookName),
          name: bookName,
          totalVerses: getBookTotalVerses(bookName),
          completedCount,
          initializedAt: serverTimestamp(),
          initializedBy: params.adminEmail.toLowerCase()
        },
        { merge: true }
      );
    }

    // Write Verses and Comments
    log(`Writing ${versesToWrite.length} verses and ${totalComments} comment records to Firestore…`);
    for (let i = 0; i < versesToWrite.length; i += 200) {
      const chunk = versesToWrite.slice(i, i + 200);
      const batch = writeBatch(db);

      for (const item of chunk) {
        const v = item.verse;
        const bookId = bookIdFromName(item.bookName);
        const vId = verseIdFromChapterVerse(v.chapter || 1, v.verseNumber || 1);
        const vRef = doc(db, 'books', bookId, 'verses', vId);

        const confirms: VerseConfirms = {
          drafter: Boolean(v.proposed?.trim()),
          tech: Boolean(v.confirms?.tech),
          style: Boolean(v.confirms?.style),
          ortho: Boolean(v.confirms?.ortho),
          theo: Boolean(v.confirms?.theo),
          comm: Boolean(v.confirms?.comm),
          final: Boolean(v.confirms?.final)
        };

        // Reconstruct discrete reviewerApprovals & immutable stageSnapshots for already-confirmed stages
        const reviewerApprovals: NonNullable<VerseItem['reviewerApprovals']> = {
          tech: {},
          style: {},
          ortho: {},
          theo: {},
          comm: {}
        };
        const stageSnapshots: NonNullable<VerseItem['stageSnapshots']> = {};

        for (const c of item.comments) {
          if (c.isApproval && c.discipline && c.discipline !== 'final') {
            const matchedTeam = teamDocs.find((tm) => tm.name.toLowerCase() === c.authorName.toLowerCase());
            if (matchedTeam) {
              const eKey = sanitizeEmailKey(matchedTeam.email);
              reviewerApprovals[c.discipline]![eKey] = {
                status: 'Y',
                memberName: matchedTeam.name,
                email: matchedTeam.email,
                updatedAt: new Date().toISOString(),
                ...(c.text && c.text !== 'Approved' ? { note: c.text } : {})
              };
            }
          }
        }

        const discKeys: DisciplineKey[] = ['tech', 'style', 'ortho', 'theo', 'comm'];
        for (const dk of discKeys) {
          if (confirms[dk]) {
            stageSnapshots[dk] = {
              locked: true,
              completedAt: new Date().toISOString(),
              approvedBy: Object.values(reviewerApprovals[dk] || {}).map((r) => ({
                name: r.memberName,
                email: r.email
              }))
            };
          }
        }

        batch.set(
          vRef,
          {
            verseId: `${v.chapter}:${v.verseNumber}`,
            verse: v.verse,
            book: item.bookName,
            chapter: v.chapter || 1,
            verseNumber: v.verseNumber || 1,
            row: v.row || (v.verseNumber || 1) + 1,
            status: deriveVerseStatus(confirms),
            oldReading: v.oldReading || '',
            proposed: v.proposed || '',
            proposedHtml: v.proposedHtml || '',
            drafterCmt: v.drafterCmt || '',
            drafterCmtHtml: v.drafterCmtHtml || '',
            confirms,
            reviews: {
              tech: params.scrubTestArtifacts ? '' : v.reviews?.tech || '',
              style: params.scrubTestArtifacts ? '' : v.reviews?.style || '',
              ortho: params.scrubTestArtifacts ? '' : v.reviews?.ortho || '',
              theo: params.scrubTestArtifacts ? '' : v.reviews?.theo || '',
              conclusion: params.scrubTestArtifacts ? '' : v.reviews?.conclusion || '',
              final: v.reviews?.final || v.finalReading || ''
            },
            reviewerApprovals,
            stageSnapshots,
            finalReading: v.reviews?.final || v.finalReading || '',
            finalLocked: Boolean(confirms.final),
            updatedAt: serverTimestamp(),
            updatedBy: params.adminEmail.toLowerCase()
          },
          { merge: true }
        );
      }
      await batch.commit();
    }

    // Write structured comments subcollections
    for (const item of versesToWrite) {
      if (item.comments.length === 0) continue;
      const bookId = bookIdFromName(item.bookName);
      const vId = verseIdFromChapterVerse(item.verse.chapter || 1, item.verse.verseNumber || 1);
      const cBatch = writeBatch(db);
      item.comments.forEach((c, idx) => {
        const cRef = doc(db!, 'books', bookId, 'verses', vId, 'comments', `migrated_${idx}`);
        const matchedTeam = teamDocs.find((tm) => tm.name.toLowerCase() === c.authorName.toLowerCase());
        cBatch.set(cRef, {
          discipline: c.discipline || 'tech',
          authorName: c.authorName,
          authorEmail: matchedTeam?.email || '',
          authorRole: c.authorRole,
          text: c.text,
          isApproval: Boolean(c.isApproval),
          approvalStatus: c.isApproval ? 'Y' : 'N',
          createdAt: serverTimestamp(),
          deleted: false
        });
      });
      await cBatch.commit();
    }

    await logAuditEvent(params.adminEmail, 'MIGRATE_SHEETS_TO_FIRESTORE', summary as unknown as Record<string, unknown>);
    setBackendMode('firestore');
    log('Migration completed! Cloud Firestore is now the active live backend.');

    return { success: true, summary };
  } catch (err) {
    console.error('Migration error:', err);
    return { success: false, error: String(err) };
  }
}

// =============================================================================
// FREE $0 JSON BACKUP EXPORT
// =============================================================================

export async function exportFirestoreFullBackup(): Promise<{ success: boolean; json?: string; filename?: string; error?: string }> {
  if (!db) return { success: false, error: 'Firestore not initialized.' };
  try {
    const [teamSnap, rbacSnap, booksSnap] = await Promise.all([
      getDocs(collection(db, 'team')),
      getDoc(doc(db, 'settings', 'rbac')),
      getDocs(collection(db, 'books'))
    ]);

    const booksData: Record<string, unknown> = {};
    for (const bDoc of booksSnap.docs) {
      const versesSnap = await getDocs(collection(db, 'books', bDoc.id, 'verses'));
      const verses: Record<string, unknown> = {};
      for (const vDoc of versesSnap.docs) {
        const commentsSnap = await getDocs(collection(db, 'books', bDoc.id, 'verses', vDoc.id, 'comments'));
        verses[vDoc.id] = {
          ...vDoc.data(),
          comments: commentsSnap.docs.map((c) => ({ id: c.id, ...c.data() }))
        };
      }
      booksData[bDoc.id] = {
        meta: bDoc.data(),
        verses
      };
    }

    const payload = {
      exportedAt: new Date().toISOString(),
      schemaVersion: 'glbc-firestore-v1',
      team: teamSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      rbac: rbacSnap.exists() ? rbacSnap.data() : null,
      books: booksData
    };

    const dateTag = new Date().toISOString().slice(0, 10);
    return {
      success: true,
      json: JSON.stringify(payload, null, 2),
      filename: `glbc-firestore-backup-${dateTag}.json`
    };
  } catch (err) {
    console.error('exportFirestoreFullBackup error:', err);
    return { success: false, error: String(err) };
  }
}

// =============================================================================
// TWO-LEVEL NOTIFICATION SUBSCRIPTIONS & CROSS-DEVICE READ STATE
// =============================================================================

function toIsoTimestamp(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

function getNotifStorageKey(emailLower: string): string {
  return `glbc_user_notif_state_${emailLower}`;
}

function readCachedUserNotifState(emailLower: string): UserNotificationState {
  const empty: UserNotificationState = { email: emailLower, readThreads: {}, lastMarkedAllReadAt: null };
  if (typeof window === 'undefined') return empty;
  try {
    const raw = localStorage.getItem(getNotifStorageKey(emailLower));
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as UserNotificationState;
    return {
      email: emailLower,
      readThreads: parsed.readThreads || {},
      lastMarkedAllReadAt: parsed.lastMarkedAllReadAt || null,
      updatedAt: parsed.updatedAt || null
    };
  } catch {
    return empty;
  }
}

function writeCachedUserNotifState(emailLower: string, state: UserNotificationState): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getNotifStorageKey(emailLower), JSON.stringify(state));
  } catch {}
}

export function subscribeActivityThreads(
  onData: (threads: ActivityThreadDoc[]) => void,
  maxThreads = 250
): () => void {
  if (!db) {
    onData([]);
    return () => {};
  }

  const q = query(
    collection(db, 'activity_threads'),
    orderBy('updatedAt', 'desc'),
    limit(maxThreads)
  );

  return onSnapshot(
    q,
    (snap) => {
      const threads: ActivityThreadDoc[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        threads.push({
          id: docSnap.id,
          book: String(d.book || 'Romans'),
          bookId: String(d.bookId || bookIdFromName(String(d.book || 'Romans'))),
          chapter: Number(d.chapter || 1),
          verseNumber: Number(d.verseNumber || 1),
          verse: String(d.verse || ''),
          discipline: (d.discipline || 'tech') as NotificationDiscipline,
          lastEventType: (d.lastEventType || 'comment') as NotificationEventType,
          lastAuthorName: String(d.lastAuthorName || 'Team Member'),
          lastAuthorEmail: String(d.lastAuthorEmail || ''),
          lastPreview: String(d.lastPreview || ''),
          totalCount: Number(d.totalCount || 0),
          commentCount: Number(d.commentCount || 0),
          approvalCount: Number(d.approvalCount || 0),
          updatedAt: toIsoTimestamp(d.updatedAt)
        });
      });
      onData(threads);
    },
    (err) => {
      console.warn('subscribeActivityThreads warning:', err);
    }
  );
}

export function subscribeActivityEvents(
  onData: (events: ActivityEventDoc[]) => void,
  maxEvents = 120
): () => void {
  if (!db) {
    onData([]);
    return () => {};
  }

  const q = query(
    collection(db, 'activity_events'),
    orderBy('createdAt', 'desc'),
    limit(maxEvents)
  );

  return onSnapshot(
    q,
    (snap) => {
      const events: ActivityEventDoc[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        events.push({
          id: docSnap.id,
          threadId: String(d.threadId || ''),
          book: String(d.book || 'Romans'),
          bookId: String(d.bookId || bookIdFromName(String(d.book || 'Romans'))),
          chapter: Number(d.chapter || 1),
          verseNumber: Number(d.verseNumber || 1),
          verse: String(d.verse || ''),
          discipline: (d.discipline || 'tech') as NotificationDiscipline,
          eventType: (d.eventType || 'comment') as NotificationEventType,
          authorName: String(d.authorName || 'Team Member'),
          authorEmail: String(d.authorEmail || ''),
          authorRole: String(d.authorRole || ''),
          preview: String(d.preview || ''),
          createdAt: toIsoTimestamp(d.createdAt)
        });
      });
      onData(events);
    },
    (err) => {
      console.warn('subscribeActivityEvents warning:', err);
    }
  );
}

export function subscribeUserNotificationState(
  userEmail: string,
  onData: (state: UserNotificationState) => void
): () => void {
  const emailLower = userEmail.trim().toLowerCase();
  if (!emailLower) {
    onData({ email: '', readThreads: {}, lastMarkedAllReadAt: null });
    return () => {};
  }

  onData(readCachedUserNotifState(emailLower));

  if (!db) return () => {};

  const ref = doc(db, 'user_notifications', emailLower);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        const cached = readCachedUserNotifState(emailLower);
        onData(cached);
        return;
      }
      const d = snap.data();
      const state: UserNotificationState = {
        email: emailLower,
        readThreads: (d.readThreads as UserNotificationState['readThreads']) || {},
        lastMarkedAllReadAt: d.lastMarkedAllReadAt ? String(d.lastMarkedAllReadAt) : null,
        updatedAt: d.updatedAt ? toIsoTimestamp(d.updatedAt) : null
      };
      writeCachedUserNotifState(emailLower, state);
      onData(state);
    },
    (err) => {
      console.warn('subscribeUserNotificationState warning:', err);
    }
  );
}

export async function markNotificationThreadsRead(
  userEmail: string,
  entries: Array<{ threadId: string; seenCount: number }>
): Promise<void> {
  const emailLower = userEmail.trim().toLowerCase();
  if (!emailLower || entries.length === 0) return;

  const nowIso = new Date().toISOString();
  const cached = readCachedUserNotifState(emailLower);
  const nextReadThreads = { ...cached.readThreads };
  const firestorePatch: Record<string, { seenCount: number; readAt: string }> = {};

  let changed = false;
  for (const { threadId, seenCount } of entries) {
    const prevCount = nextReadThreads[threadId]?.seenCount ?? -1;
    if (seenCount > prevCount) {
      const cursor = { seenCount, readAt: nowIso };
      nextReadThreads[threadId] = cursor;
      firestorePatch[threadId] = cursor;
      changed = true;
    }
  }

  if (!changed) return;

  const nextState: UserNotificationState = {
    ...cached,
    email: emailLower,
    readThreads: nextReadThreads,
    updatedAt: nowIso
  };
  writeCachedUserNotifState(emailLower, nextState);

  if (!db) return;
  try {
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'user_notifications', emailLower),
      {
        email: emailLower,
        readThreads: firestorePatch,
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );
    await commitBatchResilient(batch);
  } catch (err) {
    console.warn('markNotificationThreadsRead warning:', err);
  }
}

export async function markAllNotificationsReadForUser(
  userEmail: string,
  threads: ActivityThreadDoc[]
): Promise<void> {
  const emailLower = userEmail.trim().toLowerCase();
  if (!emailLower) return;

  const nowIso = new Date().toISOString();
  const cached = readCachedUserNotifState(emailLower);
  const nextReadThreads = { ...cached.readThreads };

  for (const t of threads) {
    const prev = nextReadThreads[t.id]?.seenCount ?? 0;
    if (t.totalCount > prev) {
      nextReadThreads[t.id] = { seenCount: t.totalCount, readAt: nowIso };
    }
  }

  const nextState: UserNotificationState = {
    email: emailLower,
    readThreads: nextReadThreads,
    lastMarkedAllReadAt: nowIso,
    updatedAt: nowIso
  };
  writeCachedUserNotifState(emailLower, nextState);

  if (!db) return;
  try {
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'user_notifications', emailLower),
      {
        email: emailLower,
        readThreads: nextReadThreads,
        lastMarkedAllReadAt: nowIso,
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );
    await commitBatchResilient(batch);
  } catch (err) {
    console.warn('markAllNotificationsReadForUser warning:', err);
  }
}
