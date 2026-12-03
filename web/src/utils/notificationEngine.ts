import type {
  ActivityEventDoc,
  ActivityThreadDoc,
  BookNotificationSummary,
  NotificationDiscipline,
  OpenBookNotificationItem,
  TeamMember,
  UserNotificationState
} from '../types';
import { isMemberScopedToVerse } from './approvalEngine';

const DISCIPLINE_DISPLAY_LABELS: Record<NotificationDiscipline, string> = {
  tech: 'Technical Review',
  style: 'Style & Language',
  ortho: 'Orthographic Review',
  theo: 'Theological Review',
  comm: 'Committee Conclusion',
  final: 'Final Editor'
};

export function getNotificationDisciplineLabel(disc: NotificationDiscipline): string {
  return DISCIPLINE_DISPLAY_LABELS[disc] || disc;
}

export function buildActivityThreadId(
  bookId: string,
  chapter: number,
  verseNumber: number,
  discipline: NotificationDiscipline
): string {
  return `${bookId}__${chapter}_${verseNumber}__${discipline}`;
}

/**
 * Role-relevant + Scope-filtered recipient check:
 * - Peer Reviewers (tech/style/ortho/theo) receive updates in their assigned discipline(s).
 * - Drafters receive all reviewer, committee, and final-editor updates on verses within scope.
 * - Committee receives discipline + committee updates within scope.
 * - Final Editors & Super Admins receive all stage updates within scope.
 * - Users never receive notifications for their own actions.
 */
export function isNotificationRelevantToUser(
  item: {
    book: string;
    chapter: number;
    verseNumber: number;
    discipline: NotificationDiscipline;
    authorEmail?: string;
    authorName?: string;
  },
  user: TeamMember | null,
  isSuperAdmin = false
): boolean {
  if (!user) return false;

  const userEmail = (user.email || '').trim().toLowerCase();
  const authorEmail = (item.authorEmail || '').trim().toLowerCase();
  if (userEmail && authorEmail && userEmail === authorEmail) {
    return false;
  }
  if (!userEmail && user.name && item.authorName && user.name.trim().toLowerCase() === item.authorName.trim().toLowerCase()) {
    return false;
  }

  if (!isMemberScopedToVerse(user, { book: item.book, chapter: item.chapter, verseNumber: item.verseNumber })) {
    return false;
  }

  if (isSuperAdmin) return true;

  const allRoles = (user.roles && user.roles.length > 0 ? user.roles : [user.role]).map((r) =>
    String(r || '').toLowerCase()
  );

  if (allRoles.some((r) => r.includes('final') || r.includes('admin'))) {
    return true;
  }
  if (allRoles.some((r) => r.includes('draft'))) {
    return true;
  }
  if (allRoles.some((r) => r.includes('comm'))) {
    return (
      item.discipline === 'tech' ||
      item.discipline === 'style' ||
      item.discipline === 'ortho' ||
      item.discipline === 'theo' ||
      item.discipline === 'comm'
    );
  }

  return allRoles.some((r) => {
    if (item.discipline === 'tech') return r.includes('tech');
    if (item.discipline === 'style') return r.includes('style') || r.includes('lang');
    if (item.discipline === 'ortho') return r.includes('ortho');
    if (item.discipline === 'theo') return r.includes('theo');
    return false;
  });
}

export function getThreadUnreadCount(
  thread: ActivityThreadDoc,
  readState: UserNotificationState | null
): number {
  const total = Math.max(0, Number(thread.totalCount) || 0);
  if (total === 0) return 0;

  if (readState?.lastMarkedAllReadAt && thread.updatedAt) {
    const markedAllMs = Date.parse(readState.lastMarkedAllReadAt);
    const updatedMs = Date.parse(thread.updatedAt);
    if (!Number.isNaN(markedAllMs) && !Number.isNaN(updatedMs) && updatedMs <= markedAllMs) {
      return 0;
    }
  }

  const cursor = readState?.readThreads?.[thread.id];
  if (!cursor) {
    return total;
  }

  return Math.max(0, total - (Number(cursor.seenCount) || 0));
}

export interface ComputedNotificationView {
  totalUnreadCount: number;
  unreadThreadCount: number;
  openBookItems: OpenBookNotificationItem[];
  otherBookSummaries: BookNotificationSummary[];
  unreadByBook: Record<string, number>;
  unreadByVerseInOpenBook: Record<string, number>;
}

