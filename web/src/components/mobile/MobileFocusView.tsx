import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  CheckCircle2,
  Copy,
  Check,
  X,
  Send,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Lock,
  Unlock,
  FileText,
  Sparkles,
  MessageSquare,
  LayoutGrid,
  Calendar,
  Trash2,
  CheckCheck,
  ShieldCheck,
  BookOpen
} from 'lucide-react';
import type { VerseItem, TeamMember, ReviewerRole, CommentItem, NotificationDiscipline } from '../../types';
import { useAuth } from '../../contexts/AuthContext';
import type { ActiveTab } from '../Sidebar';
import { parseDrafterComments, trimReadingHtml } from '../../utils/drafterParser';
import { getKjvVerse } from '../../services/kjvService';
import { computeVerseApprovals, isMemberScopedToVerse } from '../../utils/approvalEngine';
import { matchesCommentDiscipline } from '../../utils/commentSync';
import { getVerseKey, hasDrafterProposal, isVerseMissingDraft, getStatusBadgeColor } from '../../utils/verseKey';
import { calculatePacingStats } from '../../utils/pacingEngine';
import { showToast } from '../../utils/toast';
import { ApprovalImpactModal, type ApprovalActionType } from '../ApprovalImpactModal';

const formatVerseRefOnly = (ref: string): string => {
  if (!ref) return '';
  const match = ref.match(/(\d+:\d+)/);
  return match ? match[1] : ref;
};

const roleToDrawerDiscipline = (role?: string): 'tech' | 'style' | 'ortho' | 'theo' | 'comm' => {
  const r = String(role || '').toLowerCase();
  if (r.includes('tech')) return 'tech';
  if (r.includes('style') || r.includes('lang')) return 'style';
  if (r.includes('ortho')) return 'ortho';
  if (r.includes('theo')) return 'theo';
  if (r.includes('comm')) return 'comm';
  // Final Editor and Drafter default to Committee deliberation (not Theological)
  return 'comm';
};

interface MobileFocusViewProps {
  verse: VerseItem;
  currentIndex: number;
  totalInChapter: number;
  allChapterVerses: VerseItem[];
  currentBook?: string;
  currentUser: TeamMember | null;
  team: TeamMember[];
  bookCompletedCount?: number;
  bookTotalCount?: number;
  onNextVerse: () => void;
  onPrevVerse: () => void;
  onSelectVerseIndex: (idx: number) => void;
  onApproveVerse: (verseKey: string, role: ReviewerRole, comment?: string) => Promise<void>;
  onAddComment: (verseKey: string, role: ReviewerRole, comment: string) => Promise<void>;
  onOpenWhatsApp: (verse: VerseItem) => void;
  onNavigateTab: (tab: ActiveTab) => void;
  onApproveConsensus?: (verseKey: string, conclusion: string) => Promise<void>;
  onSubmitFinal?: (verseKey: string, finalText: string) => Promise<void>;
  onSelectUserRole?: (role: string) => void;
  onDeleteComment?: (verse: VerseItem, comment: CommentItem) => Promise<void>;
  onUnlockVerse?: (verse: VerseItem) => Promise<void>;
  unreadByVerse?: Record<string, number>;
  focusDisciplineTarget?: { key: NotificationDiscipline; nonce: number } | null;
  onMarkVerseDisciplineRead?: (verse: VerseItem, discipline: NotificationDiscipline) => void;
}

