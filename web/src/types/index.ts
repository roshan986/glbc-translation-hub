export type ReviewerRole =
  | 'DRAFTER'
  | 'TECH'
  | 'STYLE'
  | 'ORTHO'
  | 'THEO'
  | 'COMM'
  | 'FINAL';

export type DisciplineKey = 'tech' | 'style' | 'ortho' | 'theo' | 'comm';

export interface BookChapterRange {
  book: string;
  startChapter: number;
  endChapter: number;
  startVerse?: number;
  endVerse?: number;
}

export interface MemberScope {
  mode: 'all' | 'custom';
  ranges?: BookChapterRange[];
  effectiveFrom?: {
    book: string;
    chapter: number;
    verseNumber?: number;
  };
}

export interface TeamMember {
  name: string;
  role: string;
  phone: string;
  email: string;
  active: boolean;
  avatar?: string;
  avatarColor?: string;
  roles?: string[]; // All assigned roles for this person across multiple Config sheet rows
  scope?: MemberScope;
}

export interface AuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  idToken?: string;
  isSuperAdmin: boolean;
  matchedMember: TeamMember | null;
  activeRole: string;
  availableRoles: string[];
  realRoles?: string[];
  isPreviewMode?: boolean;
}

export interface VerseConfirms {
  drafter: boolean;
  tech: boolean;
  style: boolean;
  ortho: boolean;
  theo: boolean;
  comm: boolean;
  final: boolean;
}

export interface VerseReviews {
  tech: string;
  style: string;
  ortho: string;
  theo: string;
  conclusion: string;
  final: string;
}

export interface WordPair {
  kannada: string;
  english: string;
  kannadaHtml?: string;
  englishHtml?: string;
}

export interface InvestigationNote {
  type: 'grammar' | 'variant' | 'lexical' | 'style';
  title: string;
  text: string;
  html?: string;
}

export interface RoleApprovalStatus {
  totalRequired: number;
  approvedCount: number;
  approvedMembers: string[];
  pendingMembers: string[];
  isFullyApproved: boolean;
}

export interface VerseApprovals {
  tech: RoleApprovalStatus;
  style: RoleApprovalStatus;
  ortho: RoleApprovalStatus;
  theo: RoleApprovalStatus;
  comm: RoleApprovalStatus;
}

export interface ReviewerApprovalRecord {
  status: 'Y' | 'N';
  memberName: string;
  email: string;
  updatedAt?: string;
  note?: string;
}

export interface StageSnapshotRecord {
  locked: boolean;
  completedAt?: string;
  approvedBy: Array<{ name: string; email: string }>;
}

export interface CommentItem {
  id: string;
  discipline?: DisciplineKey | 'final';
  authorName: string;
  authorEmail?: string;
  authorRole: string;
  avatarColor?: string;
  timeAgo: string;
  text: string;
  isApproval?: boolean;
  approvalStatus?: 'Y' | 'N';
  deleted?: boolean;
}

export interface VerseItem {
  row: number;
  verseId?: string; // e.g. "1_1"
  book?: string;
  verse: string; // e.g. "Rom 1:1"
  chapter: number;
  verseNumber: number;
  status: 'Not Started' | 'Awaiting Review' | 'Under Review' | 'Awaiting Committee' | 'Needs Final' | 'Done';
  oldReading: string; // KJV
  proposed: string; // Kannada
  proposedHtml?: string;
  drafterCmt: string;
  drafterCmtHtml?: string;
  drafterName?: string;
  drafterEmail?: string;
  version: string;
  lastEdited: string;
  confirms: VerseConfirms;
  reviews: VerseReviews;
  reviewerApprovals?: Partial<Record<DisciplineKey, Record<string, ReviewerApprovalRecord>>>;
  stageSnapshots?: Partial<Record<DisciplineKey | 'drafter' | 'final', StageSnapshotRecord>>;
  finalReading?: string;
  finalReadingHtml?: string;
  finalLocked?: boolean;
  wordPairs?: WordPair[];
  notes?: InvestigationNote[];
  comments?: CommentItem[];
  approvals?: VerseApprovals;
  isReferenceOnly?: boolean;
  isMissingDraft?: boolean;
}

export interface MemberStageBottlenecks {
  tech: number;
  style: number;
  ortho: number;
  theo: number;
  comm: number;
  final: number;
}