export function computeTwoLevelNotifications(
  threads: ActivityThreadDoc[],
  readState: UserNotificationState | null,
  currentBook: string,
  user: TeamMember | null,
  isSuperAdmin = false
): ComputedNotificationView {
  const cleanCurrentBook = currentBook.trim().toLowerCase();
  const openBookItems: OpenBookNotificationItem[] = [];
  const otherMap = new Map<
    string,
    {
      book: string;
      unreadCount: number;
      verseKeys: Set<string>;
      latestAt: string;
      threads: OpenBookNotificationItem[];
    }
  >();
  const unreadByBook: Record<string, number> = {};
  const unreadByVerseInOpenBook: Record<string, number> = {};
  let totalUnreadCount = 0;
  let unreadThreadCount = 0;

  for (const thread of threads) {
    if (
      !isNotificationRelevantToUser(
        {
          book: thread.book,
          chapter: thread.chapter,
          verseNumber: thread.verseNumber,
          discipline: thread.discipline,
          authorEmail: thread.lastAuthorEmail,
          authorName: thread.lastAuthorName
        },
        user,
        isSuperAdmin
      )
    ) {
      continue;
    }

    const unreadCount = getThreadUnreadCount(thread, readState);
    if (unreadCount <= 0) continue;

    totalUnreadCount += unreadCount;
    unreadThreadCount += 1;

    const bookKey = thread.book.trim().toLowerCase();
    unreadByBook[bookKey] = (unreadByBook[bookKey] || 0) + unreadCount;

    const item: OpenBookNotificationItem = {
      thread,
      unreadCount,
      isUnread: true,
      disciplineLabel: getNotificationDisciplineLabel(thread.discipline)
    };

    if (bookKey === cleanCurrentBook) {
      openBookItems.push(item);
      const vKey = `${thread.chapter}:${thread.verseNumber}`;
      unreadByVerseInOpenBook[vKey] = (unreadByVerseInOpenBook[vKey] || 0) + unreadCount;
    } else {
      const existing = otherMap.get(bookKey);
      const vKey = `${thread.chapter}:${thread.verseNumber}`;
      if (!existing) {
        otherMap.set(bookKey, {
          book: thread.book,
          unreadCount,
          verseKeys: new Set([vKey]),
          latestAt: thread.updatedAt,
          threads: [item]
        });
      } else {
        existing.unreadCount += unreadCount;
        existing.verseKeys.add(vKey);
        if (thread.updatedAt > existing.latestAt) {
          existing.latestAt = thread.updatedAt;
        }
        existing.threads.push(item);
      }
    }
  }

  openBookItems.sort((a, b) => {
    if (a.thread.chapter !== b.thread.chapter) return a.thread.chapter - b.thread.chapter;
    if (a.thread.verseNumber !== b.thread.verseNumber) return a.thread.verseNumber - b.thread.verseNumber;
    return b.thread.updatedAt.localeCompare(a.thread.updatedAt);
  });

  const otherBookSummaries: BookNotificationSummary[] = Array.from(otherMap.values())
    .map((entry) => ({
      book: entry.book,
      unreadCount: entry.unreadCount,
      verseCount: entry.verseKeys.size,
      latestAt: entry.latestAt,
      threads: entry.threads
    }))
    .sort((a, b) => b.latestAt.localeCompare(a.latestAt));

  return {
    totalUnreadCount,
    unreadThreadCount,
    openBookItems,
    otherBookSummaries,
    unreadByBook,
    unreadByVerseInOpenBook
  };
}

export interface NotificationHistoryLists {
  comments: ActivityEventDoc[];
  approvals: ActivityEventDoc[];
  combined: ActivityEventDoc[];
}

/**
 * Slices the latest 20 relevant comments and latest 10 relevant approvals (30 total).
 */
export function buildRecentNotificationHistory(
  events: ActivityEventDoc[],
  user: TeamMember | null,
  isSuperAdmin = false
): NotificationHistoryLists {
  const relevant = events.filter((ev) =>
    isNotificationRelevantToUser(
      {
        book: ev.book,
        chapter: ev.chapter,
        verseNumber: ev.verseNumber,
        discipline: ev.discipline,
        authorEmail: ev.authorEmail,
        authorName: ev.authorName
      },
      user,
      isSuperAdmin
    )
  );

  const comments = relevant.filter((e) => e.eventType === 'comment').slice(0, 20);
  const approvals = relevant.filter((e) => e.eventType === 'approval').slice(0, 10);
  const combined = [...comments, ...approvals].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return { comments, approvals, combined };
}

export function isEventUnread(
  event: ActivityEventDoc,
  threadsById: Record<string, ActivityThreadDoc>,
  readState: UserNotificationState | null
): boolean {
  if (readState?.lastMarkedAllReadAt && event.createdAt) {
    const markedAllMs = Date.parse(readState.lastMarkedAllReadAt);
    const createdMs = Date.parse(event.createdAt);
    if (!Number.isNaN(markedAllMs) && !Number.isNaN(createdMs) && createdMs <= markedAllMs) {
      return false;
    }
  }

  const cursor = readState?.readThreads?.[event.threadId];
  if (!cursor) {
    const thread = threadsById[event.threadId];
    if (!thread) return true;
    return getThreadUnreadCount(thread, readState) > 0;
  }

  const readMs = Date.parse(cursor.readAt);
  const createdMs = Date.parse(event.createdAt);
  if (!Number.isNaN(readMs) && !Number.isNaN(createdMs)) {
    return createdMs > readMs;
  }

  const thread = threadsById[event.threadId];
  return thread ? getThreadUnreadCount(thread, readState) > 0 : false;
}

export function formatRelativeNotificationTime(isoDate: string): string {
  if (!isoDate) return 'Just now';
  const ms = Date.parse(isoDate);
  if (Number.isNaN(ms)) return 'Just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(ms).toLocaleDateString();
}