export const MobileFocusView: React.FC<MobileFocusViewProps> = ({
  verse,
  currentIndex,
  totalInChapter,
  allChapterVerses = [],
  currentBook = 'Romans',
  currentUser,
  team,
  bookCompletedCount,
  bookTotalCount,
  onNextVerse,
  onPrevVerse,
  onSelectVerseIndex,
  onApproveVerse,
  onAddComment,
  onOpenWhatsApp,
  onNavigateTab,
  onApproveConsensus,
  onSubmitFinal,
  onSelectUserRole: _onSelectUserRole,
  onDeleteComment,
  onUnlockVerse,
  unreadByVerse = {},
  focusDisciplineTarget,
  onMarkVerseDisciplineRead
}) => {
  const { hasAdminAccess, canEdit } = useAuth();
  const isFocusEditable = canEdit('focus');
  // Typography State (A- / A+ applied to Proposed Reading)
  const [fontSize, setFontSize] = useState<number>(18);

  // Base Reference Toggle: 'kjv' English vs 'oldKannada'
  const [baseRefTab, setBaseRefTab] = useState<'kjv' | 'oldKannada'>('kjv');

  // Copy Feedback States
  const [copiedBaseRef, setCopiedBaseRef] = useState<boolean>(false);
  const [copiedKannada, setCopiedKannada] = useState<boolean>(false);

  // Drafter Notes Collapsible State
  const [showNotes, setShowNotes] = useState<boolean>(true);
  const [wrapWordPairs, setWrapWordPairs] = useState<boolean>(false);

  // Slide-Up Deliberation Drawer State
  const [showDeliberationDrawer, setShowDeliberationDrawer] = useState<boolean>(false);
  const [drawerDiscipline, setDrawerDiscipline] = useState<'tech' | 'style' | 'ortho' | 'theo' | 'comm'>(() =>
    roleToDrawerDiscipline(currentUser?.role)
  );
  const [showDisciplineModal, setShowDisciplineModal] = useState<boolean>(false);
  const [expandVerseSnippet, setExpandVerseSnippet] = useState<boolean>(false);
  const [drawerCommentText, setDrawerCommentText] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Detail Modal for Back-Translation Word Pairs
  const [inspectingWordPair, setInspectingWordPair] = useState<{
    kannada: string;
    english: string;
    kannadaHtml?: string;
    englishHtml?: string;
  } | null>(null);

  // Final Editor State (MVD-04)
  const [finalReadingText, setFinalReadingText] = useState<string>(verse?.finalReading || verse?.reviews?.final || '');
  const [checklist, setChecklist] = useState({
    fidelity: false,
    register: false,
    theology: false,
    ortho: false
  });
  const [showPreFlightChecklist, setShowPreFlightChecklist] = useState<boolean>(false);
  const [isSubmittingFinal, setIsSubmittingFinal] = useState<boolean>(false);
  const [confirmUnlock, setConfirmUnlock] = useState<boolean>(false);
  const [isUnlocking, setIsUnlocking] = useState<boolean>(false);

  // Y/N Impact Confirmation Modal State
  const [showImpactModal, setShowImpactModal] = useState<boolean>(false);
  const [impactConfig, setImpactConfig] = useState<{
    actionType: ApprovalActionType;
    stageTitle: string;
    roleName: string;
    commentText?: string;
    nextVerseRef: string | null;
    onConfirm: () => Promise<void>;
  } | null>(null);

  useEffect(() => {
    setFinalReadingText(verse?.finalReading || verse?.reviews?.final || '');
    setChecklist({ fidelity: false, register: false, theology: false, ortho: false });
  }, [verse?.verseId, verse?.row, verse?.finalReading, verse?.reviews?.final]);

  // Canonical Status Badge Color matching Desktop
  const statusBadgeColor = getStatusBadgeColor(verse?.status);

  // Jump to Verse Popover State
  const [showJumpGrid, setShowJumpGrid] = useState<boolean>(false);
  const jumpGridRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showJumpGrid) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (jumpGridRef.current && !jumpGridRef.current.contains(e.target as Node)) {
        setShowJumpGrid(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showJumpGrid]);

  // Target Date & Completion Pacing State
  const [targetDateStr] = useState<string>(() => {
    return localStorage.getItem(`glbc_target_date_${currentBook}`) || '';
  });
  const [showTargetPopover, setShowTargetPopover] = useState<boolean>(false);
  const targetPopoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showTargetPopover) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (targetPopoverRef.current && !targetPopoverRef.current.contains(e.target as Node)) {
        setShowTargetPopover(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showTargetPopover]);

  const countdownStats = useMemo(() => {
    const total = bookTotalCount || allChapterVerses?.length || 1;
    const completed = bookCompletedCount !== undefined
      ? bookCompletedCount
      : (allChapterVerses || []).filter((v) => v.status === 'Done').length;
    const pacing = calculatePacingStats(targetDateStr, total, completed);
    return {
      hasTargetDate: pacing.hasTargetDate,
      daysRemaining: pacing.daysRemaining,
      daysOverdue: pacing.daysOverdue,
      isComplete: pacing.isComplete,
      isPast: pacing.isPast,
      isLagging: pacing.isLagging,
      dailyVelocityRequired: pacing.dailyVelocityRequired,
      targetDateStr: pacing.targetDateStr,
      progressPercent: pacing.progressPercent,
      completed,
      total,
      remainingVerses: Math.max(0, total - completed)
    };
  }, [targetDateStr, currentBook, bookTotalCount, bookCompletedCount, allChapterVerses]);

  // Synchronize drawer discipline when active role changes
  useEffect(() => {
    if (!currentUser?.role) return;
    setDrawerDiscipline(roleToDrawerDiscipline(currentUser.role));
  }, [currentUser?.role]);

  // Auto-open deliberation drawer on target discipline when jumping from a notification
  useEffect(() => {
    if (!focusDisciplineTarget || !verse) return;
    if (focusDisciplineTarget.key === 'final') {
      onMarkVerseDisciplineRead?.(verse, 'final');
      return;
    }
    setDrawerDiscipline(focusDisciplineTarget.key);
    setShowDeliberationDrawer(true);
    onMarkVerseDisciplineRead?.(verse, focusDisciplineTarget.key);
  }, [focusDisciplineTarget?.nonce]);

  // Auto-mark opened deliberation drawer's verse-discipline as read
  useEffect(() => {
    if (!verse) return;
    if (showDeliberationDrawer) {
      onMarkVerseDisciplineRead?.(verse, drawerDiscipline);
    }
  }, [showDeliberationDrawer, drawerDiscipline, verse?.verseId, verse?.verse]);

  // Canonical KJV English verse resolution (instant if oldReading is English, else fetch from kjvService)
  const isOldReadingEnglish = useMemo(() => {
    return Boolean(verse?.oldReading && !/[\u0C80-\u0CFF]/.test(verse.oldReading));
  }, [verse?.oldReading]);

  const [kjvText, setKjvText] = useState<string>(() => (isOldReadingEnglish ? (verse?.oldReading || '') : ''));

  useEffect(() => {
    if (!verse) return;
    if (isOldReadingEnglish) {
      setKjvText(verse.oldReading || '');
      return;
    }
    let isMounted = true;
    getKjvVerse(currentBook, verse.chapter, verse.verseNumber)
      .then((text) => {
        if (isMounted) setKjvText(text);
      })
      .catch((err) => {
        console.warn('Failed to load KJV verse:', err);
      });
    return () => {
      isMounted = false;
    };
  }, [currentBook, verse?.chapter, verse?.verseNumber, isOldReadingEnglish, verse?.oldReading]);

  // Old Kannada text (if available in oldReading)
  const oldKannadaText = useMemo(() => {
    if (verse?.oldReading && /[\u0C80-\u0CFF]/.test(verse.oldReading)) {
      return verse.oldReading;
    }
    return '';
  }, [verse?.oldReading]);

  // Approval Engine & Parsed Drafter Notes
  const approvals = useMemo(() => {
    if (!verse) return {} as any;
    return verse.approvals || computeVerseApprovals(
      verse.reviews || {},
      verse.confirms || {},
      team || [],
      verse.reviewerApprovals,
      verse.stageSnapshots,
      { book: currentBook, chapter: verse.chapter, verseNumber: verse.verseNumber }
    );
  }, [verse?.approvals, verse?.reviews, verse?.confirms, verse?.reviewerApprovals, verse?.stageSnapshots, verse?.chapter, verse?.verseNumber, currentBook, team]);

  const parsedCmt = useMemo(() => {
    if (!verse) return { wordPairs: [], notes: [], totalNotesCount: 0 };
    return parseDrafterComments(verse.drafterCmtHtml || verse.drafterCmt || '') || { wordPairs: [], notes: [], totalNotesCount: 0 };
  }, [verse?.drafterCmt, verse?.drafterCmtHtml]);

  // User Roles & Assignment Checks
  const userRoles = useMemo(() => {
    if (!currentUser) return [];
    if (currentUser.roles && currentUser.roles.length > 0) return currentUser.roles;
    return currentUser.role ? [currentUser.role] : [];
  }, [currentUser]);

  // Overall assignment check for current user
  const isWithinUserScope = useMemo(() => {
    if (!currentUser || !verse) return true;
    return isMemberScopedToVerse(currentUser, {
      book: currentBook,
      chapter: verse.chapter,
      verseNumber: verse.verseNumber
    });
  }, [currentUser, currentBook, verse]);

  const isDisciplineInUserRoles = (discKey: string): boolean => {
    if (!currentUser) return false;
    const allUserRoles = [currentUser.role, ...userRoles].filter(Boolean).map((r) => String(r || '').toLowerCase());
    if (discKey === 'comm') return allUserRoles.some((r) => r.includes('comm'));
    return allUserRoles.some((r) => r.includes(discKey));
  };

  const isAssigned = useMemo(() => {
    if (!currentUser || !isWithinUserScope) return false;
    return isDisciplineInUserRoles(drawerDiscipline);
  }, [drawerDiscipline, currentUser, userRoles, isWithinUserScope]);

  const isUserAssignedToFinalEditor = useMemo(() => {
    if (!currentUser || !isWithinUserScope) return false;
    const allUserRoles = [currentUser.role, ...userRoles].filter(Boolean).map((r) => String(r || '').toLowerCase());
    return allUserRoles.some((r) => r.includes('final'));
  }, [currentUser, userRoles, isWithinUserScope]);

  const nextFinalPendingVerse = useMemo(() => {
    const isPendingFinal = (v: VerseItem) => {
      if (v.isReferenceOnly || v.status === 'Done' || v.confirms?.final) return false;
      if (currentUser && !isMemberScopedToVerse(currentUser, { book: currentBook, chapter: v.chapter, verseNumber: v.verseNumber })) {
        return false;
      }
      return hasDrafterProposal(v) && !isVerseMissingDraft(v);
    };
    for (let i = currentIndex + 1; i < allChapterVerses.length; i++) {
      if (isPendingFinal(allChapterVerses[i])) return { verse: allChapterVerses[i], index: i };
    }
    for (let i = 0; i < currentIndex; i++) {
      if (isPendingFinal(allChapterVerses[i])) return { verse: allChapterVerses[i], index: i };
    }
    return null;
  }, [allChapterVerses, currentIndex, currentUser, currentBook]);

  // Discipline Meta Configuration for Drawer
  const disciplines = [
    {
      key: 'tech',
      label: 'Technical',
      icon: '🏛️',
      confirmed: Boolean(verse?.confirms?.tech || approvals?.tech?.isFullyApproved),
      reviewer: approvals?.tech?.approvedMembers?.length
        ? approvals.tech.approvedMembers.join(', ')
        : (approvals?.tech?.pendingMembers?.length ? `${approvals.tech.pendingMembers.join(', ')} (Pending)` : 'Technical Reviewer')
    },
    {
      key: 'style',
      label: 'Style',
      icon: '✒️',
      confirmed: Boolean(verse?.confirms?.style || approvals?.style?.isFullyApproved),
      reviewer: approvals?.style?.approvedMembers?.length
        ? approvals.style.approvedMembers.join(', ')
        : (approvals?.style?.pendingMembers?.length ? `${approvals.style.pendingMembers.join(', ')} (Pending)` : 'Style Reviewer')
    },
    {
      key: 'ortho',
      label: 'Orthography',
      icon: '📝',
      confirmed: Boolean(verse?.confirms?.ortho || approvals?.ortho?.isFullyApproved),
      reviewer: approvals?.ortho?.approvedMembers?.length
        ? approvals.ortho.approvedMembers.join(', ')
        : (approvals?.ortho?.pendingMembers?.length ? `${approvals.ortho.pendingMembers.join(', ')} (Pending)` : 'Orthographic Reviewer')
    },
    {
      key: 'theo',
      label: 'Theology',
      icon: '📖',
      confirmed: Boolean(verse?.confirms?.theo || approvals?.theo?.isFullyApproved),
      reviewer: approvals?.theo?.approvedMembers?.length
        ? approvals.theo.approvedMembers.join(', ')
        : (approvals?.theo?.pendingMembers?.length ? `${approvals.theo.pendingMembers.join(', ')} (Pending)` : 'Theological Reviewer')
    },
    {
      key: 'comm',
      label: 'Committee',
      icon: '👥',
      confirmed: Boolean(verse?.confirms?.comm || approvals?.comm?.isFullyApproved),
      reviewer: approvals?.comm?.approvedMembers?.length
        ? approvals.comm.approvedMembers.join(', ')
        : (approvals?.comm?.pendingMembers?.length ? `${approvals.comm.pendingMembers.join(', ')} (Pending)` : 'Committee')
    }
  ];

  // Assigned review/committee disciplines for this user and how many are still pending on this verse
  const myAssignedDisciplines = useMemo(() => {
    if (!currentUser || !isWithinUserScope) return [];
    return disciplines.filter((d) => isDisciplineInUserRoles(d.key));
  }, [currentUser, userRoles, isWithinUserScope, verse?.confirms, approvals]);

  const myPendingDisciplines = useMemo(
    () => myAssignedDisciplines.filter((d) => !d.confirmed),
    [myAssignedDisciplines]
  );

  // Total comments count across all disciplines
  const totalCommentsCount = useMemo(() => {
    return (verse?.comments || []).length;
  }, [verse?.comments]);

  // Comments filtered for the active drawer discipline (structured c.discipline first)
  const drawerComments = useMemo(() => {
    return (verse?.comments || []).filter((c) => matchesCommentDiscipline(c, drawerDiscipline));
  }, [verse?.comments, drawerDiscipline]);

  // Handle Copy Base Reference
  const handleCopyBaseRef = async () => {
    try {
      const textToCopy = baseRefTab === 'kjv' ? (kjvText || '') : (oldKannadaText || '');
      await navigator.clipboard.writeText(textToCopy);
      setCopiedBaseRef(true);
      setTimeout(() => setCopiedBaseRef(false), 2000);
      showToast('success', `${baseRefTab === 'kjv' ? 'KJV English' : 'Old Kannada'} text copied`);
    } catch {
      showToast('error', 'Could not copy to clipboard');
    }
  };

  // Handle Copy Proposed Reading
  const handleCopyKannada = async () => {
    try {
      await navigator.clipboard.writeText(verse.proposed);
      setCopiedKannada(true);
      setTimeout(() => setCopiedKannada(false), 2000);
      showToast('success', 'Kannada Scripture copied to clipboard');
    } catch {
      showToast('error', 'Could not copy to clipboard');
    }
  };

  const isDraftMissing = isVerseMissingDraft(verse);
  const isFinalized = Boolean(verse?.confirms?.final || verse?.finalLocked || verse?.status === 'Done');
  const canEditWorkspace = Boolean(verse && !verse.isReferenceOnly && !isDraftMissing && !isFinalized && isFocusEditable);

  const handleFinalSignOff = () => {
    if (isSubmittingFinal || isFinalized || !isUserAssignedToFinalEditor || !isFocusEditable || !canEditWorkspace || !onSubmitFinal) return;
    if (!finalReadingText.trim()) {
      showToast('warning', 'Please enter or adopt the final canonical Kannada text before sign-off.');
      return;
    }
    setImpactConfig({
      actionType: 'final',
      stageTitle: 'Final Publication & Canonical Lock',
      roleName: 'Final Editor',
      nextVerseRef: nextFinalPendingVerse ? nextFinalPendingVerse.verse.verse : null,
      onConfirm: async () => {
        setIsSubmittingFinal(true);
        try {
          await onSubmitFinal(getVerseKey(verse), finalReadingText.trim());
          showToast('success', `Final Editor sign-off completed for ${verse.verse}!`);
          if (nextFinalPendingVerse) {
            onSelectVerseIndex(nextFinalPendingVerse.index);
          }
        } catch (err) {
          showToast('error', `Failed to submit final sign-off: ${String(err)}`);
        } finally {
          setIsSubmittingFinal(false);
        }
      }
    });
    setShowImpactModal(true);
  };

  // Submit comment for active discipline inside drawer
  const handleSendComment = async () => {
    if (!drawerCommentText.trim() || isSubmitting || !isAssigned || !canEditWorkspace) return;
    setIsSubmitting(true);
    try {
      const roleMapping: Record<string, ReviewerRole> = {
        tech: 'Technical Reviewer',
        style: 'Style & Language Reviewer',
        ortho: 'Orthographic Reviewer',
        theo: 'Theological Reviewer',
        comm: 'Committee'
      };
      await onAddComment(getVerseKey(verse), roleMapping[drawerDiscipline] || 'Technical Reviewer', drawerCommentText.trim());
      setDrawerCommentText('');
      showToast('success', 'Comment posted to deliberation stream');
    } catch (err) {
      showToast('error', 'Failed to post comment: ' + String(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  // Find next pending verse for a specific discipline or committee
  const getNextPendingVerseForStage = (stageKey: 'tech' | 'style' | 'ortho' | 'theo' | 'comm') => {
    const isPendingStage = (v: VerseItem) => {
      if (v.isReferenceOnly || v.status === 'Done' || v.confirms?.final) return false;
      if (currentUser && !isMemberScopedToVerse(currentUser, { book: currentBook, chapter: v.chapter, verseNumber: v.verseNumber })) {
        return false;
      }
      if (!hasDrafterProposal(v) || isVerseMissingDraft(v)) return false;
      return !v.confirms?.[stageKey];
    };
    for (let i = currentIndex + 1; i < allChapterVerses.length; i++) {
      if (isPendingStage(allChapterVerses[i])) return { verse: allChapterVerses[i], index: i };
    }
    for (let i = 0; i < currentIndex; i++) {
      if (isPendingStage(allChapterVerses[i])) return { verse: allChapterVerses[i], index: i };
    }
    return null;
  };

  // Confirm review for active discipline - Opens Y/N Impact Confirmation Modal
  const handleConfirmDiscipline = () => {
    if (isSubmitting || !isAssigned || !canEditWorkspace) return;
    const roleMapping: Record<string, ReviewerRole> = {
      tech: 'Technical Reviewer',
      style: 'Style & Language Reviewer',
      ortho: 'Orthographic Reviewer',
      theo: 'Theological Reviewer',
      comm: 'Committee'
    };
    const roleLabelMapping: Record<string, string> = {
      tech: 'Technical',
      style: 'Style & Language',
      ortho: 'Orthographic',
      theo: 'Theological',
      comm: 'Committee Consensus'
    };
    const isComm = drawerDiscipline === 'comm';
    const nextPending = getNextPendingVerseForStage(drawerDiscipline);
    const pendingComment = drawerCommentText.trim();

    setImpactConfig({
      actionType: isComm ? 'committee' : 'reviewer',
      stageTitle: isComm ? 'Committee Consensus Verdict' : `${roleLabelMapping[drawerDiscipline] || 'Discipline'} Stage`,
      roleName: roleMapping[drawerDiscipline] || 'Technical Reviewer',
      commentText: pendingComment || undefined,
      nextVerseRef: nextPending ? nextPending.verse.verse : null,
      onConfirm: async () => {
        setIsSubmitting(true);
        try {
          if (isComm && onApproveConsensus) {
            await onApproveConsensus(getVerseKey(verse), pendingComment);
          } else {
            await onApproveVerse(
              getVerseKey(verse),
              roleMapping[drawerDiscipline] || 'Technical Reviewer',
              pendingComment || undefined
            );
          }
          setDrawerCommentText('');
          showToast('success', `Confirmed ${drawerDiscipline.toUpperCase()} for ${verse.verse}!`);
          if (nextPending) {
            setShowDeliberationDrawer(false);
            onSelectVerseIndex(nextPending.index);
          }
        } catch (err) {
          showToast('error', 'Failed to confirm review: ' + String(err));
        } finally {
          setIsSubmitting(false);
        }
      }
    });
    setShowImpactModal(true);
  };

  if (!verse) {
    return (
      <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--theme-text-muted)' }}>
        No verse selected.
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem', paddingBottom: '8.5rem' }}>

      {/* ── 1. Verse Navigation Card, Target Date & Jump to Verse ── */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '0.4rem',
          padding: '0.45rem 0.65rem',
          backgroundColor: 'var(--theme-card-bg, #0f172a)',
          border: '1px solid var(--theme-border, #1e293b)',
          borderRadius: '0.5rem',
          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.1)',
          position: 'relative'
        }}
      >
        {/* Row 1: Verse Navigation (Left) & Canonical Status Badge (Right) */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.15rem' }}>
            <button
              type="button"
              onClick={onPrevVerse}
              disabled={currentIndex === 0}
              style={{
                padding: '0.2rem 0.35rem',
                backgroundColor: 'var(--theme-box-bg, #142037)',
                border: '1px solid var(--theme-border, #1e293b)',
                borderRadius: '0.375rem',
                color: 'var(--theme-text)',
                cursor: currentIndex === 0 ? 'default' : 'pointer',
                opacity: currentIndex === 0 ? 0.35 : 1,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
              title="Previous verse"
            >
              <ChevronLeft size={14} />
            </button>
            <span
              style={{
                fontSize: '0.9375rem',
                fontWeight: 800,
                color: 'var(--theme-text)',
                padding: '0 0.25rem',
                letterSpacing: '0.02em'
              }}
              title={verse.verse}
            >
              {formatVerseRefOnly(verse.verse)}
            </span>
            <button
              type="button"
              onClick={onNextVerse}
              disabled={currentIndex >= totalInChapter - 1}
              style={{
                padding: '0.2rem 0.35rem',
                backgroundColor: 'var(--theme-box-bg, #142037)',
                border: '1px solid var(--theme-border, #1e293b)',
                borderRadius: '0.375rem',
                color: 'var(--theme-text)',
                cursor: currentIndex >= totalInChapter - 1 ? 'default' : 'pointer',
                opacity: currentIndex >= totalInChapter - 1 ? 0.35 : 1,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
              title="Next verse"
            >
              <ChevronRight size={14} />
            </button>
          </div>

          {/* Canonical Status Badge Matching Desktop (Exact Text & Color) */}
          <span className={`status-badge ${statusBadgeColor}`} style={{ fontSize: '0.6875rem' }}>
            <i></i> {verse.status}
          </span>
        </div>

        {/* Row 2: Target Date Capsule (Left) + [ ⊞ Verse ⌵ ] Button (Right) */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.5rem',
            paddingTop: '0.35rem',
            borderTop: '1px solid rgba(148, 163, 184, 0.14)'
          }}
        >
          <div ref={targetPopoverRef} style={{ position: 'relative' }}>
            <button
              type="button"
              onClick={() => setShowTargetPopover((v) => !v)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.25rem',
                padding: '0.22rem 0.45rem',
                borderRadius: '0.375rem',
                backgroundColor: 'var(--theme-box-bg, #142037)',
                border: '1px solid var(--theme-border, #1e293b)',
                color: 'var(--theme-text-muted)',
                fontSize: '0.6875rem',
                fontWeight: 600,
                cursor: 'pointer'
              }}
              title="Target completion date and pacing"
            >
              <Calendar size={12} />
              <span style={{ whiteSpace: 'nowrap' }}>
                {!countdownStats.hasTargetDate
                  ? 'No Target'
                  : countdownStats.isComplete
                  ? '100% Done'
                  : countdownStats.isPast
                  ? `${countdownStats.daysOverdue}d overdue`
                  : `${countdownStats.daysRemaining}d left`}
              </span>
              <ChevronDown size={10} style={{ opacity: 0.6 }} />
            </button>

            {showTargetPopover && (
              <div
                style={{
                  position: 'absolute',
                  top: 'calc(100% + 4px)',
                  left: 0,
                  background: 'var(--theme-card-bg, #0f172a)',
                  border: '1px solid var(--theme-border, #1e293b)',
                  borderRadius: '0.625rem',
                  boxShadow: '0 12px 28px -5px rgba(0, 0, 0, 0.45)',
                  padding: '0.85rem',
                  zIndex: 60,
                  width: '18rem',
                  maxWidth: 'calc(100vw - 2rem)'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem' }}>
                  <span style={{ fontSize: '0.6875rem', fontWeight: 800, color: 'var(--theme-text-muted)', letterSpacing: '0.05em' }}>
                    📅 TARGET COMPLETION PACE
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowTargetPopover(false)}
                    style={{ background: 'none', border: 'none', color: 'var(--theme-text-muted)', cursor: 'pointer', padding: '0.15rem' }}
                  >
                    <X size={14} />
                  </button>
                </div>

                {!countdownStats.hasTargetDate ? (
                  <div>
                    <div style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--theme-text)', marginBottom: '0.25rem' }}>
                      No Target Date Set for {currentBook}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--theme-text-muted)', lineHeight: 1.4, marginBottom: '0.6rem' }}>
                      A target completion date has not been configured. Coordinators can set a target date in Settings to activate the real-time countdown.
                    </div>
                  </div>
                ) : (
                  <div style={{ marginBottom: '0.6rem' }}>
                    <div style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--theme-text)', marginBottom: '0.25rem' }}>
                      {currentBook} Target: {countdownStats.targetDateStr}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: countdownStats.isPast ? '#ef4444' : '#10b981', fontWeight: 600 }}>
                      {countdownStats.isComplete
                        ? 'Target Achieved! 100% Complete'
                        : countdownStats.isPast
                        ? `Overdue by ${countdownStats.daysOverdue} days`
                        : `${countdownStats.daysRemaining} days remaining (${countdownStats.dailyVelocityRequired} verses/day required)`}
                    </div>
                  </div>
                )}

                <div style={{ borderTop: '1px solid var(--theme-border, #1e293b)', paddingTop: '0.5rem', display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem' }}>
                  <span style={{ color: 'var(--theme-text-muted)' }}>Progress:</span>
                  <span style={{ fontWeight: 700, color: 'var(--theme-text)' }}>
                    {countdownStats.completed} / {countdownStats.total} ({countdownStats.progressPercent}%)
                  </span>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            className="btn-verse-jump"
            onClick={() => setShowJumpGrid(true)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.3rem',
              padding: '0.22rem 0.5rem',
              borderRadius: '0.375rem',
              backgroundColor: 'var(--theme-box-bg, #142037)',
              border: '1px solid var(--theme-border, #1e293b)',
              color: 'var(--theme-text)',
              fontSize: '0.6875rem',
              fontWeight: 700,
              cursor: 'pointer'
            }}
            title="Select verse in chapter"
          >
            <LayoutGrid size={13} style={{ color: 'var(--theme-accent, #60a5fa)' }} />
            <span>Verse</span>
            <ChevronDown size={11} style={{ opacity: 0.7 }} />
          </button>
        </div>
      </div>

      {/* ── Pop-up Modal for Verse Navigation (Centered Dialog with Backdrop) ── */}
      {showJumpGrid && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            backgroundColor: 'rgba(0, 0, 0, 0.65)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
            animation: 'fadeIn 0.15s ease'
          }}
          onClick={() => setShowJumpGrid(false)}
        >
          <div
            ref={jumpGridRef}
            style={{
              width: '100%',
              maxWidth: '340px',
              maxHeight: '78vh',
              backgroundColor: 'var(--theme-card-bg, #0f172a)',
              border: '1px solid var(--theme-border, #1e293b)',
              borderRadius: '1rem',
              boxShadow: '0 20px 40px -10px rgba(0, 0, 0, 0.5)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              animation: 'fadeInScale 0.18s cubic-bezier(0.16, 1, 0.3, 1)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0.75rem 1rem',
                borderBottom: '1px solid var(--theme-border, #1e293b)',
                backgroundColor: 'var(--theme-box-bg, #142037)'
              }}
            >
              <div>
                <span
                  style={{
                    fontSize: '0.8125rem',
                    fontWeight: 800,
                    color: 'var(--theme-text)',
                    letterSpacing: '0.03em',
                    textTransform: 'uppercase'
                  }}
                >
                  Chapter {verse.chapter} Verses
                </span>
                <span
                  style={{
                    display: 'block',
                    fontSize: '0.6875rem',
                    color: 'var(--theme-text-muted)',
                    marginTop: '2px'
                  }}
                >
                  {allChapterVerses.length} total verses · Tap to navigate
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowJumpGrid(false)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--theme-text-muted)',
                  cursor: 'pointer',
                  padding: '0.35rem',
                  borderRadius: '0.375rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
                aria-label="Close verse picker"
              >
                <X size={18} />
              </button>
            </div>

            {/* Verse Grid */}
            <div
              style={{
                padding: '0.85rem',
                overflowY: 'auto',
                scrollbarWidth: 'thin'
              }}
            >
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(6, 1fr)',
                  gap: '0.45rem'
                }}
              >
                {allChapterVerses.map((v, idx) => {
                  const isCurrent = idx === currentIndex;
                  const isDone = v.status === 'Done';
                  const isMissingSlot = isVerseMissingDraft(v);
                  const hasUnread = (unreadByVerse[`${v.chapter}:${v.verseNumber}`] || 0) > 0;
                  const isUnderReview =
                    v.status === 'Under Review' ||
                    v.status === 'Awaiting Review' ||
                    v.status === 'Awaiting Committee';
                  return (
                    <button
                      key={getVerseKey(v)}
                      type="button"
                      onClick={() => {
                        onSelectVerseIndex(idx);
                        setShowJumpGrid(false);
                      }}
                      style={{
                        position: 'relative',
                        aspectRatio: '1',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderRadius: '0.45rem',
                        fontSize: '0.8125rem',
                        fontWeight: isCurrent ? 800 : 600,
                        border: isCurrent
                          ? '2px solid #2563eb'
                          : isMissingSlot
                          ? '1px dashed rgba(245, 158, 11, 0.65)'
                          : '1px solid var(--theme-border, #1e293b)',
                        backgroundColor: isCurrent
                          ? '#2563eb'
                          : isDone
                          ? 'rgba(16, 185, 129, 0.15)'
                          : isMissingSlot
                          ? 'rgba(245, 158, 11, 0.12)'
                          : isUnderReview
                          ? 'rgba(2, 132, 199, 0.15)'
                          : 'var(--theme-box-bg, #142037)',
                        color: isCurrent
                          ? '#ffffff'
                          : isDone
                          ? '#10b981'
                          : isMissingSlot
                          ? '#f59e0b'
                          : isUnderReview
                          ? '#38bdf8'
                          : 'var(--theme-text)',
                        cursor: 'pointer',
                        transition: 'all 0.12s ease'
                      }}
                      title={
                        hasUnread
                          ? `${v.verse} — Unread updates`
                          : isMissingSlot
                          ? `${v.verse} — Not yet uploaded by Drafter`
                          : `${v.verse} (${v.status})`
                      }
                    >
                      {v.verseNumber}
                      {hasUnread && (
                        <span
                          style={{
                            position: 'absolute',
                            top: '3px',
                            right: '3px',
                            width: '6px',
                            height: '6px',
                            borderRadius: '50%',
                            backgroundColor: '#ef4444'
                          }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Pending Drafter Upload Notice (canonical slot without draft) ── */}
      {!verse.isReferenceOnly && isDraftMissing && (
        <div
          style={{
            background: 'rgba(245, 158, 11, 0.1)',
            border: '1px solid rgba(245, 158, 11, 0.35)',
            borderRadius: '0.625rem',
            padding: '0.65rem 0.875rem',
            fontSize: '0.75rem',
            lineHeight: 1.45,
            color: 'var(--theme-text)'
          }}
        >
          <strong style={{ color: '#f59e0b' }}>Pending Drafter Upload ({verse.verse}):</strong>{' '}
          Not yet uploaded by drafter. Canonical KJV text stays aligned to this verse slot while review actions remain locked.
        </div>
      )}

      {/* ── 2. Base Reference Card with 1-Tap [KJV English] / [Old Kannada] Switcher ── */}
      <div
        style={{
          background: 'var(--theme-card-bg, #0f172a)',
          borderRadius: '0.625rem',
          border: '1px solid var(--theme-border, #1e293b)',
          padding: '0.75rem 0.875rem',
          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.08)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.45rem', flexWrap: 'wrap', gap: '0.35rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <span style={{ fontSize: '0.6875rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#60a5fa' }}>
              📜 Base Reference
            </span>

            {/* Segmented Switcher Tabs */}
            <div style={{ display: 'inline-flex', background: 'var(--theme-box-bg, #142037)', borderRadius: '0.375rem', padding: '2px', border: '1px solid var(--theme-border, #1e293b)' }}>
              <button
                type="button"
                onClick={() => setBaseRefTab('kjv')}
                style={{
                  padding: '0.15rem 0.45rem',
                  borderRadius: '0.25rem',
                  border: 'none',
                  fontSize: '0.6875rem',
                  fontWeight: baseRefTab === 'kjv' ? 700 : 500,
                  background: baseRefTab === 'kjv' ? 'var(--theme-card-bg, #0f172a)' : 'transparent',
                  color: baseRefTab === 'kjv' ? 'var(--theme-text, #f8fafc)' : 'var(--theme-text-muted, #94a3b8)',
                  cursor: 'pointer',
                  boxShadow: baseRefTab === 'kjv' ? '0 1px 2px rgba(0,0,0,0.2)' : 'none'
                }}
              >
                KJV English
              </button>
              {oldKannadaText && (
                <button
                  type="button"
                  onClick={() => setBaseRefTab('oldKannada')}
                  style={{
                    padding: '0.15rem 0.45rem',
                    borderRadius: '0.25rem',
                    border: 'none',
                    fontSize: '0.6875rem',
                    fontWeight: baseRefTab === 'oldKannada' ? 700 : 500,
                    background: baseRefTab === 'oldKannada' ? 'var(--theme-card-bg, #0f172a)' : 'transparent',
                    color: baseRefTab === 'oldKannada' ? 'var(--theme-text, #f8fafc)' : 'var(--theme-text-muted, #94a3b8)',
                    cursor: 'pointer',
                    boxShadow: baseRefTab === 'oldKannada' ? '0 1px 2px rgba(0,0,0,0.2)' : 'none'
                  }}
                >
                  Old Kannada
                </button>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={handleCopyBaseRef}
            aria-label="Copy base reference text"
            title={copiedBaseRef ? 'Copied!' : 'Copy reference text'}
            style={{
              background: 'none',
              border: 'none',
              color: copiedBaseRef ? '#10b981' : 'var(--theme-text-muted, #94a3b8)',
              cursor: 'pointer',
              padding: '0.25rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: '0.375rem',
              transition: 'all 0.15s ease'
            }}
          >
            {copiedBaseRef ? <Check size={13} /> : <Copy size={13} />}
          </button>
        </div>

        {baseRefTab === 'kjv' ? (
          <p style={{ margin: 0, fontSize: '0.875rem', lineHeight: 1.5, color: 'var(--theme-text)', fontStyle: 'italic' }}>
            {kjvText || 'Loading KJV English verse…'}
          </p>
        ) : (
          <p className="kannada-reading" lang="kn" style={{ margin: 0, fontSize: '0.875rem', lineHeight: 1.6, color: 'var(--theme-text)' }}>
            {oldKannadaText}
          </p>
        )}
      </div>

      {/* ── 3. Drafter Proposed Reading (Kannada) with Integrated A⁻ / A⁺ Zoomers ── */}
      <div
        style={{
          background: 'var(--theme-card-bg, #0f172a)',
          borderRadius: '0.625rem',
          border: '1px solid var(--theme-border, #1e293b)',
          padding: '0.75rem 0.875rem',
          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.08)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.45rem', gap: '0.4rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.6875rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#10b981' }}>
              📖 Drafter Proposed Reading (Kannada)
            </span>
            {verse.drafterName && (
              <span
                style={{
                  fontSize: '0.625rem',
                  fontWeight: 600,
                  padding: '0.08rem 0.4rem',
                  borderRadius: '9999px',
                  backgroundColor: 'rgba(16, 185, 129, 0.12)',
                  color: '#10b981',
                  border: '1px solid rgba(16, 185, 129, 0.28)'
                }}
              >
                by {verse.drafterName}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            {/* Font Zoomers: clean desktop-style A⁻ / A⁺ without numeric label */}
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '2px',
                background: 'var(--theme-box-bg, #142037)',
                padding: '2px',
                borderRadius: '0.375rem',
                border: '1px solid var(--theme-border, #1e293b)'
              }}
            >
              <button
                type="button"
                onClick={() => setFontSize((s) => Math.max(14, s - 2))}
                style={{
                  padding: '0.125rem 0.35rem',
                  borderRadius: '0.25rem',
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--theme-text)',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  lineHeight: 1
                }}
                aria-label="Decrease Kannada text size"
                title="Smaller Kannada text"
              >
                A<sup>−</sup>
              </button>
              <button
                type="button"
                onClick={() => setFontSize((s) => Math.min(28, s + 2))}
                style={{
                  padding: '0.125rem 0.35rem',
                  borderRadius: '0.25rem',
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--theme-text)',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  lineHeight: 1
                }}
                aria-label="Increase Kannada text size"
                title="Larger Kannada text"
              >
                A<sup>+</sup>
              </button>
            </div>

            {/* Icon-only copy button matching desktop */}
            <button
              type="button"
              onClick={handleCopyKannada}
              aria-label="Copy proposed Kannada text"
              title={copiedKannada ? 'Copied!' : 'Copy proposed reading'}
              style={{
                background: 'none',
                border: 'none',
                color: copiedKannada ? '#10b981' : 'var(--theme-text-muted, #94a3b8)',
                cursor: 'pointer',
                padding: '0.25rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: '0.375rem',
                transition: 'all 0.15s ease'
              }}
            >
              {copiedKannada ? <Check size={13} /> : <Copy size={13} />}
            </button>
          </div>
        </div>

        {/* Render with trimReadingHtml to preserve Drafter font colors & highlights */}
        {verse.proposedHtml ? (
          <div
            className="kannada-reading proposed-kannada"
            lang="kn"
            style={{
              fontFamily: 'Noto Sans Kannada, var(--font-kannada, sans-serif)',
              fontSize: `${fontSize}px`,
              lineHeight: 1.65,
              color: 'var(--theme-text)',
              wordBreak: 'break-word'
            }}
            dangerouslySetInnerHTML={{ __html: trimReadingHtml(verse.proposedHtml) }}
          />
        ) : (
          <p
            className="kannada-reading proposed-kannada"
            lang="kn"
            style={{
              fontFamily: 'Noto Sans Kannada, var(--font-kannada, sans-serif)',
              fontSize: `${fontSize}px`,
              lineHeight: 1.65,
              color: 'var(--theme-text)',
              margin: 0,
              wordBreak: 'break-word'
            }}
          >
            {verse.proposed || (
              <em style={{ color: 'var(--theme-text-muted)' }}>
                {isDraftMissing
                  ? `Not yet uploaded by drafter for ${verse.verse}.`
                  : 'No proposed reading drafted yet.'}
              </em>
            )}
          </p>
        )}
      </div>

      {/* ── 4. Drafter Comments & Back-Translation Table (Expanded by Default) ── */}
      <div
        style={{
          background: 'var(--theme-card-bg, #0f172a)',
          borderRadius: '0.625rem',
          border: '1px solid var(--theme-border, #1e293b)',
          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.08)',
          overflow: 'hidden'
        }}
      >
        <button
          type="button"
          onClick={() => setShowNotes(!showNotes)}
          style={{
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0.65rem 0.875rem',
            background: 'var(--theme-box-bg, #142037)',
            border: 'none',
            borderBottom: showNotes ? '1px solid var(--theme-border, #1e293b)' : 'none',
            cursor: 'pointer',
            textAlign: 'left',
            gap: '0.5rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flex: 1, minWidth: 0 }}>
            <div
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '0.375rem',
                backgroundColor: 'rgba(245, 158, 11, 0.15)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}
            >
              <FileText size={15} color="#f59e0b" />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
              <span
                style={{
                  fontSize: '0.8125rem',
                  fontWeight: 800,
                  color: 'var(--theme-text)',
                  lineHeight: 1.2
                }}
              >
                Drafter comments &amp; back-translation
              </span>
              <span
                style={{
                  fontSize: '0.6875rem',
                  color: 'var(--theme-text-muted)',
                  marginTop: '1px'
                }}
              >
                {(parsedCmt?.wordPairs || []).length > 0 || (parsedCmt?.notes || []).length > 0
                  ? `${(parsedCmt?.wordPairs || []).length} pairs · ${(parsedCmt?.notes || []).length} notes`
                  : 'Investigation notes & lexical choices'}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
            {showNotes ? (
              <ChevronUp size={18} color="var(--theme-text-muted)" />
            ) : (
              <ChevronDown size={18} color="var(--theme-text-muted)" />
            )}
          </div>
        </button>

        {showNotes && (
          <div style={{ padding: '0.75rem 0.875rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {/* Word-Pairs Horizontal Snap Track or Wrap Grid with Preserved Drafter Colors */}
            {(parsedCmt?.wordPairs || []).length > 0 ? (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', marginBottom: '0.4rem' }}>
                  <small style={{ fontSize: '0.6875rem', color: 'var(--theme-text-muted)' }}>
                    {wrapWordPairs
                      ? 'Aligned Kannada–English pairs (tap any card):'
                      : 'Swipe pairs or tap to inspect in full:'}
                  </small>
                  <button
                    type="button"
                    onClick={() => setWrapWordPairs((v) => !v)}
                    style={{
                      padding: '0.15rem 0.45rem',
                      borderRadius: '0.375rem',
                      border: '1px solid var(--theme-border, #334155)',
                      backgroundColor: wrapWordPairs ? 'rgba(56, 189, 248, 0.14)' : 'var(--theme-box-bg, #142037)',
                      color: wrapWordPairs ? '#38bdf8' : 'var(--theme-text-muted)',
                      fontSize: '0.625rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                      flexShrink: 0
                    }}
                  >
                    {wrapWordPairs ? 'Swipe View' : `View All (${parsedCmt.wordPairs.length})`}
                  </button>
                </div>
                <div
                  style={
                    wrapWordPairs
                      ? {
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: '0.45rem'
                        }
                      : {
                          display: 'flex',
                          overflowX: 'auto',
                          scrollSnapType: 'x mandatory',
                          gap: '0.5rem',
                          paddingBottom: '0.35rem',
                          WebkitOverflowScrolling: 'touch'
                        }
                  }
                >
                  {(parsedCmt?.wordPairs || []).map((pair, idx) => (
                    <div
                      key={idx}
                      onClick={() =>
                        setInspectingWordPair({
                          kannada: pair.kannada,
                          english: pair.english,
                          kannadaHtml: pair.kannadaHtml,
                          englishHtml: pair.englishHtml
                        })
                      }
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          setInspectingWordPair({
                            kannada: pair.kannada,
                            english: pair.english,
                            kannadaHtml: pair.kannadaHtml,
                            englishHtml: pair.englishHtml
                          });
                        }
                      }}
                      style={{
                        flex: wrapWordPairs ? '1 1 135px' : '0 0 auto',
                        minWidth: '135px',
                        maxWidth: wrapWordPairs ? '100%' : '235px',
                        scrollSnapAlign: 'start',
                        padding: '0.5rem 0.65rem',
                        backgroundColor: 'var(--theme-box-bg, #142037)',
                        border: '1px solid var(--theme-border, #1e293b)',
                        borderRadius: '0.5rem',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.2rem'
                      }}
                    >
                      {/* Preserve Drafter HTML Colors without cutting off words */}
                      {pair.kannadaHtml ? (
                        <div
                          lang="kn"
                          className="word-pair-kannada"
                          style={{
                            fontFamily: 'Noto Sans Kannada, var(--font-kannada, sans-serif)',
                            fontSize: '0.9375rem',
                            fontWeight: 700,
                            lineHeight: 1.45,
                            whiteSpace: 'normal',
                            wordBreak: 'break-word'
                          }}
                          dangerouslySetInnerHTML={{ __html: pair.kannadaHtml }}
                        />
                      ) : (
                        <div
                          lang="kn"
                          style={{
                            fontFamily: 'Noto Sans Kannada, var(--font-kannada, sans-serif)',
                            fontSize: '0.9375rem',
                            fontWeight: 700,
                            color: 'var(--theme-text)',
                            lineHeight: 1.45,
                            whiteSpace: 'normal',
                            wordBreak: 'break-word'
                          }}
                        >
                          {pair.kannada}
                        </div>
                      )}
                      {pair.englishHtml ? (
                        <div
                          style={{
                            fontSize: '0.75rem',
                            color: 'var(--theme-text-muted)',
                            fontStyle: 'italic',
                            lineHeight: 1.35,
                            whiteSpace: 'normal',
                            wordBreak: 'break-word'
                          }}
                          dangerouslySetInnerHTML={{ __html: pair.englishHtml }}
                        />
                      ) : (
                        <div
                          style={{
                            fontSize: '0.75rem',
                            color: 'var(--theme-text-muted)',
                            fontStyle: 'italic',
                            lineHeight: 1.35,
                            whiteSpace: 'normal',
                            wordBreak: 'break-word'
                          }}
                        >
                          {pair.english}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {/* Categorized Investigation Notes with Desktop-parity type accents & readable Kannada line-height */}
            {(parsedCmt?.notes || []).length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                {(parsedCmt?.notes || []).map((note, idx) => {
                  const accentColor =
                    note.type === 'variant' ? '#f59e0b' : note.type === 'grammar' ? '#3b82f6' : '#6366f1';
                  const pillBg =
                    note.type === 'variant'
                      ? 'rgba(245, 158, 11, 0.16)'
                      : note.type === 'grammar'
                      ? 'rgba(59, 130, 246, 0.16)'
                      : 'rgba(99, 102, 241, 0.16)';
                  return (
                    <div
                      key={idx}
                      style={{
                        padding: '0.55rem 0.75rem',
                        background: 'var(--theme-box-bg, #142037)',
                        borderRadius: '0.45rem',
                        fontSize: '0.8125rem',
                        color: 'var(--theme-text)',
                        lineHeight: 1.6,
                        border: '1px solid var(--theme-border, #1e293b)',
                        borderLeft: `3px solid ${accentColor}`,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.3rem'
                      }}
                    >
                      <span
                        style={{
                          alignSelf: 'flex-start',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.25rem',
                          padding: '0.1rem 0.45rem',
                          borderRadius: '0.25rem',
                          backgroundColor: pillBg,
                          color: accentColor,
                          fontSize: '0.6875rem',
                          fontWeight: 700,
                          textTransform: 'uppercase'
                        }}
                      >
                        <Sparkles size={11} />
                        <span>{note.title}</span>
                      </span>
                      {note.html ? (
                        <div style={{ wordBreak: 'break-word' }} dangerouslySetInnerHTML={{ __html: note.html }} />
                      ) : (
                        <div style={{ wordBreak: 'break-word' }}>{note.text}</div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : null}

            {/* Raw Drafter comments fallback if neither word-pairs nor notes extracted */}
            {(!parsedCmt?.wordPairs || parsedCmt.wordPairs.length === 0) && (!parsedCmt?.notes || parsedCmt.notes.length === 0) && (
              <div style={{ fontSize: '0.8125rem', color: 'var(--theme-text-muted)', fontStyle: 'italic', lineHeight: 1.5 }}>
                {verse.drafterCmtHtml ? (
                  <div dangerouslySetInnerHTML={{ __html: trimReadingHtml(verse.drafterCmtHtml) }} />
                ) : (
                  verse.drafterCmt || 'No investigation notes recorded for this verse.'
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── 4B. Dedicated Mobile Final Editor Sign-Off Card (MVD-04) ── */}
      {(isUserAssignedToFinalEditor || verse.status === 'Needs Final' || isFinalized || Boolean(verse.finalReading)) && (
        <div
          style={{
            background: 'var(--theme-card-bg, #0f172a)',
            borderRadius: '0.625rem',
            border: isFinalized ? '1px solid #10b981' : '1px solid #be123c',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.08)',
            padding: '0.875rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.65rem'
          }}
        >
          {/* Card Header */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <div
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '0.375rem',
                  backgroundColor: isFinalized ? 'rgba(16, 185, 129, 0.15)' : 'rgba(190, 18, 60, 0.15)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}
              >
                <CheckCheck size={16} color={isFinalized ? '#10b981' : '#be123c'} />
              </div>
              <div>
                <div style={{ fontSize: '0.8125rem', fontWeight: 800, color: 'var(--theme-text)' }}>
                  Final Editor Sign-Off
                </div>
                <div style={{ fontSize: '0.6875rem', color: 'var(--theme-text-muted)' }}>
                  Official canonical reading · {verse.verse}
                </div>
              </div>
            </div>

            <span
              style={{
                fontSize: '0.6875rem',
                fontWeight: 700,
                padding: '0.15rem 0.5rem',
                borderRadius: '9999px',
                backgroundColor: isFinalized ? 'rgba(16, 185, 129, 0.15)' : 'rgba(190, 18, 60, 0.15)',
                color: isFinalized ? '#10b981' : '#f43f5e'
              }}
            >
              {isFinalized ? '✓ Final Signed Off' : '⏳ Awaiting Sign-Off'}
            </span>
          </div>

          {isUserAssignedToFinalEditor && canEditWorkspace && isFocusEditable && !isFinalized ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
              {/* Collapsible Pre-Flight Guidelines */}
              <div
                style={{
                  backgroundColor: 'var(--theme-box-bg, #142037)',
                  border: '1px solid var(--theme-border, #1e293b)',
                  borderRadius: '0.5rem',
                  overflow: 'hidden'
                }}
              >
                <button
                  type="button"
                  onClick={() => setShowPreFlightChecklist((v) => !v)}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0.45rem 0.65rem',
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--theme-text)',
                    cursor: 'pointer',
                    fontSize: '0.75rem',
                    fontWeight: 700
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                    <ShieldCheck size={14} color="#10b981" />
                    <span>Editorial Pre-Flight Guidelines</span>
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', fontSize: '0.6875rem', color: 'var(--theme-text-muted)' }}>
                    <span>{Object.values(checklist).filter(Boolean).length}/4</span>
                    {showPreFlightChecklist ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </span>
                </button>
                {showPreFlightChecklist && (
                  <div style={{ padding: '0 0.65rem 0.55rem', display: 'flex', flexDirection: 'column', gap: '0.35rem', borderTop: '1px solid var(--theme-border, #1e293b)', paddingTop: '0.45rem' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.75rem', color: 'var(--theme-text)' }}>
                      <input type="checkbox" checked={checklist.fidelity} onChange={(e) => setChecklist({ ...checklist, fidelity: e.target.checked })} />
                      <span>KJV 1611 Fidelity Verified</span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.75rem', color: 'var(--theme-text)' }}>
                      <input type="checkbox" checked={checklist.register} onChange={(e) => setChecklist({ ...checklist, register: e.target.checked })} />
                      <span>Kannada Register &amp; Syntax Checked</span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.75rem', color: 'var(--theme-text)' }}>
                      <input type="checkbox" checked={checklist.theology} onChange={(e) => setChecklist({ ...checklist, theology: e.target.checked })} />
                      <span>Theological Terminology Aligned</span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.75rem', color: 'var(--theme-text)' }}>
                      <input type="checkbox" checked={checklist.ortho} onChange={(e) => setChecklist({ ...checklist, ortho: e.target.checked })} />
                      <span>Standard Orthography &amp; Punctuation</span>
                    </label>
                  </div>
                )}
              </div>

              {/* Adopt Drafter Proposed Text Button */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ fontSize: '0.6875rem', color: 'var(--theme-text-muted)', fontWeight: 600 }}>
                  Canonical Kannada Text
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setFinalReadingText(verse.proposed || '');
                    showToast('info', 'Adopted Drafter Proposed Reading');
                  }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                    padding: '0.25rem 0.55rem',
                    borderRadius: '0.375rem',
                    backgroundColor: 'rgba(2, 132, 199, 0.14)',
                    border: '1px solid rgba(56, 189, 248, 0.35)',
                    color: '#38bdf8',
                    fontSize: '0.6875rem',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  <Copy size={12} />
                  <span>Adopt Drafter Reading</span>
                </button>
              </div>

              {/* Final Kannada Reading Textarea */}
              <textarea
                value={finalReadingText}
                onChange={(e) => setFinalReadingText(e.target.value)}
                placeholder="Enter final canonical Kannada text or tap 'Adopt Drafter Reading' above…"
                rows={3}
                lang="kn"
                style={{
                  width: '100%',
                  padding: '0.6rem 0.75rem',
                  fontSize: `${fontSize}px`,
                  fontFamily: 'Noto Sans Kannada, var(--font-kannada, sans-serif)',
                  lineHeight: 1.65,
                  border: '1px solid var(--theme-border, #334155)',
                  borderRadius: '0.5rem',
                  backgroundColor: 'var(--theme-input-bg, #0b1220)',
                  color: 'var(--theme-text)',
                  resize: 'vertical',
                  boxSizing: 'border-box'
                }}
              />

              {/* Final Sign-Off & Lock Action */}
              <button
                type="button"
                onClick={handleFinalSignOff}
                disabled={isSubmittingFinal || !finalReadingText.trim()}
                style={{
                  width: '100%',
                  padding: '0.65rem 1rem',
                  backgroundColor: '#be123c',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '0.5rem',
                  fontSize: '0.875rem',
                  fontWeight: 700,
                  cursor: (isSubmittingFinal || !finalReadingText.trim()) ? 'default' : 'pointer',
                  opacity: (isSubmittingFinal || !finalReadingText.trim()) ? 0.55 : 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.4rem',
                  boxShadow: '0 4px 12px rgba(190, 18, 60, 0.28)'
                }}
              >
                <Lock size={15} />
                <span>Final Sign-Off &amp; Lock</span>
              </button>
            </div>
          ) : isUserAssignedToFinalEditor && !canEditWorkspace && !isFinalized ? (
            <div
              style={{
                padding: '0.6rem 0.75rem',
                backgroundColor: 'var(--theme-box-bg, #142037)',
                borderRadius: '0.5rem',
                border: '1px dashed var(--theme-border, #334155)',
                fontSize: '0.75rem',
                color: 'var(--theme-text-muted)',
                display: 'flex',
                alignItems: 'center',
                gap: '0.45rem'
              }}
            >
              <BookOpen size={14} />
              <span>
                {verse.isReferenceOnly
                  ? `Reference Mode: Final sign-off unlocks once ${currentBook} is initialized in Settings.`
                  : `Pending Drafter Upload: Final sign-off unlocks once ${verse.verse} is drafted and uploaded.`}
              </span>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              <div
                lang="kn"
                style={{
                  padding: '0.65rem 0.75rem',
                  backgroundColor: 'var(--theme-box-bg, #142037)',
                  borderRadius: '0.5rem',
                  border: '1px solid var(--theme-border, #1e293b)',
                  fontFamily: 'Noto Sans Kannada, var(--font-kannada, sans-serif)',
                  fontSize: `${fontSize}px`,
                  lineHeight: 1.65,
                  color: 'var(--theme-text)'
                }}
              >
                {verse.finalReading || (
                  <em style={{ color: 'var(--theme-text-muted)', fontSize: '0.8125rem', fontFamily: 'var(--font-sans, sans-serif)' }}>
                    Final reading has not yet been submitted by Final Editor.
                  </em>
                )}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.6875rem', color: 'var(--theme-text-muted)' }}>
                <Lock size={12} />
                <span>
                  {isFinalized
                    ? 'This verse is finalized and locked against further edits.'
                    : !isFocusEditable
                    ? 'Read-only view for your role.'
                    : 'Only the assigned Final Editor can edit or publish the canonical reading.'}
                </span>
              </div>
              {isFinalized && hasAdminAccess && onUnlockVerse && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginTop: '0.2rem', flexWrap: 'wrap' }}>
                  {confirmUnlock ? (
                    <>
                      <button
                        type="button"
                        disabled={isUnlocking}
                        onClick={async () => {
                          setIsUnlocking(true);
                          try {
                            await onUnlockVerse(verse);
                            setConfirmUnlock(false);
                          } finally {
                            setIsUnlocking(false);
                          }
                        }}
                        style={{
                          flex: 1,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '0.35rem',
                          padding: '0.5rem 0.75rem',
                          backgroundColor: '#d97706',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: '0.5rem',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          cursor: isUnlocking ? 'wait' : 'pointer'
                        }}
                      >
                        <Unlock size={14} />
                        <span>{isUnlocking ? 'Unlocking…' : 'Confirm Unlock?'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isUnlocking}
                        onClick={() => setConfirmUnlock(false)}
                        style={{
                          padding: '0.5rem 0.75rem',
                          backgroundColor: 'transparent',
                          color: 'var(--theme-text-muted)',
                          border: '1px solid var(--theme-border, #334155)',
                          borderRadius: '0.5rem',
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          cursor: 'pointer'
                        }}
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmUnlock(true)}
                      style={{
                        width: '100%',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.35rem',
                        padding: '0.5rem 0.75rem',
                        backgroundColor: 'rgba(245, 158, 11, 0.14)',
                        color: '#f59e0b',
                        border: '1px solid rgba(245, 158, 11, 0.35)',
                        borderRadius: '0.5rem',
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        cursor: 'pointer'
                      }}
                    >
                      <Unlock size={14} />
                      <span>Unlock Verse (Admin)</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── 5. Fixed Deliberate Action Dock (Centered just above bottom navigation) ── */}
      <div
        className="mobile-action-dock"
        style={{
          position: 'fixed',
          bottom: 'calc(3.85rem + env(safe-area-inset-bottom, 0px))',
          left: '50%',
          transform: 'translateX(-50%)',
          width: 'calc(100% - 2rem)',
          maxWidth: '380px',
          zIndex: 40,
          display: 'flex',
          justifyContent: 'center',
          pointerEvents: 'none'
        }}
      >
        <button
          type="button"
          onClick={() => {
            const preferred =
              myPendingDisciplines[0]?.key ||
              myAssignedDisciplines[0]?.key ||
              roleToDrawerDiscipline(currentUser?.role);
            setDrawerDiscipline(preferred as 'tech' | 'style' | 'ortho' | 'theo' | 'comm');
            setShowDisciplineModal(false);
            setShowDeliberationDrawer(true);
          }}
          style={{
            pointerEvents: 'auto',
            width: '100%',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.45rem',
            padding: '0.625rem 1rem',
            backgroundColor: 'var(--theme-card-bg, #0f172a)',
            border: '1px solid var(--theme-border, #334155)',
            borderRadius: '0.75rem',
            color: 'var(--theme-accent, #38bdf8)',
            fontSize: '0.875rem',
            fontWeight: 700,
            cursor: 'pointer',
            boxShadow: '0 6px 18px rgba(0, 0, 0, 0.35)',
            transition: 'all 0.15s ease'
          }}
        >
          <MessageSquare size={17} />
          <span>Deliberate</span>
          {totalCommentsCount > 0 && (
            <span
              style={{
                fontSize: '0.6875rem',
                padding: '0.08rem 0.45rem',
                borderRadius: '9999px',
                backgroundColor: '#2563eb',
                color: '#ffffff',
                fontWeight: 800
              }}
            >
              {totalCommentsCount}
            </span>
          )}
        </button>
      </div>

      {/* ── 6. Deliberation Pop-up Modal (Centered Dialog with Dimmed Backdrop) ── */}
      {showDeliberationDrawer && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            backgroundColor: 'rgba(0, 0, 0, 0.65)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
            animation: 'fadeIn 0.15s ease'
          }}
          onClick={() => {
            setShowDeliberationDrawer(false);
            setShowDisciplineModal(false);
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '420px',
              height: '82vh',
              maxHeight: '620px',
              backgroundColor: 'var(--theme-card-bg, #0f172a)',
              border: '1px solid var(--theme-border, #1e293b)',
              borderRadius: '1rem',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              animation: 'fadeInScale 0.18s cubic-bezier(0.16, 1, 0.3, 1)',
              position: 'relative'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* ── Consolidated Header (Row 1 Discipline Selector & Row 2 Status) ── */}
            <div
              style={{
                backgroundColor: 'var(--theme-box-bg, #142037)',
                borderBottom: '1px solid var(--theme-border, #1e293b)',
                padding: '0.65rem 0.85rem',
                flexShrink: 0
              }}
            >
              {/* Row 1: Discipline Selector + Verse + Close ✕ */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', minWidth: 0 }}>
                  <button
                    type="button"
                    onClick={() => setShowDisciplineModal(true)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      padding: '0.25rem 0.6rem',
                      borderRadius: '0.5rem',
                      backgroundColor: 'var(--theme-card-bg, #0f172a)',
                      border: '1px solid var(--theme-border, #334155)',
                      color: 'var(--theme-text)',
                      fontSize: '0.8125rem',
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                    title="Tap to inspect another discipline"
                  >
                    <span>{disciplines.find((d) => d.key === drawerDiscipline)?.icon}</span>
                    <span style={{ whiteSpace: 'nowrap' }}>
                      {disciplines.find((d) => d.key === drawerDiscipline)?.label} Review
                    </span>
                    <ChevronDown size={13} style={{ color: isAssigned ? '#38bdf8' : '#f59e0b' }} />
                  </button>

                  <span style={{ fontSize: '0.6875rem', color: 'var(--theme-text-muted)', whiteSpace: 'nowrap' }}>
                    ({verse.verse})
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setShowDeliberationDrawer(false)}
                  style={{
                    backgroundColor: 'var(--theme-card-bg, #0f172a)',
                    border: '1px solid var(--theme-border, #334155)',
                    color: 'var(--theme-text)',
                    cursor: 'pointer',
                    padding: '0.35rem',
                    borderRadius: '0.375rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    transition: 'all 0.15s ease'
                  }}
                  aria-label="Close deliberation modal"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Row 2: Status Pill + Expandable Proposed Reading Snippet Toggle */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginTop: '0.45rem',
                  paddingTop: '0.35rem',
                  borderTop: '1px solid rgba(255, 255, 255, 0.06)',
                  fontSize: '0.6875rem'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <span
                    style={{
                      padding: '0.15rem 0.5rem',
                      borderRadius: '9999px',
                      fontSize: '0.6875rem',
                      fontWeight: 700,
                      backgroundColor: disciplines.find((d) => d.key === drawerDiscipline)?.confirmed
                        ? 'rgba(16, 185, 129, 0.15)'
                        : 'rgba(56, 189, 248, 0.15)',
                      color: disciplines.find((d) => d.key === drawerDiscipline)?.confirmed
                        ? '#10b981'
                        : '#38bdf8',
                      border: disciplines.find((d) => d.key === drawerDiscipline)?.confirmed
                        ? '1px solid rgba(16, 185, 129, 0.3)'
                        : '1px solid rgba(56, 189, 248, 0.3)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.25rem'
                    }}
                  >
                    {disciplines.find((d) => d.key === drawerDiscipline)?.confirmed
                      ? '● Confirmed (Y)'
                      : '○ Awaiting Review'}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setExpandVerseSnippet((v) => !v)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                    background: expandVerseSnippet ? 'rgba(56, 189, 248, 0.15)' : 'var(--theme-card-bg, #0f172a)',
                    border: '1px solid var(--theme-border, #334155)',
                    color: '#38bdf8',
                    fontSize: '0.6875rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    padding: '0.2rem 0.5rem',
                    borderRadius: '0.375rem',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <span>Proposed</span>
                  <ChevronDown
                    size={12}
                    style={{
                      transform: expandVerseSnippet ? 'rotate(180deg)' : 'rotate(0deg)',
                      transition: 'transform 0.15s ease'
                    }}
                  />
                </button>
              </div>

              {/* Expandable Kannada Proposed Reading Snippet with Preserved Rich Text Colors & Highlights */}
              {expandVerseSnippet && (
                <div
                  style={{
                    marginTop: '0.45rem',
                    padding: '0.55rem 0.75rem',
                    backgroundColor: 'var(--theme-card-bg, #0f172a)',
                    borderRadius: '0.5rem',
                    border: '1px solid var(--theme-border, #1e293b)',
                    fontSize: '0.8125rem',
                    lineHeight: 1.6
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: '0.3rem',
                      paddingBottom: '0.25rem',
                      borderBottom: '1px solid rgba(255, 255, 255, 0.06)'
                    }}
                  >
                    <span style={{ fontSize: '0.6875rem', fontWeight: 700, color: '#38bdf8' }}>
                      📖 Drafter Proposed Reading ({verse.verse})
                    </span>
                  </div>
                  {verse.proposedHtml ? (
                    <div
                      className="kannada-reading rich-cell-content"
                      style={{
                        fontFamily: 'Noto Sans Kannada',
                        fontSize: '0.875rem',
                        lineHeight: '1.7',
                        color: 'var(--theme-text)'
                      }}
                      dangerouslySetInnerHTML={{ __html: trimReadingHtml(verse.proposedHtml) }}
                    />
                  ) : (
                    <div
                      style={{
                        fontFamily: 'Noto Sans Kannada',
                        fontSize: '0.875rem',
                        color: 'var(--theme-text)'
                      }}
                    >
                      {verse.proposed || 'No proposed reading'}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* ── Modern Chat Bubbles Discussion Feed ── */}
            <div
              style={{
                flex: 1,
                overflowY: 'auto',
                padding: '0.75rem 0.85rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.6rem',
                backgroundColor: 'var(--theme-canvas-bg, #020617)'
              }}
            >
              {drawerComments.length === 0 ? (
                <div style={{ margin: 'auto 0', textAlign: 'center', padding: '2rem 1rem', color: 'var(--theme-text-muted)' }}>
                  <p style={{ margin: '0 0 0.35rem 0', fontSize: '0.8125rem', fontStyle: 'italic' }}>
                    💬 No observations yet for {disciplines.find((d) => d.key === drawerDiscipline)?.label} Review.
                  </p>
                  <small style={{ fontSize: '0.6875rem', opacity: 0.8 }}>
                    Share your linguistic or theological insight below or proceed with Confirm (Y).
                  </small>
                </div>
              ) : (
                drawerComments.map((cmt) => {
                  const isSelf =
                    (cmt.authorName || '').trim().toLowerCase() ===
                    (currentUser?.name || '').trim().toLowerCase();
                  return (
                    <div
                      key={cmt.id}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: isSelf ? 'flex-end' : 'flex-start',
                        maxWidth: '85%',
                        alignSelf: isSelf ? 'flex-end' : 'flex-start'
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          marginBottom: '2px',
                          padding: '0 4px',
                          fontSize: '0.625rem',
                          color: 'var(--theme-text-muted)'
                        }}
                      >
                        <b style={{ color: isSelf ? '#60a5fa' : '#38bdf8' }}>
                          {isSelf ? 'You' : cmt.authorName}
                        </b>
                        {cmt.isApproval && (
                          <span style={{ fontSize: '0.625rem', fontWeight: 700, padding: '0.05rem 0.35rem', borderRadius: '0.25rem', backgroundColor: '#dcfce7', color: '#166534', border: '1px solid #86efac' }}>
                            ✓ Approved (Y)
                          </span>
                        )}
                        <span>·</span>
                        <span>{cmt.timeAgo || cmt.timestamp}</span>
                        {hasAdminAccess && onDeleteComment && (
                          <button
                            type="button"
                            onClick={() => onDeleteComment(verse, cmt)}
                            title={cmt.isApproval ? 'Admin: Delete entry & revoke approval' : 'Admin: Delete comment'}
                            style={{
                              background: 'none',
                              border: 'none',
                              color: '#94a3b8',
                              cursor: 'pointer',
                              padding: '0 0.15rem',
                              display: 'inline-flex',
                              alignItems: 'center'
                            }}
                          >
                            <Trash2 size={11} />
                          </button>
                        )}
                      </div>
                      <div
                        style={{
                          padding: '0.55rem 0.75rem',
                          borderRadius: isSelf ? '0.875rem 0.875rem 0.2rem 0.875rem' : '0.875rem 0.875rem 0.875rem 0.2rem',
                          backgroundColor: isSelf ? '#2563eb' : 'var(--theme-box-bg, #142037)',
                          color: isSelf ? '#ffffff' : 'var(--theme-text)',
                          border: isSelf ? 'none' : '1px solid var(--theme-border, #1e293b)',
                          fontSize: '0.8125rem',
                          lineHeight: 1.45,
                          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.15)'
                        }}
                      >
                        {cmt.text}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* ── Dual-Action Bottom Bar: Row 1 Composer, Row 2 Confirm (Y) ── */}
            <div
              style={{
                padding: '0.65rem 0.85rem',
                backgroundColor: 'var(--theme-card-bg, #0f172a)',
                borderTop: '1px solid var(--theme-border, #1e293b)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
                flexShrink: 0
              }}
            >
              {/* Row 1: Comment Composer */}
              {isAssigned && canEditWorkspace ? (
                <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
                  <input
                    type="text"
                    value={drawerCommentText}
                    onChange={(e) => setDrawerCommentText(e.target.value)}
                    placeholder={`Comment on ${disciplines.find((d) => d.key === drawerDiscipline)?.label}…`}
                    style={{
                      flex: 1,
                      padding: '0.55rem 0.75rem',
                      border: '1px solid var(--theme-border, #1e293b)',
                      background: 'var(--theme-input-bg, #0b1220)',
                      color: 'var(--theme-text)',
                      borderRadius: '0.5rem',
                      fontSize: '0.8125rem'
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSendComment();
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={handleSendComment}
                    disabled={!drawerCommentText.trim() || isSubmitting}
                    style={{
                      padding: '0.55rem 0.85rem',
                      backgroundColor: '#2563eb',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '0.5rem',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      cursor: drawerCommentText.trim() ? 'pointer' : 'default',
                      opacity: drawerCommentText.trim() ? 1 : 0.5,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.25rem'
                    }}
                  >
                    <Send size={13} />
                    <span>Send</span>
                  </button>
                </div>
              ) : (
                <div
                  style={{
                    padding: '0.45rem 0.65rem',
                    backgroundColor: 'var(--theme-box-bg, #142037)',
                    border: '1px solid var(--theme-border, #1e293b)',
                    borderRadius: '0.375rem',
                    fontSize: '0.6875rem',
                    color: 'var(--theme-text-muted)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem'
                  }}
                >
                  <Lock size={12} color="#64748b" />
                  <span>
                    {isFinalized
                      ? `Finalized & Locked: ${verse.verse} is published. All reviews and comments are locked.`
                      : !isFocusEditable
                      ? `Read-only observation mode for your role.`
                      : !canEditWorkspace
                      ? isDraftMissing
                        ? `Pending Drafter Upload: Review and confirmation unlock once ${verse.verse} is drafted and uploaded.`
                        : `Reference Mode: Review actions unlock once ${currentBook} is initialized.`
                      : !isWithinUserScope
                        ? `Read-only outside your assigned Book & Chapter scope (${verse.verse} is not in your scope).`
                        : (
                        <>
                          Read-only observer for <strong>{disciplines.find((d) => d.key === drawerDiscipline)?.label}</strong>. Assigned to {disciplines.find((d) => d.key === drawerDiscipline)?.reviewer}.
                        </>
                      )}
                  </span>
                </div>
              )}

              {/* Row 2: Confirm (Y) Action Button */}
              {isAssigned && canEditWorkspace && (
                <div>
                  {disciplines.find((d) => d.key === drawerDiscipline)?.confirmed ? (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.35rem',
                        padding: '0.5rem 0.85rem',
                        backgroundColor: 'rgba(16, 185, 129, 0.15)',
                        border: '1px solid rgba(16, 185, 129, 0.35)',
                        borderRadius: '0.5rem',
                        color: '#10b981',
                        fontSize: '0.8125rem',
                        fontWeight: 700
                      }}
                    >
                      <CheckCircle2 size={15} />
                      <span>Confirmed (Y) for {verse.verse}</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={handleConfirmDiscipline}
                      disabled={isSubmitting}
                      style={{
                        width: '100%',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.4rem',
                        padding: '0.6rem 1rem',
                        backgroundColor: '#16a34a',
                        border: 'none',
                        borderRadius: '0.5rem',
                        color: '#ffffff',
                        fontSize: '0.875rem',
                        fontWeight: 700,
                        cursor: isSubmitting ? 'wait' : 'pointer',
                        boxShadow: '0 4px 12px rgba(22, 163, 74, 0.3)',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      <CheckCircle2 size={16} />
                      <span>Confirm (Y)</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── 7. Discipline Switcher Pop-up Modal ── */}
      {showDisciplineModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10005,
            backgroundColor: 'rgba(0, 0, 0, 0.65)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
            animation: 'fadeIn 0.15s ease'
          }}
          onClick={() => setShowDisciplineModal(false)}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '380px',
              backgroundColor: 'var(--theme-card-bg, #0f172a)',
              border: '1px solid var(--theme-border, #334155)',
              borderRadius: '1rem',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
              padding: '1rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
              animation: 'fadeInScale 0.18s cubic-bezier(0.16, 1, 0.3, 1)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                borderBottom: '1px solid var(--theme-border, #1e293b)',
                paddingBottom: '0.6rem'
              }}
            >
              <h3 style={{ margin: 0, fontSize: '0.9375rem', fontWeight: 800, color: 'var(--theme-text)' }}>
                Select Review Discipline
              </h3>
              <button
                type="button"
                onClick={() => setShowDisciplineModal(false)}
                style={{
                  backgroundColor: 'var(--theme-card-bg, #0f172a)',
                  border: '1px solid var(--theme-border, #334155)',
                  color: 'var(--theme-text)',
                  cursor: 'pointer',
                  padding: '0.35rem',
                  borderRadius: '0.375rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'all 0.15s ease'
                }}
                aria-label="Close discipline selector"
              >
                <X size={16} />
              </button>
            </div>

            {/* Disciplines List with Individual Assigned Names Cleanly Under Each */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {disciplines.map((d) => {
                const isSelected = drawerDiscipline === d.key;

                // Get all active members assigned to this discipline, supporting both single role and dual roles (m.role and m.roles)
                const assignedMembers = (team || [])
                  .filter((m) => {
                    if (!m) return false;
                    if (m.active === false || m.active === 'No') return false;
                    const allRoles = [
                      m.role,
                      ...(Array.isArray(m.roles) ? m.roles : [])
                    ].filter(Boolean).map((r) => String(r).toLowerCase());

                    return allRoles.some((r) => {
                      if (d.key === 'tech') return r.includes('tech');
                      if (d.key === 'style') return r.includes('style') || r.includes('lang');
                      if (d.key === 'ortho') return r.includes('ortho');
                      if (d.key === 'theo') return r.includes('theo');
                      if (d.key === 'comm') return r.includes('comm');
                      return false;
                    });
                  })
                  .map((m) => String(m.name || '').trim())
                  .filter(Boolean);

                const uniqueMembers = Array.from(new Set(assignedMembers));
                const memberDisplay = uniqueMembers.length > 0
                  ? uniqueMembers.join(', ')
                  : d.reviewer;

                return (
                  <button
                    key={d.key}
                    type="button"
                    onClick={() => {
                      setDrawerDiscipline(d.key as any);
                      setShowDisciplineModal(false);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '0.65rem 0.85rem',
                      borderRadius: '0.5rem',
                      border: isSelected
                        ? '1px solid #38bdf8'
                        : '1px solid var(--theme-border, #334155)',
                      backgroundColor: isSelected
                        ? 'rgba(56, 189, 248, 0.12)'
                        : 'var(--theme-box-bg, #142037)',
                      cursor: 'pointer',
                      textAlign: 'left',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', minWidth: 0, flex: 1, marginRight: '0.5rem' }}>
                      <span
                        style={{
                          fontSize: '0.8125rem',
                          fontWeight: 700,
                          color: isSelected ? '#38bdf8' : 'var(--theme-text)'
                        }}
                      >
                        {d.icon} {d.label} Review
                      </span>
                      {/* Individual names cleanly arranged under each discipline title - no icon, no ellipsis */}
                      <span
                        style={{
                          fontSize: '0.75rem',
                          color: 'var(--theme-text-muted)',
                          lineHeight: 1.35
                        }}
                      >
                        {memberDisplay}
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
                      <span
                        style={{
                          padding: '0.15rem 0.45rem',
                          borderRadius: '9999px',
                          fontSize: '0.625rem',
                          fontWeight: 700,
                          backgroundColor: d.confirmed ? 'rgba(16, 185, 129, 0.15)' : 'rgba(245, 158, 11, 0.15)',
                          color: d.confirmed ? '#10b981' : '#f59e0b',
                          border: d.confirmed ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid rgba(245, 158, 11, 0.3)'
                        }}
                      >
                        {d.confirmed ? '✓ Approved' : '⏳ Pending'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ── Word-Pair Lexical Modal on Tap ── */}
      {inspectingWordPair && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            backgroundColor: 'rgba(0, 0, 0, 0.65)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
            backdropFilter: 'blur(4px)'
          }}
          onClick={() => setInspectingWordPair(null)}
        >
          <div
            style={{
              backgroundColor: 'var(--theme-card-bg, #0f172a)',
              borderRadius: '0.75rem',
              border: '1px solid var(--theme-border, #1e293b)',
              padding: '1.25rem',
              maxWidth: '320px',
              width: '100%',
              boxShadow: '0 8px 30px rgba(0, 0, 0, 0.45)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
              <span style={{ fontSize: '0.6875rem', fontWeight: 800, textTransform: 'uppercase', color: 'var(--theme-accent, #38bdf8)' }}>
                Back-Translation Word Pair
              </span>
              <button
                type="button"
                onClick={() => setInspectingWordPair(null)}
                style={{ background: 'none', border: 'none', color: 'var(--theme-text-muted)', cursor: 'pointer' }}
              >
                <X size={16} />
              </button>
            </div>
            {inspectingWordPair.kannadaHtml ? (
              <div
                lang="kn"
                className="word-pair-kannada"
                style={{ fontFamily: 'Noto Sans Kannada, var(--font-kannada, sans-serif)', fontSize: '1.25rem', fontWeight: 700, color: 'var(--theme-text)', marginBottom: '0.35rem', lineHeight: 1.5 }}
                dangerouslySetInnerHTML={{ __html: inspectingWordPair.kannadaHtml }}
              />
            ) : (
              <div style={{ fontFamily: 'Noto Sans Kannada, var(--font-kannada, sans-serif)', fontSize: '1.25rem', fontWeight: 700, color: 'var(--theme-text)', marginBottom: '0.35rem', lineHeight: 1.5 }}>
                {inspectingWordPair.kannada}
              </div>
            )}
            {inspectingWordPair.englishHtml ? (
              <div
                style={{ fontSize: '0.9375rem', color: 'var(--theme-text-muted)', fontStyle: 'italic', marginBottom: '1rem', lineHeight: 1.45 }}
                dangerouslySetInnerHTML={{ __html: inspectingWordPair.englishHtml }}
              />
            ) : (
              <div style={{ fontSize: '0.9375rem', color: 'var(--theme-text-muted)', fontStyle: 'italic', marginBottom: '1rem', lineHeight: 1.45 }}>
                "{inspectingWordPair.english}"
              </div>
            )}
            <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--theme-text-muted)', lineHeight: 1.4 }}>
              Drafter literal alignment verified for {verse.verse}. Cross-referenced with KJV base reading.
            </p>
          </div>
        </div>
      )}

      {/* ── Y / N Impact Confirmation Modal ── */}
      {impactConfig && (
        <ApprovalImpactModal
          isOpen={showImpactModal}
          verseRef={verse.verse}
          actionType={impactConfig.actionType}
          stageTitle={impactConfig.stageTitle}
          roleName={impactConfig.roleName}
          userName={currentUser?.name || 'Team Member'}
          commentText={impactConfig.commentText}
          nextVerseRef={impactConfig.nextVerseRef}
          onConfirmY={async () => {
            await impactConfig.onConfirm();
            setShowImpactModal(false);
          }}
          onDeclineN={() => setShowImpactModal(false)}
          onClose={() => setShowImpactModal(false)}
          isSubmitting={isSubmitting || isSubmittingFinal}
        />
      )}
    </div>
  );
};