export interface BookAnalytics {
  book?: string;
  isUninitialized?: boolean;
  total: number;
  completed: number;
  completionRate: number;
  stages: {
    notStarted: number;
    awaitingReview: number;
    underReview: number;
    awaitingCommittee: number;
    needsFinal: number;
    done: number;
  };
  bottlenecks: {
    technical: number;
    style: number;
    orthographic: number;
    theological: number;
    committee: number;
    finalEditor: number;
  };
  memberBottlenecks?: Record<string, MemberStageBottlenecks>;
}

export interface RichTextRunPayload {
  text: string;
  color?: string | null;
  highlight?: string | null;
  bold?: boolean;
  italic?: boolean;
}

export interface RichTextSectionPayload {
  text: string;
  runs: RichTextRunPayload[];
}

export interface ParsedImportVerse {
  verse: string;
  chapter: number;
  verseNumber: number;
  oldReading: string;
  oldReadingSection?: RichTextSectionPayload;
  proposed: string;
  proposedHtml?: string;
  proposedSection?: RichTextSectionPayload;
  drafterCmt: string;
  drafterCmtHtml?: string;
  drafterCmtSection?: RichTextSectionPayload;
  wordPairs?: WordPair[];
  notes?: InvestigationNote[];
  status: 'ready' | 'conflict' | 'unmatched';
  existingRow?: number;
  existingProposed?: string;
  selectedForImport: boolean;
}

export type BgTheme = 'default' | 'sepia' | 'mist' | 'obsidian';

// ================================================================
//  RBAC & SECURITY CONSOLE DATA MODELS (Tasks 6.3 & 6.5)
// ================================================================

export type AccessLevel = 'edit' | 'read' | 'none';

export type GovernedModule =
  | 'focus'        // Focus Mode Reviewing (4 Disciplines + Drafter)
  | 'committee'    // Committee Chamber Deliberation
  | 'final'        // Final Editor Sign-off
  | 'analytics'    // Coordinator Analytics & WhatsApp Alerts
  | 'settings'     // Settings Hub & Sheet Setup Tools
  | 'admin';       // Security Console & App Governance (delegated by Super Admin)

export type MemberPermissions = Record<GovernedModule, AccessLevel>;

export const DEFAULT_MEMBER_PERMISSIONS: MemberPermissions = {
  focus: 'edit',
  committee: 'edit',
  final: 'edit',
  analytics: 'edit',
  settings: 'edit',
  admin: 'none'
};

export type TeamPermissionsMap = Record<string, MemberPermissions>;

export type ActiveTab =
  | 'focus'
  | 'committee'
  | 'final'
  | 'drafter'
  | 'analytics'
  | 'notifications'
  | 'settings'
  | 'security';

export type NotificationDiscipline = DisciplineKey | 'final';
export type NotificationEventType = 'comment' | 'approval';

export interface ActivityThreadDoc {
  id: string;
  book: string;
  bookId: string;
  chapter: number;
  verseNumber: number;
  verse: string;
  discipline: NotificationDiscipline;
  lastEventType: NotificationEventType;
  lastAuthorName: string;
  lastAuthorEmail: string;
  lastPreview: string;
  totalCount: number;
  commentCount: number;
  approvalCount: number;
  updatedAt: string;
}

export interface ActivityEventDoc {
  id: string;
  threadId: string;
  book: string;
  bookId: string;
  chapter: number;
  verseNumber: number;
  verse: string;
  discipline: NotificationDiscipline;
  eventType: NotificationEventType;
  authorName: string;
  authorEmail: string;
  authorRole: string;
  preview: string;
  createdAt: string;
}

export interface ThreadReadCursor {
  seenCount: number;
  readAt: string;
}

export interface UserNotificationState {
  email: string;
  readThreads: Record<string, ThreadReadCursor>;
  lastMarkedAllReadAt?: string | null;
  updatedAt?: string | null;
}

export interface OpenBookNotificationItem {
  thread: ActivityThreadDoc;
  unreadCount: number;
  isUnread: boolean;
  disciplineLabel: string;
}

export interface BookNotificationSummary {
  book: string;
  unreadCount: number;
  verseCount: number;
  latestAt: string;
  threads: OpenBookNotificationItem[];
}

export interface NotificationTarget {
  book: string;
  chapter: number;
  verseNumber: number;
  verse: string;
  discipline?: NotificationDiscipline;
}

export interface PermissionsApiResponse {
  success: boolean;
  permissions?: TeamPermissionsMap;
  updatedAt?: string | null;
  updatedBy?: string | null;
  message?: string;
  error?: string;
}

