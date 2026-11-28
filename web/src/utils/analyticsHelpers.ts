import type {
  BookAnalytics,
  TeamMember,
  VerseConfirms,
  VerseReviews,
  VerseItem,
  DisciplineKey,
  ReviewerApprovalRecord,
  StageSnapshotRecord,
  MemberStageBottlenecks
} from '../types';
import { computeVerseApprovals, isMemberScopedToVerse, sanitizeEmailKey } from './approvalEngine';
import { hasDrafterProposal } from './verseKey';
import { getBookTotalVerses } from '../services/kjvService';

/**
 * Canonical 6-stage translation funnel definitions shared across Desktop,
 * Mobile, and Tablet Coordinator Analytics views.
 */
export const ANALYTICS_STAGE_CONFIGS = [
  {
    label: '1. Not Started',
    desc: 'Draft upload pending',
    key: 'notStarted' as const,
    color: 'var(--analytics-stage-grey, #94a3b8)'
  },
  {
    label: '2. Awaiting Review',
    desc: 'Draft uploaded; ready for 4 review disciplines',
    key: 'awaitingReview' as const,
    color: 'var(--analytics-stage-blue-lt, #38bdf8)'
  },
  {
    label: '3. Under Active Review',
    desc: '1–3 review disciplines approved (Tech, Style, Ortho, Theo)',
    key: 'underReview' as const,
    color: 'var(--analytics-stage-blue, #2563eb)'
  },
  {
    label: '4. Awaiting Committee',
    desc: 'All 4 disciplines approved; awaiting committee consensus',
    key: 'awaitingCommittee' as const,
    color: 'var(--analytics-stage-amber, #f59e0b)'
  },
  {
    label: '5. Needs Final Editor',
    desc: 'Committee consensus reached; awaiting Final Editor sign-off',
    key: 'needsFinal' as const,
    color: 'var(--analytics-stage-orange, #ea580c)'
  },
  {
    label: '6. Completed (Done)',
    desc: 'Final canonical reading signed off and locked',
    key: 'done' as const,
    color: 'var(--analytics-stage-green, #10b981)'
  }
] as const;

export const ANALYTICS_BOTTLENECK_CONFIGS = [
  { key: 'orthographic', title: 'Orthographic Review', shortTitle: 'Orthography', icon: '📝' },
  { key: 'style', title: 'Style & Language Review', shortTitle: 'Style', icon: '✒️' },
  { key: 'technical', title: 'Technical Review', shortTitle: 'Technical', icon: '🏛️' },
  { key: 'theological', title: 'Theological Review', shortTitle: 'Theology', icon: '📖' },
  { key: 'committee', title: 'Committee Consensus', shortTitle: 'Committee', icon: '👥' },
  { key: 'final', title: 'Final Editor Sign-Off', shortTitle: 'Final Editor', icon: '✍️' }
] as const;

export type BottleneckKey = typeof ANALYTICS_BOTTLENECK_CONFIGS[number]['key'];

/**
 * Resolves pending count for each bottleneck card with stage fallback for Committee & Final.
 */
export function getBottleneckCount(
  key: BottleneckKey,
  bottlenecks: BookAnalytics['bottlenecks'],
  stages: BookAnalytics['stages']
): number {
  if (key === 'committee') return bottlenecks.committee || stages.awaitingCommittee;
  if (key === 'final') return bottlenecks.finalEditor || stages.needsFinal;
  return bottlenecks[key as keyof typeof bottlenecks] ?? 0;
}

/**
 * Matches active team members across primary and secondary roles for a given bottleneck stage.
 */
export function getAssignedMembersForStage(team: TeamMember[], roleKey: string): TeamMember[] {
  const k = roleKey.toLowerCase();
  return team.filter((m) => {
    if (m.active === false) return false;
    const combinedRoles = [...(m.roles || []), m.role].filter(Boolean).map((r) => r.toLowerCase());
    return combinedRoles.some((r) => {
      if (k === 'orthographic') return r.includes('ortho');
      if (k === 'style') return r.includes('style') || r.includes('lang');
      if (k === 'technical') return r.includes('tech');
      if (k === 'theological') return r.includes('theo');
      if (k === 'committee') return r.includes('comm');
      if (k === 'final') return r.includes('final') || r.includes('edit');
      return false;
    });
  });
}

/**
 * Counts unique active scholars (deduplicating members who hold multiple roles).
 */
