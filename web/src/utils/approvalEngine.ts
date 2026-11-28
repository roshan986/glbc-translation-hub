import type {
  VerseReviews,
  VerseConfirms,
  TeamMember,
  VerseApprovals,
  RoleApprovalStatus,
  DisciplineKey,
  ReviewerApprovalRecord,
  StageSnapshotRecord
} from '../types';

interface RoleMapping {
  key: keyof VerseReviews;
  confirmKey: keyof VerseConfirms;
  roleMatch: string;
}

const ROLE_MAPPINGS: Record<keyof VerseApprovals, RoleMapping> = {
  tech: { key: 'tech', confirmKey: 'tech', roleMatch: 'technical' },
  style: { key: 'style', confirmKey: 'style', roleMatch: 'style' },
  ortho: { key: 'ortho', confirmKey: 'ortho', roleMatch: 'ortho' },
  theo: { key: 'theo', confirmKey: 'theo', roleMatch: 'theo' },
  comm: { key: 'conclusion', confirmKey: 'comm', roleMatch: 'comm' },
};

export function sanitizeEmailKey(email: string): string {
  return email
    .trim()
    .toLowerCase()
    .replace(/@/g, '_at_')
    .replace(/[^a-z0-9_]/g, '_');
}

/**
 * Checks whether a team member is assigned to review a given (book, chapter, verseNumber)
 * based on their optional Book/Chapter scoping and effectiveFrom starting point (VULN-04).
 */
export function isMemberScopedToVerse(
  member: TeamMember,
  context?: { book?: string; chapter?: number; verseNumber?: number }
): boolean {
  if (!context || !context.book || !member.scope) return true;
  const { scope } = member;

  if (scope.mode !== 'custom' || !scope.ranges || scope.ranges.length === 0) {
    // Legacy effectiveFrom only applies when explicit custom ranges are not set
    if (scope.effectiveFrom && scope.effectiveFrom.book) {
      const effBook = scope.effectiveFrom.book.trim().toLowerCase();
      const curBook = context.book.trim().toLowerCase();
      if (effBook === curBook && context.chapter !== undefined) {
        if (context.chapter < scope.effectiveFrom.chapter) return false;
        if (
          context.chapter === scope.effectiveFrom.chapter &&
          scope.effectiveFrom.verseNumber !== undefined &&
          context.verseNumber !== undefined &&
          context.verseNumber < scope.effectiveFrom.verseNumber
        ) {
          return false;
        }
      }
    }
    return true;
  }

  const curBook = context.book.trim().toLowerCase();
  const curChap = context.chapter ?? 1;
  const curVerse = context.verseNumber;
  return scope.ranges.some((r) => {
    if (!r.book || r.book.trim().toLowerCase() !== curBook) return false;
    if (curChap < r.startChapter || curChap > r.endChapter) return false;
    if (
      curChap === r.startChapter &&
      r.startVerse !== undefined &&
      curVerse !== undefined &&
      curVerse < r.startVerse
    ) {
      return false;
    }
    if (
      curChap === r.endChapter &&
      r.endVerse !== undefined &&
      curVerse !== undefined &&
      curVerse > r.endVerse
    ) {
      return false;
    }
    return true;
  });
}

/**
 * Parses approval signatures from discrete Firestore reviewerApprovals or legacy review columns,
 * respecting Book/Chapter scoping (VULN-04) and immutable stage snapshots (VULN-05).
 */
export function computeVerseApprovals(
  reviews: Partial<VerseReviews>,
  confirms: Partial<VerseConfirms>,
  team: TeamMember[],
  reviewerApprovals?: Partial<Record<DisciplineKey, Record<string, ReviewerApprovalRecord>>>,
  stageSnapshots?: Partial<Record<DisciplineKey | 'drafter' | 'final', StageSnapshotRecord>>,
  context?: { book?: string; chapter?: number; verseNumber?: number }
): VerseApprovals {
  const result: Partial<VerseApprovals> = {};

  const roleKeys: (keyof VerseApprovals)[] = ['tech', 'style', 'ortho', 'theo', 'comm'];

  for (const rk of roleKeys) {
    const mapping = ROLE_MAPPINGS[rk];

    // Find all active scoped team members assigned to this role
    const assignedMembers = (team || []).filter((m) => {
      if (!m || m.active === false || (m.active as unknown) === 'No') return false;
      if (!isMemberScopedToVerse(m, context)) return false;
      const allRoles = (m.roles && m.roles.length > 0 ? m.roles : [m.role]).filter(Boolean);
      return allRoles.some((r) => {
        const s = String(r || '').toLowerCase();
        if (rk === 'tech') return s.includes('tech');
        if (rk === 'style') return s.includes('style') || s.includes('lang');
        if (rk === 'ortho') return s.includes('ortho');
        if (rk === 'theo') return s.includes('theo');
        if (rk === 'comm') return s.includes('comm');
        return false;
      });
    });

    // Deduplicate by lowercase email (or name fallback)
    const uniqueMembersMap = new Map<string, { name: string; email: string }>();
    for (const m of assignedMembers) {
      const name = String(m.name || '').trim();
      const email = String(m.email || '').trim().toLowerCase();
      if (!name) continue;
      const key = email || name.toLowerCase();
      if (!uniqueMembersMap.has(key)) {
        uniqueMembersMap.set(key, { name, email });
      }
    }

    const uniqueMembers = Array.from(uniqueMembersMap.values());
    const totalRequired = uniqueMembers.length;

    const cellText = reviews[mapping.key] || '';
    const isStageSnapshotLocked = stageSnapshots?.[rk]?.locked === true;
    const isSheetFlagConfirmed = confirms[mapping.confirmKey] === true || isStageSnapshotLocked;
    const discMap = reviewerApprovals?.[rk] || {};

    const approvedMembers: string[] = [];
    const pendingMembers: string[] = [];

    for (const member of uniqueMembers) {
      const emailKey = member.email ? sanitizeEmailKey(member.email) : '';
      const discreteRecord = emailKey ? discMap[emailKey] : undefined;

      // Prefer discrete Firestore approval record; fall back to legacy sheet text or locked stage
      let hasApproved = false;
      if (discreteRecord) {
        hasApproved = discreteRecord.status === 'Y';
      } else {
        const regex = new RegExp(
          `(^|\\n)${escapeRegex(member.name)}:\\s*(\\[✓\\s*Approved\\]|Approved|approved)`,
          'i'
        );
        const hasSignature = regex.test(cellText);
        const inSnapshot = Boolean(
          stageSnapshots?.[rk]?.approvedBy?.some(
            (a) =>
              (member.email && a.email.toLowerCase() === member.email) ||
              a.name.toLowerCase() === member.name.toLowerCase()
          )
        );
        hasApproved = hasSignature || inSnapshot || isSheetFlagConfirmed;
      }

      if (hasApproved) {
        approvedMembers.push(member.name);
      } else {
        pendingMembers.push(member.name);
      }
    }

    const approvedCount = approvedMembers.length;
    const isFullyApproved =
      isSheetFlagConfirmed || (totalRequired > 0 && approvedCount >= totalRequired);

    const status: RoleApprovalStatus = {
      totalRequired,
      approvedCount,
      approvedMembers,
      pendingMembers,
      isFullyApproved
    };

    result[rk] = status;
  }

  return result as VerseApprovals;
}

/**
 * Resolves a user role label to its verse approval state and canonical short display label.
 */
export function getRoleConfirmInfo(
  roleName: string,
  approvals: Partial<VerseApprovals> | undefined,
  confirms: Partial<VerseConfirms> | undefined
): { isConfirmed: boolean; label: string } {
  const up = (roleName || '').toUpperCase();
  if (up.includes('TECH')) return { isConfirmed: Boolean(approvals?.tech?.isFullyApproved), label: 'Technical' };
  if (up.includes('STYLE') || up.includes('LANG')) return { isConfirmed: Boolean(approvals?.style?.isFullyApproved), label: 'Style & Language' };
  if (up.includes('ORTHO')) return { isConfirmed: Boolean(approvals?.ortho?.isFullyApproved), label: 'Orthographic' };
  if (up.includes('THEO')) return { isConfirmed: Boolean(approvals?.theo?.isFullyApproved), label: 'Theological' };
  if (up.includes('COMM')) return { isConfirmed: Boolean(approvals?.comm?.isFullyApproved), label: 'Committee' };
  if (up.includes('FINAL')) return { isConfirmed: Boolean(confirms?.final), label: 'Final Editor' };
  if (up.includes('DRAFT')) return { isConfirmed: Boolean(confirms?.drafter), label: 'Drafter' };
  return { isConfirmed: false, label: roleName };
}

/**
 * Formats a standardized approval signature string to log in Google Sheets.
 */
export function formatApprovalSignature(notes?: string): string {
  const cleanNotes = notes?.trim();
  if (cleanNotes) {
    return `[✓ Approved] - ${cleanNotes}`;
  }
  return `[✓ Approved]`;
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