export function countUniqueActiveMembers(team: TeamMember[]): number {
  const seen = new Set<string>();
  return team.filter((m) => {
    if (m.active === false) return false;
    const key = (m.email || m.name || '').trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).length;
}

/**
 * Case-insensitive check for whether the selected book is initialized in the workspace.
 */
export function isAnalyticsBookUninitialized(
  analytics: BookAnalytics,
  currentBook: string,
  availableBooks?: string[]
): boolean {
  if (analytics.isUninitialized) return true;
  if (!availableBooks || availableBooks.length === 0) return false;
  const target = currentBook.trim().toLowerCase();
  return !availableBooks.some((b) => b.trim().toLowerCase() === target);
}

export interface AnalyticsVerseInput {
  chapter: number;
  verseNumber: number;
  status?: VerseItem['status'];
  proposed?: string;
  proposedHtml?: string;
  finalReading?: string;
  confirms?: Partial<VerseConfirms>;
  reviews?: Partial<VerseReviews>;
  reviewerApprovals?: Partial<Record<DisciplineKey, Record<string, ReviewerApprovalRecord>>>;
  stageSnapshots?: Partial<Record<DisciplineKey | 'drafter' | 'final', StageSnapshotRecord>>;
}

function deriveAnalyticsStatus(confirms: Partial<VerseConfirms>): VerseItem['status'] {
  if (confirms.final) return 'Done';
  if (confirms.comm) return 'Needs Final';
  if (confirms.tech && confirms.style && confirms.ortho && confirms.theo) return 'Awaiting Committee';
  if (confirms.tech || confirms.style || confirms.ortho || confirms.theo) return 'Under Review';
  if (confirms.drafter) return 'Awaiting Review';
  return 'Not Started';
}

function ensureMemberBucket(
  map: Record<string, MemberStageBottlenecks>,
  member: TeamMember
): MemberStageBottlenecks {
  const key = sanitizeEmailKey(member.email || member.name);
  if (!map[key]) {
    map[key] = { tech: 0, style: 0, ortho: 0, theo: 0, comm: 0, final: 0 };
  }
  return map[key];
}

/**
 * Computes full 6-stage funnel, stage bottlenecks, and per-member pending counts
 * respecting discrete `reviewerApprovals`, `stageSnapshots`, and Book/Chapter `scope`.
 */
export function computeBookAnalyticsFromDocs(
  book: string,
  verseDocs: AnalyticsVerseInput[],
  team: TeamMember[] = []
): BookAnalytics {
  const total = getBookTotalVerses(book);
  const stages = {
    notStarted: 0,
    awaitingReview: 0,
    underReview: 0,
    awaitingCommittee: 0,
    needsFinal: 0,
    done: 0
  };
  const bottlenecks = {
    technical: 0,
    style: 0,
    orthographic: 0,
    theological: 0,
    committee: 0,
    finalEditor: 0
  };
  const memberBottlenecks: Record<string, MemberStageBottlenecks> = {};

  // Pre-seed buckets for active team members so zero-pending members resolve explicitly as 0
  const activeTeam = (team || []).filter((m) => m && m.active !== false && (m.active as unknown) !== 'No');
  for (const m of activeTeam) {
    ensureMemberBucket(memberBottlenecks, m);
  }

  let trackedCount = 0;
  for (const data of verseDocs) {
    trackedCount++;
    const rawConfirms = (data.confirms || {}) as Partial<VerseConfirms>;
    const hasDraft = hasDrafterProposal({
      proposed: data.proposed || '',
      proposedHtml: data.proposedHtml
    });
    const hasDownstream = Boolean(
      rawConfirms.tech ||
      rawConfirms.style ||
      rawConfirms.ortho ||
      rawConfirms.theo ||
      rawConfirms.comm ||
      rawConfirms.final ||
      (data.finalReading || '').trim()
    );
    const confirms: Partial<VerseConfirms> = !hasDraft && !hasDownstream
      ? { ...rawConfirms, drafter: false }
      : rawConfirms;

    const approvals = activeTeam.length > 0
      ? computeVerseApprovals(
          data.reviews || {},
          confirms,
          activeTeam,
          data.reviewerApprovals,
          data.stageSnapshots,
          { book, chapter: data.chapter, verseNumber: data.verseNumber }
        )
      : null;

    const techDone = Boolean(confirms.tech || (approvals?.tech.totalRequired ? approvals.tech.isFullyApproved : false));
    const styleDone = Boolean(confirms.style || (approvals?.style.totalRequired ? approvals.style.isFullyApproved : false));
    const orthoDone = Boolean(confirms.ortho || (approvals?.ortho.totalRequired ? approvals.ortho.isFullyApproved : false));
    const theoDone = Boolean(confirms.theo || (approvals?.theo.totalRequired ? approvals.theo.isFullyApproved : false));
    const commDone = Boolean(confirms.comm || (approvals?.comm.totalRequired ? approvals.comm.isFullyApproved : false));

    const effectiveConfirms: Partial<VerseConfirms> = {
      ...confirms,
      tech: techDone,
      style: styleDone,
      ortho: orthoDone,
      theo: theoDone,
      comm: commDone
    };

    const status = !hasDraft && !hasDownstream
      ? 'Not Started'
      : (data.status || deriveAnalyticsStatus(effectiveConfirms));

    if (status === 'Done') stages.done++;
    else if (status === 'Needs Final') stages.needsFinal++;
    else if (status === 'Awaiting Committee') stages.awaitingCommittee++;
    else if (status === 'Under Review') stages.underReview++;
    else if (status === 'Awaiting Review') stages.awaitingReview++;
    else stages.notStarted++;

    if (hasDraft && confirms.drafter && !confirms.final) {
      if (!techDone) bottlenecks.technical++;
      if (!styleDone) bottlenecks.style++;
      if (!orthoDone) bottlenecks.orthographic++;
      if (!theoDone) bottlenecks.theological++;
      if (techDone && styleDone && orthoDone && theoDone && !commDone) {
        bottlenecks.committee++;
      }
      if (commDone && !confirms.final) {
        bottlenecks.finalEditor++;
      }

      // Per-member scoped pending counts
      if (approvals) {
        const discKeys: Array<'tech' | 'style' | 'ortho' | 'theo'> = ['tech', 'style', 'ortho', 'theo'];
        for (const dk of discKeys) {
          const discDone =
            dk === 'tech' ? techDone : dk === 'style' ? styleDone : dk === 'ortho' ? orthoDone : theoDone;
          if (!discDone && approvals[dk].pendingMembers.length > 0) {
            const pendingSet = new Set(approvals[dk].pendingMembers.map((n) => n.toLowerCase()));
            for (const member of activeTeam) {
              if (
                pendingSet.has(member.name.trim().toLowerCase()) &&
                isMemberScopedToVerse(member, { book, chapter: data.chapter, verseNumber: data.verseNumber })
              ) {
                const roles = (member.roles && member.roles.length > 0 ? member.roles : [member.role]).map((r) =>
                  String(r || '').toLowerCase()
                );
                const matchesDisc = roles.some((r) =>
                  dk === 'style' ? r.includes('style') || r.includes('lang') : r.includes(dk)
                );
                if (matchesDisc) {
                  ensureMemberBucket(memberBottlenecks, member)[dk]++;
                }
              }
            }
          }
        }

        // Committee per-member pending count (only once all 4 disciplines finish)
        if (techDone && styleDone && orthoDone && theoDone && !commDone && approvals.comm.pendingMembers.length > 0) {
          const pendingSet = new Set(approvals.comm.pendingMembers.map((n) => n.toLowerCase()));
          for (const member of activeTeam) {
            if (
              pendingSet.has(member.name.trim().toLowerCase()) &&
              isMemberScopedToVerse(member, { book, chapter: data.chapter, verseNumber: data.verseNumber })
            ) {
              const roles = (member.roles && member.roles.length > 0 ? member.roles : [member.role]).map((r) =>
                String(r || '').toLowerCase()
              );
              if (roles.some((r) => r.includes('comm'))) {
                ensureMemberBucket(memberBottlenecks, member).comm++;
              }
            }
          }
        }

        // Final Editor per-member scoped count
        if (commDone && !confirms.final) {
          for (const member of activeTeam) {
            if (isMemberScopedToVerse(member, { book, chapter: data.chapter, verseNumber: data.verseNumber })) {
              const roles = (member.roles && member.roles.length > 0 ? member.roles : [member.role]).map((r) =>
                String(r || '').toLowerCase()
              );
              if (roles.some((r) => r.includes('final') || r.includes('edit'))) {
                ensureMemberBucket(memberBottlenecks, member).final++;
              }
            }
          }
        }
      }
    }
  }

  const remainingCanonical = Math.max(0, total - trackedCount);
  stages.notStarted += remainingCanonical;

  const completed = stages.done;
  const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0;

  return {
    book,
    isUninitialized: false,
    total,
    completed,
    completionRate,
    stages,
    bottlenecks,
    ...(activeTeam.length > 0 ? { memberBottlenecks } : {})
  };
}
