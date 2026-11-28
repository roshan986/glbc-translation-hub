import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  CheckCircle2,
  Copy,
  Check,
  Maximize2,
  X,
  Send,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  LayoutGrid,
  Calendar,
  Lock,
  Unlock,
  FileText,
  Sparkles,
  Users,
  CheckCheck,
  Trash2,
  Sliders,
  Palette,
  SpellCheck,
  BookOpen,
  FileUp,
  ShieldCheck,
  Clock,
  MessageSquare,
  ArrowUpRight
} from 'lucide-react';
import type { VerseItem, TeamMember, ReviewerRole, CommentItem } from '../../types';
import { useAuth } from '../../contexts/AuthContext';
import type { ActiveTab } from '../Sidebar';
import { parseDrafterComments, trimReadingHtml, trimReadingText } from '../../utils/drafterParser';
import { getKjvVerse, getBookTotalVerses } from '../../services/kjvService';
import { computeVerseApprovals, getRoleConfirmInfo, isMemberScopedToVerse } from '../../utils/approvalEngine';
import { matchesCommentDiscipline } from '../../utils/commentSync';
import { getSmartInitials } from '../../utils/userUtils';
import { getVerseKey, hasDrafterProposal, isVerseMissingDraft, getStatusBadgeColor } from '../../utils/verseKey';
import { calculatePacingStats } from '../../utils/pacingEngine';
import { showToast } from '../../utils/toast';
import { DiscussionPopoutModal } from '../DiscussionPopoutModal';
import { ApprovalImpactModal, type ApprovalActionType } from '../ApprovalImpactModal';

interface TabletFocusViewProps {
  verse: VerseItem;
  currentIndex: number;
  totalInChapter: number;
  allChapterVerses: VerseItem[];
  currentBook: string;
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
  onOpenPicker?: () => void;
}

export const TabletFocusView: React.FC<TabletFocusViewProps> = ({
  verse,
  currentIndex,
  totalInChapter,
  allChapterVerses,
  currentBook,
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
  onSelectUserRole,
  onDeleteComment,
  onUnlockVerse,
  onOpenPicker
}) => {
  const { hasAdminAccess, canEdit } = useAuth();
  const isFocusEditable = canEdit('focus');
  const [confirmUnlock, setConfirmUnlock] = useState<boolean>(false);
  const [isUnlocking, setIsUnlocking] = useState<boolean>(false);
  // Tablet Typography State
  const [fontSize, setFontSize] = useState<number>(18);
  const [copiedKannada, setCopiedKannada] = useState<boolean>(false);
  const [copiedKjv, setCopiedKjv] = useState<boolean>(false);

  // Committee & Final Editor States
  const [commConclusionText, setCommConclusionText] = useState<string>('');
  const [finalReadingText, setFinalReadingText] = useState<string>(verse.finalReading || verse.proposed || '');
  const [isSubmittingComm, setIsSubmittingComm] = useState<boolean>(false);
  const [isSubmittingFinal, setIsSubmittingFinal] = useState<boolean>(false);
  const [checklist, setChecklist] = useState({
    fidelity: false,
    register: false,
    theology: false,
    ortho: false
  });

  useEffect(() => {
    setCommConclusionText('');
    setFinalReadingText(verse.finalReading || verse.proposed || '');
    setChecklist({ fidelity: false, register: false, theology: false, ortho: false });
  }, [verse.verseId, verse.row, verse.finalReading, verse.proposed]);

  // Pop-Out Discussion Modal State
  const [popoutDiscipline, setPopoutDiscipline] = useState<'tech' | 'style' | 'ortho' | 'theo' | 'comm' | null>(null);

  // Y/N Impact Confirmation Modal State (MVD-01)
  const [showImpactModal, setShowImpactModal] = useState<boolean>(false);
  const [impactConfig, setImpactConfig] = useState<{
    actionType: ApprovalActionType;
    stageTitle: string;
    roleName: string;
    commentText?: string;
    nextVerseRef: string | null;
    onConfirm: () => Promise<void>;
  } | null>(null);

  // Submitting States per discipline card
  const [submittingDiscipline, setSubmittingDiscipline] = useState<string | null>(null);

  // Draft Comment text state per discipline
  const [draftComments, setDraftComments] = useState<Record<string, string>>({
    tech: '',
    style: '',
    ortho: '',
    theo: ''
  });

  // Modal inspection for Back-Translation Word-Pairs
  const [inspectingWordPair, setInspectingWordPair] = useState<{
    kannada: string;
    english: string;
    kannadaHtml?: string;
    englishHtml?: string;
  } | null>(null);

  // Target Date Popover state & Jump to Verse Grid state
  const [showTargetPopover, setShowTargetPopover] = useState<boolean>(false);
  const [showJumpGrid, setShowJumpGrid] = useState<boolean>(false);
  const jumpGridRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showJumpGrid) return;
    const handleOutside = (e: MouseEvent) => {
      if (jumpGridRef.current && !jumpGridRef.current.contains(e.target as Node)) {
        setShowJumpGrid(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showJumpGrid]);

  // Target Date & Countdown Engine
  const [targetDateStr, setTargetDateStr] = useState<string>(() => {
    return localStorage.getItem(`glbc_target_date_${currentBook}`) || '';
  });

  useEffect(() => {
    const updateTargetDate = () => {
      const saved = localStorage.getItem(`glbc_target_date_${currentBook}`) || '';
      setTargetDateStr(saved);
    };
    updateTargetDate();
    window.addEventListener('storage', updateTargetDate);
    return () => window.removeEventListener('storage', updateTargetDate);
  }, [currentBook]);

  const countdownStats = useMemo(() => {
    const total = bookTotalCount || getBookTotalVerses(currentBook);
    const completed = bookCompletedCount !== undefined
      ? bookCompletedCount
      : allChapterVerses.filter((v) => v.status === 'Done').length;
    const remainingVerses = Math.max(0, total - completed);
    const pacing = calculatePacingStats(targetDateStr, total, completed);

    return {
      hasTargetDate: pacing.hasTargetDate,
      formattedTarget: pacing.formattedTarget,
      daysRemaining: pacing.daysRemaining,
      daysOverdue: pacing.daysOverdue,
      isPast: pacing.isPast,
      isLagging: pacing.status === 'high_pace',
      isComplete: pacing.isComplete,
      total,
      completed,
      remainingVerses,
      requiredDailyPace: pacing.requiredDailyPace,
      percentDone: total > 0 ? Math.round((completed / total) * 100) : 0
    };
  }, [targetDateStr, currentBook, bookTotalCount, bookCompletedCount, allChapterVerses]);

  // Approval Engine & Parsed Drafter Notes
  const approvals = useMemo(() => {
    return verse.approvals || computeVerseApprovals(
      verse.reviews || {},
      verse.confirms || {},
      team || [],
      verse.reviewerApprovals,
      verse.stageSnapshots,
      { book: currentBook, chapter: verse.chapter, verseNumber: verse.verseNumber }
    );
  }, [verse.approvals, verse.reviews, verse.confirms, verse.reviewerApprovals, verse.stageSnapshots, verse.chapter, verse.verseNumber, currentBook, team]);

  const parsedCmt = useMemo(() => {
    return parseDrafterComments(verse.drafterCmtHtml || verse.drafterCmt || '');
  }, [verse.drafterCmt, verse.drafterCmtHtml]);

  const [referenceTab, setReferenceTab] = useState<'kjv' | 'oldKannada'>('kjv');
  const isOldReadingEnglish = useMemo(() => {
    return Boolean(verse.oldReading && !/[\u0C80-\u0CFF]/.test(verse.oldReading));
  }, [verse.oldReading]);

  const [kjvText, setKjvText] = useState<string>(() => (isOldReadingEnglish ? (verse.oldReading || '') : ''));

  useEffect(() => {
    if (isOldReadingEnglish) {
      setKjvText(verse.oldReading || '');
      return;
    }
    let isMounted = true;
    getKjvVerse(currentBook, verse.chapter, verse.verseNumber).then((text) => {
      if (isMounted) setKjvText(text);
    });
    return () => {
      isMounted = false;
    };
  }, [currentBook, verse.chapter, verse.verseNumber, isOldReadingEnglish, verse.oldReading]);

  // User Roles & Assignment Checks
  const userRoles = useMemo(() => {
    if (!currentUser) return [];
    if (currentUser.roles && currentUser.roles.length > 0) return currentUser.roles;
    return currentUser.role ? [currentUser.role] : [];
  }, [currentUser]);

  const activeRole = currentUser?.role || userRoles[0] || 'Reviewer';

  const getRoleIcon = (roleName: string) => {
    const up = (roleName || '').toUpperCase();
    if (up.includes('TECH')) return <Sliders size={14} />;
    if (up.includes('STYLE') || up.includes('LANG')) return <Palette size={14} />;
    if (up.includes('ORTHO')) return <SpellCheck size={14} />;
    if (up.includes('THEO')) return <BookOpen size={14} />;
    if (up.includes('COMM')) return <Users size={14} />;
    if (up.includes('FINAL')) return <Lock size={14} />;
    return <FileUp size={14} />;
  };

  const handleRoleTabClick = (roleName: string) => {
    if (onSelectUserRole) {
      onSelectUserRole(roleName);
    }
  };

  const isWithinUserScope = useMemo(() => {
    if (!currentUser || !verse) return true;
    return isMemberScopedToVerse(currentUser, {
      book: currentBook,
      chapter: verse.chapter,
      verseNumber: verse.verseNumber
    });
  }, [currentUser, currentBook, verse]);

  const isUserAssignedToDiscipline = (discKey: 'tech' | 'style' | 'ortho' | 'theo'): boolean => {
    if (!currentUser || !isWithinUserScope) return false;
    const allUserRoles = [currentUser.role, ...userRoles].filter(Boolean).map((r) => r.toLowerCase());
    return allUserRoles.some((r) => r.includes(discKey));
  };

  const isUserAssignedToCommittee = (): boolean => {
    if (!currentUser || !isWithinUserScope) return false;
    const allUserRoles = [currentUser.role, ...userRoles].filter(Boolean).map((r) => r.toLowerCase());
    return allUserRoles.some((r) => r.includes('comm'));
  };

  const isUserAssignedToFinalEditor = (): boolean => {
    if (!currentUser || !isWithinUserScope) return false;
    const allUserRoles = [currentUser.role, ...userRoles].filter(Boolean).map((r) => r.toLowerCase());
    return allUserRoles.some((r) => r.includes('final'));
  };

  // Post Committee deliberation comment without confirming
  const handleSendCommitteeComment = async () => {
    const text = commConclusionText.trim();
    if (!text || isSubmittingComm || !isUserAssignedToCommittee() || !canEditWorkspace) return;
    setIsSubmittingComm(true);
    try {
      await onAddComment(getVerseKey(verse), 'Committee', text);
      setCommConclusionText('');
      showToast('success', 'Comment posted to Committee deliberation stream!');
    } catch (err) {
      showToast('error', `Failed to post committee comment: ${String(err)}`);
    } finally {
      setIsSubmittingComm(false);
    }
  };

  const getNextPendingVerseForStage = (stageKey: 'tech' | 'style' | 'ortho' | 'theo' | 'comm' | 'final') => {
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

  // Submit committee consensus - Opens Y/N Impact Confirmation Modal
  const handleConfirmCommittee = () => {
    if (isSubmittingComm || !isUserAssignedToCommittee() || !onApproveConsensus || !canEditWorkspace) return;
    const pendingNotes = commConclusionText.trim();
    const nextPending = getNextPendingVerseForStage('comm');
    setImpactConfig({
      actionType: 'committee',
      stageTitle: 'Committee Consensus Verdict',
      roleName: 'Committee',
      commentText: pendingNotes || undefined,
      nextVerseRef: nextPending ? nextPending.verse.verse : null,
      onConfirm: async () => {
        setIsSubmittingComm(true);
        try {
          await onApproveConsensus(getVerseKey(verse), pendingNotes);
          setCommConclusionText('');
          showToast('success', `Committee consensus confirmed for ${verse.verse}!`);
          if (nextPending) {
            onSelectVerseIndex(nextPending.index);
          }
        } catch (err) {
          showToast('error', `Failed to confirm committee consensus: ${String(err)}`);
        } finally {
          setIsSubmittingComm(false);
        }
      }
    });
    setShowImpactModal(true);
  };

  // Submit final editor sign-off - Opens Y/N Impact Confirmation Modal
  const handleConfirmFinal = () => {
    if (isSubmittingFinal || !isUserAssignedToFinalEditor() || !onSubmitFinal || !canEditWorkspace) return;
    if (!finalReadingText.trim()) {
      showToast('warning', 'Please enter or adopt the final canonical Kannada text before sign-off.');
      return;
    }
    const nextPending = getNextPendingVerseForStage('final');
    setImpactConfig({
      actionType: 'final',
      stageTitle: 'Final Publication & Canonical Lock',
      roleName: 'Final Editor',
      nextVerseRef: nextPending ? nextPending.verse.verse : null,
      onConfirm: async () => {
        setIsSubmittingFinal(true);
        try {
          await onSubmitFinal(getVerseKey(verse), finalReadingText.trim());
          showToast('success', `Final Editor sign-off completed for ${verse.verse}!`);
          if (nextPending) {
            onSelectVerseIndex(nextPending.index);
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

  const handleCopyKjv = async () => {
    try {
      const textToCopy =
        referenceTab === 'oldKannada' && verse.oldReading
          ? trimReadingText(verse.oldReading)
          : trimReadingText(kjvText || verse.oldReading || '');
      await navigator.clipboard.writeText(textToCopy);
      setCopiedKjv(true);
      setTimeout(() => setCopiedKjv(false), 2000);
      showToast('success', referenceTab === 'oldKannada' ? 'Old Kannada Reading copied to clipboard' : 'KJV Base Reading copied to clipboard');
    } catch {
      showToast('error', 'Could not copy to clipboard');
    }
  };

  const isDraftMissing = isVerseMissingDraft(verse);
  const isFinalized = Boolean(verse?.confirms?.final || verse?.finalLocked || verse?.status === 'Done');
  const canEditWorkspace = Boolean(verse && !verse.isReferenceOnly && !isDraftMissing && !isFinalized && isFocusEditable);

  // Submit comment for a discipline
  const handleSendDisciplineComment = async (roleKey: 'tech' | 'style' | 'ortho' | 'theo', roleName: ReviewerRole) => {
    const text = draftComments[roleKey]?.trim();
    if (!text || submittingDiscipline || !isUserAssignedToDiscipline(roleKey) || !canEditWorkspace) return;

    setSubmittingDiscipline(roleKey);
    try {
      await onAddComment(getVerseKey(verse), roleName, text);
      setDraftComments((prev) => ({ ...prev, [roleKey]: '' }));
      showToast('success', `Comment posted to ${roleName} deliberation stream!`);
    } catch (err) {
      showToast('error', `Failed to post comment: ${String(err)}`);
    } finally {
      setSubmittingDiscipline(null);
    }
  };

  // Affirmative confirmation for a discipline - Opens Y/N Impact Confirmation Modal
  const handleConfirmDiscipline = (roleKey: 'tech' | 'style' | 'ortho' | 'theo', roleName: ReviewerRole) => {
    if (submittingDiscipline || !isUserAssignedToDiscipline(roleKey) || !canEditWorkspace) return;
    const labelMap: Record<string, string> = {
      tech: 'Technical',
      style: 'Style & Language',
      ortho: 'Orthographic',
      theo: 'Theological'
    };
    const pendingComment = draftComments[roleKey]?.trim();
    const nextPending = getNextPendingVerseForStage(roleKey);
    setImpactConfig({
      actionType: 'reviewer',
      stageTitle: `${labelMap[roleKey]} Stage`,
      roleName,
      commentText: pendingComment || undefined,
      nextVerseRef: nextPending ? nextPending.verse.verse : null,
      onConfirm: async () => {
        setSubmittingDiscipline(roleKey);
        try {
          await onApproveVerse(getVerseKey(verse), roleName, pendingComment || undefined);
          if (pendingComment) {
            setDraftComments((prev) => ({ ...prev, [roleKey]: '' }));
          }
          showToast('success', `Confirmed ${roleName} for ${verse.verse}!`);
          if (nextPending) {
            onSelectVerseIndex(nextPending.index);
          }
        } catch (err) {
          showToast('error', `Failed to confirm review: ${String(err)}`);
        } finally {
          setSubmittingDiscipline(null);
        }
      }
    });
    setShowImpactModal(true);
  };

  // Filter comments for specific discipline or Committee (structured c.discipline first)
  const getCommentsForRole = (roleKey: 'tech' | 'style' | 'ortho' | 'theo' | 'comm'): CommentItem[] => {
    return (verse.comments || []).filter((c) => matchesCommentDiscipline(c, roleKey));
  };

  // Memoized Deliberation Hub Stats matching Desktop FocusModeCard
  const deliberationStats = useMemo(() => {
    const comments = verse.comments || [];
    const uniqueMap = new Map<string, { name: string; role: string }>();
    comments.forEach((c) => {
      const trimmed = (c.authorName || '').trim();
      if (trimmed && !uniqueMap.has(trimmed)) {
        uniqueMap.set(trimmed, { name: trimmed, role: c.authorRole || 'Team Member' });
      }
    });
    const contributors = Array.from(uniqueMap.values());
    const reviewerDisciplinesConfirmed = [
      approvals.tech.isFullyApproved,
      approvals.style.isFullyApproved,
      approvals.ortho.isFullyApproved,
      approvals.theo.isFullyApproved
    ].filter(Boolean).length;

    return {
      totalComments: comments.length,
      contributors,
      reviewerDisciplinesConfirmed
    };
  }, [verse.comments, approvals]);

  const renderMemberChips = (approvedMembers: string[], pendingMembers: string[], emptyLabel: string) => {
    if (approvedMembers.length === 0 && pendingMembers.length === 0) {
      return (
        <span style={{ fontSize: '0.6875rem', color: 'var(--theme-text-muted)' }}>
          {emptyLabel}
        </span>
      );
    }
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap', marginTop: '0.2rem' }}>
        {approvedMembers.map((m) => (
          <span
            key={`app-${m}`}
            title={`${m} confirmed this stage`}
            style={{
              fontSize: '0.6875rem',
              fontWeight: 600,
              padding: '0.08rem 0.35rem',
              borderRadius: '0.25rem',
              backgroundColor: '#dcfce7',
              color: '#166534'
            }}
          >
            {m} ✓
          </span>
        ))}
        {pendingMembers.map((m) => (
          <span
            key={`pend-${m}`}
            title={`${m} is pending review`}
            style={{
              fontSize: '0.6875rem',
              fontWeight: 600,
              padding: '0.08rem 0.35rem',
              borderRadius: '0.25rem',
              backgroundColor: '#fef3c7',
              color: '#92400e',
              border: '1px solid #fde68a'
            }}
          >
            {m} ⏳
          </span>
        ))}
      </div>
    );
  };

  const renderFinalizedActions = () => (
    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
      {hasAdminAccess && onUnlockVerse && (confirmUnlock ? (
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
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.3rem',
              padding: '0.35rem 0.75rem',
              backgroundColor: '#d97706',
              color: '#ffffff',
              border: 'none',
              borderRadius: '0.375rem',
              fontSize: '0.75rem',
              fontWeight: 700,
              cursor: isUnlocking ? 'wait' : 'pointer'
            }}
          >
            <Unlock size={13} />
            <span>{isUnlocking ? 'Unlocking…' : 'Confirm Unlock?'}</span>
          </button>
          <button
            type="button"
            disabled={isUnlocking}
            onClick={() => setConfirmUnlock(false)}
            style={{
              padding: '0.35rem 0.65rem',
              backgroundColor: 'transparent',
              color: 'var(--theme-text-muted)',
              border: '1px solid var(--theme-border)',
              borderRadius: '0.375rem',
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
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.3rem',
            padding: '0.35rem 0.75rem',
            backgroundColor: 'rgba(245, 158, 11, 0.14)',
            color: '#d97706',
            border: '1px solid rgba(245, 158, 11, 0.4)',
            borderRadius: '0.375rem',
            fontSize: '0.75rem',
            fontWeight: 700,
            cursor: 'pointer'
          }}
          title="Admin: Unlock finalized verse for editing"
        >
          <Unlock size={13} />
          <span>Unlock Verse (Admin)</span>
        </button>
      ))}
      <button
        type="button"
        onClick={() => onOpenWhatsApp(verse)}
        style={{
          padding: '0.35rem 0.75rem',
          backgroundColor: '#10b981',
          color: '#ffffff',
          border: 'none',
          borderRadius: '0.375rem',
          fontSize: '0.75rem',
          fontWeight: 600,
          cursor: 'pointer'
        }}
      >
        Request Re-Opening via WhatsApp
      </button>
    </div>
  );

  const disciplinesConfig: {
    key: 'tech' | 'style' | 'ortho' | 'theo';
    roleName: ReviewerRole;
    title: string;
    icon: string;
    confirmed: string;
    approvedMembers: string[];
    pendingMembers: string[];
    isAssigned: boolean;
  }[] = [
    {
      key: 'tech',
      roleName: 'Technical Reviewer',
      title: 'Technical Review',
      icon: '🏛️',
      confirmed: verse.confirms?.tech || (approvals.tech?.isFullyApproved ? 'Y' : 'N'),
      approvedMembers: approvals.tech?.approvedMembers || [],
      pendingMembers: approvals.tech?.pendingMembers || [],
      isAssigned: isUserAssignedToDiscipline('tech')
    },
    {
      key: 'style',
      roleName: 'Style & Language Reviewer',
      title: 'Style & Language',
      icon: '✒️',
      confirmed: verse.confirms?.style || (approvals.style?.isFullyApproved ? 'Y' : 'N'),
      approvedMembers: approvals.style?.approvedMembers || [],
      pendingMembers: approvals.style?.pendingMembers || [],
      isAssigned: isUserAssignedToDiscipline('style')
    },
    {
      key: 'ortho',
      roleName: 'Orthographic Reviewer',
      title: 'Orthographic Review',
      icon: '📝',
      confirmed: verse.confirms?.ortho || (approvals.ortho?.isFullyApproved ? 'Y' : 'N'),
      approvedMembers: approvals.ortho?.approvedMembers || [],
      pendingMembers: approvals.ortho?.pendingMembers || [],
      isAssigned: isUserAssignedToDiscipline('ortho')
    },
    {
      key: 'theo',
      roleName: 'Theological Reviewer',
      title: 'Theological Review',
      icon: '📖',
      confirmed: verse.confirms?.theo || (approvals.theo?.isFullyApproved ? 'Y' : 'N'),
      approvedMembers: approvals.theo?.approvedMembers || [],
      pendingMembers: approvals.theo?.pendingMembers || [],
      isAssigned: isUserAssignedToDiscipline('theo')
    }
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem', paddingBottom: '5.5rem' }}>

      {/* ── 1. Tablet Review Toolbar (Clean, Uncluttered, Zero Repeated WhatsApp) ── */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0.625rem 1rem',
        backgroundColor: 'var(--theme-card-bg, #ffffff)',
        borderRadius: '0.625rem',
        border: '1px solid var(--theme-border, #e2e8f0)',
        boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
        flexWrap: 'wrap',
        gap: '0.5rem'
      }}>
        {/* Verse Reference, Book/Chapter Picker & Jump Grid (TVD-04) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => onOpenPicker?.()}
            disabled={!onOpenPicker}
            title={onOpenPicker ? 'Click to select book and chapter' : undefined}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.3rem',
              background: 'none',
              border: 'none',
              padding: 0,
              fontSize: '1.125rem',
              fontWeight: 800,
              color: 'var(--theme-text)',
              cursor: onOpenPicker ? 'pointer' : 'default'
            }}
          >
            <span>{verse.verse}</span>
            {onOpenPicker && <ChevronDown size={16} style={{ opacity: 0.65 }} />}
          </button>

          <span className={`status-badge ${getStatusBadgeColor(verse.status)}`}>
            <i></i> {verse.status}
          </span>

          <div ref={jumpGridRef} style={{ position: 'relative', display: 'inline-block' }}>
            <button
              type="button"
              className="btn-verse-jump"
              onClick={() => setShowJumpGrid((p) => !p)}
              title="Jump to verse in chapter"
            >
              <LayoutGrid size={13} />
              <span>Verse {currentIndex + 1}/{totalInChapter}</span>
              <ChevronDown size={12} />
            </button>

            {showJumpGrid && (
              <div
                style={{
                  position: 'absolute',
                  top: 'calc(100% + 6px)',
                  left: 0,
                  background: 'var(--theme-card-bg, #ffffff)',
                  border: '1px solid var(--theme-border, #e2e8f0)',
                  borderRadius: '0.5rem',
                  boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.15)',
                  padding: '0.75rem',
                  zIndex: 60,
                  width: '18rem',
                  maxHeight: '20rem',
                  overflowY: 'auto'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                  <b style={{ fontSize: '0.75rem', color: 'var(--theme-text-muted)' }}>
                    CHAPTER {verse.chapter} VERSES
                  </b>
                  <button
                    type="button"
                    onClick={() => setShowJumpGrid(false)}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '0.75rem', color: 'var(--theme-text-muted)' }}
                  >
                    ✕
                  </button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: '0.375rem' }}>
                  {allChapterVerses.map((v, idx) => {
                    const isCurrent = idx === currentIndex;
                    const isDone = v.status === 'Done';
                    const isUnderReview =
                      v.status === 'Under Review' ||
                      v.status === 'Awaiting Review' ||
                      v.status === 'Awaiting Committee';
                    const isMissingSlot = isVerseMissingDraft(v);
                    return (
                      <button
                        key={getVerseKey(v)}
                        type="button"
                        onClick={() => {
                          onSelectVerseIndex(idx);
                          setShowJumpGrid(false);
                        }}
                        style={{
                          padding: '0.375rem 0.25rem',
                          borderRadius: '0.375rem',
                          fontSize: '0.75rem',
                          fontWeight: isCurrent ? 800 : 600,
                          border: isCurrent
                            ? '2px solid #2563eb'
                            : isMissingSlot
                            ? '1px dashed rgba(217, 119, 6, 0.55)'
                            : '1px solid var(--theme-border, #e2e8f0)',
                          backgroundColor: isCurrent
                            ? 'rgba(37, 99, 235, 0.18)'
                            : isDone
                            ? 'rgba(16, 185, 129, 0.15)'
                            : isMissingSlot
                            ? 'rgba(245, 158, 11, 0.1)'
                            : isUnderReview
                            ? 'rgba(2, 132, 199, 0.12)'
                            : 'var(--theme-box-bg, #f8fafc)',
                          color: isCurrent
                            ? '#3b82f6'
                            : isDone
                            ? '#10b981'
                            : isMissingSlot
                            ? '#d97706'
                            : isUnderReview
                            ? '#0284c7'
                            : 'var(--theme-text)',
                          cursor: 'pointer',
                          textAlign: 'center'
                        }}
                        title={
                          isMissingSlot
                            ? `${v.verse} — Not yet uploaded by Drafter`
                            : `${v.verse} (${v.status})`
                        }
                      >
                        {v.verseNumber}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Center Target Countdown Capsule */}
        <div style={{ position: 'relative' }}>
          <button
            type="button"
            onClick={() => setShowTargetPopover((p) => !p)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.35rem 0.65rem',
              borderRadius: '9999px',
              border: '1px solid var(--theme-border)',
              backgroundColor: 'var(--theme-box-bg)',
              color: 'var(--theme-text)',
              fontSize: '0.75rem',
              fontWeight: 700,
              cursor: 'pointer'
            }}
          >
            <Calendar size={13} color="#e11d48" />
            <span>
              {countdownStats.hasTargetDate
                ? countdownStats.isComplete
                  ? '🎉 Goal Reached'
                  : countdownStats.isPast
                  ? `⚠️ ${countdownStats.daysOverdue}d overdue`
                  : `⏱️ ${countdownStats.daysRemaining}d left · ${countdownStats.requiredDailyPace} v/d`
                : 'Target Date Unset'}
            </span>
          </button>

          {/* Target Countdown Popover */}
          {showTargetPopover && (
            <div style={{
              position: 'absolute',
              top: 'calc(100% + 6px)',
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 50,
              width: '280px',
              backgroundColor: 'var(--theme-card-bg, #ffffff)',
              borderRadius: '0.625rem',
              border: '1px solid var(--theme-border, #e2e8f0)',
              boxShadow: '0 10px 25px rgba(0, 0, 0, 0.15)',
              padding: '0.875rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase', color: 'var(--theme-text-muted)' }}>
                  Target Pacing ({currentBook})
                </span>
                <button
                  type="button"
                  onClick={() => setShowTargetPopover(false)}
                  style={{ background: 'none', border: 'none', color: 'var(--theme-text-muted)', cursor: 'pointer' }}
                >
                  <X size={14} />
                </button>
              </div>

              {countdownStats.hasTargetDate ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', fontSize: '0.8125rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--theme-text-muted)' }}>Target Deadline:</span>
                    <strong style={{ color: 'var(--theme-text)' }}>{countdownStats.formattedTarget}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--theme-text-muted)' }}>Status:</span>
                    <strong style={{ color: countdownStats.isPast ? '#e11d48' : '#10b981' }}>
                      {countdownStats.isPast ? `${countdownStats.daysOverdue} days overdue` : `${countdownStats.daysRemaining} days left`}
                    </strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--theme-text-muted)' }}>Required Pace:</span>
                    <strong style={{ color: '#0284c7' }}>{countdownStats.requiredDailyPace} verses/day</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--theme-text-muted)' }}>Completed:</span>
                    <span>{countdownStats.completed} / {countdownStats.total} ({countdownStats.percentDone}%)</span>
                  </div>
                </div>
              ) : (
                <div style={{ fontSize: '0.75rem', color: 'var(--theme-text-muted)' }}>
                  Set a target completion date in Settings to calculate daily pacing.
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Controls: Clean Font Zoomers */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.2rem' }}>
            <button
              type="button"
              onClick={() => setFontSize((s) => Math.max(16, s - 2))}
              style={{
                padding: '0.3rem 0.5rem',
                borderRadius: '0.25rem',
                border: '1px solid var(--theme-border)',
                background: 'var(--theme-box-bg)',
                color: 'var(--theme-text)',
                fontSize: '0.75rem',
                fontWeight: 700,
                cursor: 'pointer'
              }}
              title="Smaller Kannada text"
            >
              A⁻
            </button>
            <span style={{ fontSize: '0.75rem', color: 'var(--theme-text-muted)', minWidth: '22px', textAlign: 'center' }}>
              {fontSize}
            </span>
            <button
              type="button"
              onClick={() => setFontSize((s) => Math.min(28, s + 2))}
              style={{
                padding: '0.3rem 0.5rem',
                borderRadius: '0.25rem',
                border: '1px solid var(--theme-border)',
                background: 'var(--theme-box-bg)',
                color: 'var(--theme-text)',
                fontSize: '0.75rem',
                fontWeight: 700,
                cursor: 'pointer'
              }}
              title="Larger Kannada text"
            >
              A⁺
            </button>
          </div>
        </div>
      </div>

      {/* ── Top Status Banners (TVD-06 Parity with Desktop FocusModeCard) ── */}
      {isFinalized && (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0.75rem 1.25rem',
          backgroundColor: 'rgba(16, 185, 129, 0.12)',
          border: '1px solid rgba(16, 185, 129, 0.3)',
          borderRadius: '0.625rem',
          color: 'var(--theme-text)',
          fontSize: '0.8125rem',
          flexWrap: 'wrap',
          gap: '0.75rem'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
            <Lock size={18} color="#10b981" />
            <span>
              <b>This verse is finalized and published.</b> Further edits are locked.
            </span>
          </div>
          {renderFinalizedActions()}
        </div>
      )}

      {!verse.isReferenceOnly && isDraftMissing && (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0.85rem 1.25rem',
          backgroundColor: 'rgba(245, 158, 11, 0.1)',
          border: '1px solid rgba(217, 119, 6, 0.35)',
          borderRadius: '0.625rem',
          color: 'var(--theme-text)',
          fontSize: '0.8125rem',
          flexWrap: 'wrap',
          gap: '0.75rem'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', flex: 1, minWidth: '240px' }}>
            <BookOpen size={18} color="#d97706" style={{ flexShrink: 0 }} />
            <span>
              <b>Pending Drafter Upload:</b> <b>{verse.verse}</b> has not been uploaded by the drafter yet. Canonical KJV and Greek references are aligned to this exact verse slot; review and sign-off will unlock once this verse is drafted and uploaded.
            </span>
          </div>
          <span style={{
            fontSize: '0.6875rem',
            fontWeight: 700,
            padding: '0.2rem 0.55rem',
            borderRadius: '0.25rem',
            backgroundColor: '#fef3c7',
            color: '#92400e',
            flexShrink: 0
          }}>
            Not Yet Drafted
          </span>
        </div>
      )}

      {verse.isReferenceOnly && (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0.85rem 1.25rem',
          backgroundColor: 'rgba(37, 99, 235, 0.08)',
          border: '1px solid rgba(37, 99, 235, 0.25)',
          borderRadius: '0.625rem',
          color: 'var(--theme-text)',
          fontSize: '0.8125rem',
          boxShadow: '0 1px 2px rgba(37, 99, 235, 0.05)',
          flexWrap: 'wrap',
          gap: '0.75rem'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', flex: 1, minWidth: '240px' }}>
            <BookOpen size={18} color="#3b82f6" style={{ flexShrink: 0 }} />
            <span>
              <b>Reference &amp; Study Mode:</b> Authentic Canonical KJV text and Strong's Concordance are active for study. Translation workspace setup for <b>{currentBook}</b> can be configured from Settings.
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {onNavigateTab && (
              <button
                type="button"
                onClick={() => onNavigateTab('settings' as ActiveTab)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  padding: '0.35rem 0.75rem',
                  background: 'var(--theme-card-bg, #ffffff)',
                  color: 'var(--theme-text, #2563eb)',
                  border: '1px solid var(--theme-border, #bfdbfe)',
                  borderRadius: '0.375rem',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'all 0.15s ease'
                }}
                title="Open Settings to initialize book or configure target dates"
              >
                <Sliders size={13} />
                <span>Configure in Settings</span>
              </button>
            )}
            <span style={{
              fontSize: '0.6875rem',
              fontWeight: 700,
              padding: '0.2rem 0.55rem',
              borderRadius: '0.25rem',
              backgroundColor: '#dbeafe',
              color: '#1d4ed8',
              flexShrink: 0
            }}>
              Reference Only
            </span>
          </div>
        </div>
      )}

      {/* ── 2. Horizontal Role Tabs Bar (Parity with Desktop FocusModeCard) ── */}
      <nav className="focus-role-tabs-bar" aria-label="Reviewer roles">
        <span className="focus-role-tabs-label">
          {userRoles.length > 1 ? 'YOUR ROLES:' : 'ROLE MODE:'}
        </span>
        <div className="focus-role-tabs-list">
          {(userRoles.length > 0 ? userRoles : [activeRole]).map((roleName) => {
            const isActive = activeRole.toLowerCase() === roleName.toLowerCase();
            const confirmInfo = getRoleConfirmInfo(roleName, approvals, verse.confirms);
            const low = roleName.toLowerCase();
            let roleThemeClass = '';
            if (low.includes('comm')) roleThemeClass = 'committee';
            else if (low.includes('final')) roleThemeClass = 'final';
            else if (low.includes('draft')) roleThemeClass = 'drafter';

            return (
              <button
                key={roleName}
                type="button"
                className={`focus-role-tab ${isActive ? `active ${roleThemeClass}` : ''}`}
                onClick={() => handleRoleTabClick(roleName)}
                title={userRoles.length > 1 ? `Switch active review mode to ${roleName}` : `Active role: ${roleName}`}
              >
                <span className="role-tab-icon">{getRoleIcon(roleName)}</span>
                <span>{roleName}</span>
                <span className={`role-tab-badge ${confirmInfo.isConfirmed ? 'confirmed' : 'pending'}`}>
                  {confirmInfo.isConfirmed ? '✓ Approved' : 'Pending'}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* ── 3. Balanced 2-Column Base Reading Comparison Split ── */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: '1fr 1fr',
        gap: '0.875rem'
      }}>
        {/* Left Column: Kannada Proposed Scripture + KJV Reference */}
        <div style={{
          padding: '1rem',
          backgroundColor: 'var(--theme-card-bg, #ffffff)',
          borderRadius: '0.625rem',
          border: '1px solid var(--theme-border, #e2e8f0)',
          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.04)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.875rem'
        }}>
          {/* Proposed Reading with Drafter Colors */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.35rem' }}>
              <span style={{ fontSize: '0.6875rem', fontWeight: 800, color: '#0284c7', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                📖 Proposed Reading (Kannada)
              </span>
              <button
                type="button"
                onClick={handleCopyKannada}
                style={{
                  background: 'none',
                  border: 'none',
                  color: copiedKannada ? '#059669' : 'var(--theme-text-muted)',
                  cursor: 'pointer',
                  fontSize: '0.6875rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.2rem'
                }}
              >
                {copiedKannada ? <Check size={12} /> : <Copy size={12} />}
                <span>{copiedKannada ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            {/* Preserved HTML Highlights */}
            {verse.proposedHtml ? (
              <div
                className="kannada-reading proposed-kannada"
                lang="kn"
                style={{
                  fontFamily: 'Noto Sans Kannada, sans-serif',
                  fontSize: `${fontSize}px`,
                  lineHeight: 1.7,
                  color: 'var(--theme-text)',
                  minHeight: '80px',
                  wordBreak: 'break-word'
                }}
                dangerouslySetInnerHTML={{ __html: trimReadingHtml(verse.proposedHtml) }}
              />
            ) : (
              <div style={{
                fontFamily: 'Noto Sans Kannada, sans-serif',
                fontSize: `${fontSize}px`,
                lineHeight: 1.7,
                color: 'var(--theme-text)',
                minHeight: '80px',
                wordBreak: 'break-word'
              }}>
                {verse.proposed || (
                  <span style={{ color: 'var(--theme-text-muted)', fontStyle: 'italic' }}>
                    {isDraftMissing
                      ? `Pending Drafter Upload: ${verse.verse} has not been uploaded by the drafter yet.`
                      : 'No proposed Kannada draft entered yet.'}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Base Reference (KJV English vs Old Kannada KJV — TVD-03) */}
          <div style={{ borderTop: '1px solid var(--theme-border, #e2e8f0)', paddingTop: '0.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.35rem', gap: '0.4rem', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.6875rem', fontWeight: 800, color: 'var(--theme-text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  BASE REFERENCE
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                  <button
                    type="button"
                    onClick={() => setReferenceTab('kjv')}
                    style={{
                      fontSize: '0.6875rem',
                      fontWeight: 700,
                      padding: '0.125rem 0.375rem',
                      borderRadius: '0.25rem',
                      border: referenceTab === 'kjv' || !verse.oldReading ? '1px solid #3b82f6' : '1px solid var(--theme-border, #e2e8f0)',
                      backgroundColor: referenceTab === 'kjv' || !verse.oldReading ? 'rgba(59, 130, 246, 0.15)' : 'transparent',
                      color: referenceTab === 'kjv' || !verse.oldReading ? '#3b82f6' : 'var(--theme-text-muted)',
                      cursor: 'pointer'
                    }}
                    title="Source King James Version (English)"
                  >
                    📖 KJV
                  </button>

                  {verse.oldReading && (
                    <button
                      type="button"
                      onClick={() => setReferenceTab('oldKannada')}
                      style={{
                        fontSize: '0.6875rem',
                        fontWeight: 700,
                        padding: '0.125rem 0.375rem',
                        borderRadius: '0.25rem',
                        border: referenceTab === 'oldKannada' ? '1px solid #8b5cf6' : '1px solid var(--theme-border, #e2e8f0)',
                        backgroundColor: referenceTab === 'oldKannada' ? 'rgba(139, 92, 246, 0.15)' : 'transparent',
                        color: referenceTab === 'oldKannada' ? '#8b5cf6' : 'var(--theme-text-muted)',
                        cursor: 'pointer'
                      }}
                      title="Historical Old Kannada (KJV) reading"
                    >
                      📜 Old Kannada
                    </button>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={handleCopyKjv}
                style={{
                  background: 'none',
                  border: 'none',
                  color: copiedKjv ? '#059669' : 'var(--theme-text-muted)',
                  cursor: 'pointer',
                  fontSize: '0.6875rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.2rem'
                }}
              >
                {copiedKjv ? <Check size={12} /> : <Copy size={12} />}
                <span>{copiedKjv ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            {referenceTab === 'oldKannada' && verse.oldReading ? (
              <div
                lang="kn"
                style={{
                  fontFamily: 'Noto Sans Kannada, sans-serif',
                  fontSize: '0.875rem',
                  lineHeight: 1.55,
                  color: 'var(--theme-text)'
                }}
              >
                {trimReadingText(verse.oldReading)}
              </div>
            ) : (
              <div style={{
                fontSize: '0.875rem',
                lineHeight: 1.5,
                color: 'var(--theme-text)',
                fontStyle: 'italic'
              }}>
                {trimReadingText(kjvText || (verse.oldReading && !/[\u0C80-\u0CFF]/.test(verse.oldReading) ? verse.oldReading : 'Loading KJV English verse…'))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Drafter Notes & Back-Translation Word-Pairs Rail */}
        <div style={{
          padding: '1rem',
          backgroundColor: 'var(--theme-card-bg, #ffffff)',
          borderRadius: '0.625rem',
          border: '1px solid var(--theme-border, #e2e8f0)',
          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.04)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.875rem'
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginBottom: '0.35rem' }}>
              <FileText size={15} color="#7c3aed" />
              <span style={{ fontSize: '0.6875rem', fontWeight: 800, color: '#7c3aed', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Drafter Comments &amp; Back-Translation
              </span>
              {parsedCmt.wordPairs.length > 0 && (
                <span style={{ fontSize: '0.625rem', padding: '0.1rem 0.35rem', borderRadius: '9999px', backgroundColor: '#dbeafe', color: '#1e40af', fontWeight: 700 }}>
                  {parsedCmt.wordPairs.length} pairs
                </span>
              )}
            </div>

            {/* Back-Translation Word Pairs Horizontal Snap Rail with Preserved Colors */}
            {parsedCmt.wordPairs && parsedCmt.wordPairs.length > 0 ? (
              <div style={{ marginBottom: '0.625rem' }}>
                <div style={{ fontSize: '0.6875rem', color: 'var(--theme-text-muted)', marginBottom: '0.25rem' }}>
                  Back-Translation Word Pairs (Swipe ↔):
                </div>
                <div
                  style={{
                    display: 'flex',
                    gap: '0.5rem',
                    overflowX: 'auto',
                    paddingBottom: '0.35rem',
                    scrollSnapType: 'x mandatory',
                    WebkitOverflowScrolling: 'touch'
                  }}
                >
                  {parsedCmt.wordPairs.map((pair, idx) => (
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
                        flex: '0 0 auto',
                        minWidth: '140px',
                        maxWidth: '220px',
                        scrollSnapAlign: 'start',
                        padding: '0.5rem 0.65rem',
                        borderRadius: '0.375rem',
                        border: '1px solid var(--theme-border, #e2e8f0)',
                        backgroundColor: 'var(--theme-box-bg, #f8fafc)',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.2rem'
                      }}
                    >
                      {/* Preserve Drafter HTML Colors */}
                      {pair.kannadaHtml ? (
                        <div
                          lang="kn"
                          className="word-pair-kannada"
                          style={{
                            fontFamily: 'Noto Sans Kannada, sans-serif',
                            fontSize: '0.875rem',
                            fontWeight: 700,
                            lineHeight: 1.45,
                            whiteSpace: 'normal',
                            wordBreak: 'break-word'
                          }}
                          dangerouslySetInnerHTML={{ __html: pair.kannadaHtml }}
                        />
                      ) : (
                        <div style={{
                          fontFamily: 'Noto Sans Kannada, sans-serif',
                          fontSize: '0.875rem',
                          fontWeight: 700,
                          color: 'var(--theme-text)',
                          lineHeight: 1.45,
                          whiteSpace: 'normal',
                          wordBreak: 'break-word'
                        }}>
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
                        <div style={{
                          fontSize: '0.75rem',
                          color: 'var(--theme-text-muted)',
                          fontStyle: 'italic',
                          lineHeight: 1.35,
                          whiteSpace: 'normal',
                          wordBreak: 'break-word'
                        }}>
                          {pair.english}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {/* Drafter Investigation Notes with category colors & preserved color runs */}
            <div style={{
              fontSize: '0.8125rem',
              lineHeight: 1.55,
              color: 'var(--theme-text)',
              maxHeight: '160px',
              overflowY: 'auto'
            }}>
              {parsedCmt.notes && parsedCmt.notes.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                  {parsedCmt.notes.map((note, idx) => {
                    const accentColor =
                      note.type === 'variant' ? '#f59e0b' : note.type === 'grammar' ? '#3b82f6' : '#6366f1';
                    const pillBg =
                      note.type === 'variant'
                        ? 'rgba(245, 158, 11, 0.15)'
                        : note.type === 'grammar'
                        ? 'rgba(59, 130, 246, 0.15)'
                        : 'rgba(99, 102, 241, 0.15)';
                    return (
                      <div
                        key={idx}
                        style={{
                          padding: '0.45rem 0.65rem',
                          background: 'var(--theme-box-bg)',
                          borderRadius: '0.375rem',
                          border: '1px solid var(--theme-border, #e2e8f0)',
                          borderLeft: `3px solid ${accentColor}`,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.25rem'
                        }}
                      >
                        <span
                          style={{
                            alignSelf: 'flex-start',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.25rem',
                            padding: '0.08rem 0.4rem',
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
                          <span dangerouslySetInnerHTML={{ __html: note.html }} />
                        ) : (
                          <span>{note.text}</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : !parsedCmt.wordPairs.length && (
                verse.drafterCmtHtml ? (
                  <div dangerouslySetInnerHTML={{ __html: trimReadingHtml(verse.drafterCmtHtml) }} />
                ) : (
                  <span style={{ color: 'var(--theme-text-muted)', fontStyle: 'italic' }}>
                    {verse.drafterCmt || 'No investigation notes recorded for this verse.'}
                  </span>
                )
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ── 4. Team Deliberations Summary Header & 2x2 Grid of 4 Review Discipline Cards ── */}
      <div>
        {/* Team Deliberations Hub Header (TVD-08) */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            padding: '0.625rem 0.875rem',
            backgroundColor: 'var(--theme-box-bg, #f8fafc)',
            borderRadius: '0.625rem',
            border: '1px solid var(--theme-border, #e2e8f0)',
            marginBottom: '0.75rem',
            flexWrap: 'wrap'
          }}
        >
          {/* Left: Icon + Title + Active Contributors */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: '1.65rem',
                  height: '1.65rem',
                  borderRadius: '0.375rem',
                  backgroundColor: 'rgba(59, 130, 246, 0.15)',
                  color: '#3b82f6'
                }}
              >
                <Users size={14} />
              </div>
              <span style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--theme-text)' }}>
                Team Deliberations
              </span>
            </div>

            {deliberationStats.contributors.length > 0 ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.6875rem', color: 'var(--theme-text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Active:
                </span>
                <div style={{ display: 'flex', alignItems: 'center' }}>
                  {deliberationStats.contributors.map((c, i) => (
                    <div
                      key={`${c.name}-${i}`}
                      title={`${c.name} (${c.role})`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: '1.45rem',
                        height: '1.45rem',
                        borderRadius: '9999px',
                        backgroundColor: '#3b82f6',
                        color: '#ffffff',
                        fontSize: '0.5625rem',
                        fontWeight: 700,
                        border: '2px solid var(--theme-box-bg, #f8fafc)',
                        marginLeft: i > 0 ? '-0.3rem' : '0',
                        boxShadow: '0 1px 2px rgba(0,0,0,0.08)'
                      }}
                    >
                      {getSmartInitials(c.name)}
                    </div>
                  ))}
                </div>
                <span style={{ fontSize: '0.75rem', color: 'var(--theme-text-muted)', fontWeight: 500 }}>
                  {deliberationStats.contributors.map((c) => c.name).join(', ')}
                </span>
              </div>
            ) : (
              <span style={{ fontSize: '0.75rem', color: '#94a3b8', fontStyle: 'italic' }}>
                No notes recorded yet
              </span>
            )}
          </div>

          {/* Right: Total Notes + Reviewers Approved */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3rem',
                fontSize: '0.6875rem',
                fontWeight: 600,
                padding: '0.2rem 0.5rem',
                borderRadius: '9999px',
                backgroundColor: deliberationStats.totalComments > 0 ? 'rgba(2, 132, 199, 0.12)' : 'var(--theme-card-bg, #ffffff)',
                color: deliberationStats.totalComments > 0 ? '#0284c7' : 'var(--theme-text-muted)',
                border: `1px solid ${deliberationStats.totalComments > 0 ? 'rgba(2, 132, 199, 0.25)' : 'var(--theme-border, #e2e8f0)'}`
              }}
            >
              <MessageSquare size={12} />
              <span>{deliberationStats.totalComments} {deliberationStats.totalComments === 1 ? 'Note' : 'Notes'}</span>
            </span>

            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3rem',
                fontSize: '0.6875rem',
                fontWeight: 600,
                padding: '0.2rem 0.5rem',
                borderRadius: '9999px',
                backgroundColor: deliberationStats.reviewerDisciplinesConfirmed === 4
                  ? 'rgba(16, 185, 129, 0.12)'
                  : deliberationStats.reviewerDisciplinesConfirmed > 0
                  ? 'rgba(245, 158, 11, 0.12)'
                  : 'var(--theme-card-bg, #ffffff)',
                color: deliberationStats.reviewerDisciplinesConfirmed === 4
                  ? '#10b981'
                  : deliberationStats.reviewerDisciplinesConfirmed > 0
                  ? '#d97706'
                  : 'var(--theme-text-muted)',
                border: `1px solid ${deliberationStats.reviewerDisciplinesConfirmed === 4
                  ? 'rgba(16, 185, 129, 0.25)'
                  : deliberationStats.reviewerDisciplinesConfirmed > 0
                  ? 'rgba(245, 158, 11, 0.25)'
                  : 'var(--theme-border, #e2e8f0)'}`
              }}
            >
              {deliberationStats.reviewerDisciplinesConfirmed === 4 ? <CheckCircle2 size={12} /> : <Clock size={12} />}
              <span>{deliberationStats.reviewerDisciplinesConfirmed} of 4 Reviewers Approved</span>
            </span>
          </div>
        </div>

        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 0.25rem 0.45rem 0.25rem',
          flexWrap: 'wrap',
          gap: '0.35rem'
        }}>
          <span style={{ fontSize: '0.6875rem', fontWeight: 800, color: 'var(--theme-text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            4-Discipline Team Review Matrix
          </span>
          <span style={{ fontSize: '0.6875rem', color: 'var(--theme-text-muted)', fontWeight: 600 }}>
            Active Role: <strong style={{ color: 'var(--theme-accent, #0284c7)' }}>{activeRole}</strong> · Other disciplines read-only
          </span>
        </div>

        <div style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '0.875rem'
        }}>
          {disciplinesConfig.map((item) => {
            const comments = getCommentsForRole(item.key);
            const isConfirmed = item.confirmed === 'Y';
            const isSubmittingThis = submittingDiscipline === item.key;

            return (
              <div
                key={item.key}
                style={{
                  backgroundColor: 'var(--theme-card-bg, #ffffff)',
                  borderRadius: '0.625rem',
                  border: isConfirmed ? '1px solid #10b981' : '1px solid var(--theme-border, #e2e8f0)',
                  boxShadow: '0 1px 3px rgba(0, 0, 0, 0.04)',
                  padding: '0.875rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.625rem'
                }}
              >
                {/* Discipline Header */}
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.4rem' }}>
                    <span style={{ fontSize: '1rem', lineHeight: 1.2 }}>{item.icon}</span>
                    <div>
                      <div style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--theme-text)' }}>
                        {item.title}
                      </div>
                      {renderMemberChips(item.approvedMembers, item.pendingMembers, item.roleName)}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    <span style={{
                      fontSize: '0.625rem',
                      fontWeight: 700,
                      padding: '0.12rem 0.4rem',
                      borderRadius: '9999px',
                      backgroundColor: item.isAssigned ? 'rgba(37, 99, 235, 0.14)' : 'rgba(100, 116, 139, 0.12)',
                      color: item.isAssigned ? '#3b82f6' : 'var(--theme-text-muted)',
                      border: `1px solid ${item.isAssigned ? 'rgba(59, 130, 246, 0.3)' : 'var(--theme-border, #e2e8f0)'}`
                    }}>
                      {item.isAssigned ? 'Your Role' : 'Observer'}
                    </span>
                    <span style={{
                      fontSize: '0.6875rem',
                      fontWeight: 700,
                      padding: '0.15rem 0.45rem',
                      borderRadius: '9999px',
                      backgroundColor: isConfirmed ? 'rgba(16, 185, 129, 0.15)' : 'rgba(245, 158, 11, 0.15)',
                      color: isConfirmed ? '#10b981' : '#d97706'
                    }}>
                      {isConfirmed ? '✓ Approved' : '⏳ Pending'}
                    </span>

                    <button
                      type="button"
                      onClick={() => setPopoutDiscipline(item.key)}
                      title="Expand deliberation history"
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'var(--theme-text-muted)',
                        cursor: 'pointer',
                        padding: '0.2rem',
                        display: 'flex',
                        alignItems: 'center'
                      }}
                    >
                      <Maximize2 size={13} />
                    </button>
                  </div>
                </div>

                {/* Deliberation Comments List (Auto-capped 110px) */}
                <div style={{
                  maxHeight: '110px',
                  overflowY: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.35rem',
                  padding: '0.25rem 0'
                }}>
                  {comments.length === 0 ? (
                    <div style={{
                      fontSize: '0.75rem',
                      color: 'var(--theme-text-muted)',
                      fontStyle: 'italic',
                      padding: '0.5rem 0',
                      textAlign: 'center'
                    }}>
                      No observations recorded yet.
                    </div>
                  ) : (
                    comments.map((cmt) => (
                      <div
                        key={cmt.id}
                        style={{
                          padding: '0.35rem 0.5rem',
                          backgroundColor: 'var(--theme-box-bg, #f8fafc)',
                          borderRadius: '0.375rem',
                          border: '1px solid var(--theme-border, #e2e8f0)',
                          fontSize: '0.75rem'
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem', marginBottom: '0.15rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                            <strong style={{ color: 'var(--theme-text)', fontSize: '0.6875rem' }}>{cmt.authorName}</strong>
                            {cmt.isApproval && (
                              <span style={{ fontSize: '0.625rem', fontWeight: 700, padding: '0.05rem 0.3rem', borderRadius: '0.25rem', backgroundColor: '#dcfce7', color: '#166534', border: '1px solid #86efac' }}>
                                ✓ Approved (Y)
                              </span>
                            )}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                            <span style={{ fontSize: '0.625rem', color: 'var(--theme-text-muted)' }}>{cmt.timeAgo || cmt.timestamp}</span>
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
                                  padding: 0,
                                  display: 'inline-flex',
                                  alignItems: 'center'
                                }}
                              >
                                <Trash2 size={11} />
                              </button>
                            )}
                          </div>
                        </div>
                        <div style={{ color: 'var(--theme-text)', lineHeight: 1.35 }}>{cmt.text}</div>
                      </div>
                    ))
                  )}
                </div>

                {/* STRICT ROLE SECURITY: Comment composer and Confirm button ONLY shown for assigned scholar when draft exists */}
                {item.isAssigned && canEditWorkspace ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', marginTop: 'auto' }}>
                    <div style={{ display: 'flex', gap: '0.35rem' }}>
                      <input
                        type="text"
                        value={draftComments[item.key] || ''}
                        onChange={(e) => setDraftComments((prev) => ({ ...prev, [item.key]: e.target.value }))}
                        placeholder={`Add ${item.title} observation…`}
                        style={{
                          flex: 1,
                          padding: '0.35rem 0.6rem',
                          fontSize: '0.75rem',
                          border: '1px solid var(--theme-border, #cbd5e1)',
                          borderRadius: '0.375rem',
                          backgroundColor: 'var(--theme-input-bg, #ffffff)',
                          color: 'var(--theme-text)'
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSendDisciplineComment(item.key, item.roleName);
                          }
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => handleSendDisciplineComment(item.key, item.roleName)}
                        disabled={!draftComments[item.key]?.trim() || isSubmittingThis}
                        style={{
                          padding: '0.35rem 0.6rem',
                          backgroundColor: '#0284c7',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: '0.375rem',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          cursor: draftComments[item.key]?.trim() ? 'pointer' : 'default',
                          opacity: draftComments[item.key]?.trim() ? 1 : 0.6
                        }}
                      >
                        <Send size={12} />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleConfirmDiscipline(item.key, item.roleName)}
                      disabled={isSubmittingThis || isConfirmed}
                      style={{
                        width: '100%',
                        padding: '0.4rem',
                        backgroundColor: isConfirmed ? '#10b981' : '#0f172a',
                        color: '#ffffff',
                        border: 'none',
                        borderRadius: '0.375rem',
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        cursor: (isSubmittingThis || isConfirmed) ? 'default' : 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.3rem'
                      }}
                    >
                      <CheckCircle2 size={13} />
                      <span>{isConfirmed ? 'Approved ✓' : `Confirm ${item.title}`}</span>
                    </button>
                  </div>
                ) : (
                  <div
                    style={{
                      padding: '0.4rem 0.5rem',
                      backgroundColor: 'var(--theme-box-bg, #f8fafc)',
                      borderRadius: '0.375rem',
                      fontSize: '0.6875rem',
                      color: 'var(--theme-text-muted)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      border: '1px solid var(--theme-border, #e2e8f0)',
                      marginTop: 'auto'
                    }}
                  >
                    <Lock size={12} color="#64748b" />
                    <span>
                      {isFinalized
                        ? 'Finalized & Locked: Reviews and comments are locked.'
                        : !isFocusEditable
                        ? 'Read-only observation mode for your role.'
                        : !canEditWorkspace
                        ? (isDraftMissing ? 'Pending Drafter Upload.' : 'Reference Mode: Read-only.')
                        : `Read-only deliberation. Assigned to ${[...item.approvedMembers, ...item.pendingMembers].join(', ') || item.roleName}.`}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* ── 5. Committee Consensus & Deliberation (Role-Gated) ── */}
      {(isUserAssignedToCommittee() || verse.status === 'Awaiting Committee' || verse.status === 'Needs Final' || verse.status === 'Done' || (verse.comments && verse.comments.some((c) => matchesCommentDiscipline(c, 'comm')))) && (
        <div
          style={{
            backgroundColor: 'var(--theme-card-bg, #ffffff)',
            borderRadius: '0.625rem',
            border: Boolean(verse.confirms?.comm || approvals.comm?.isFullyApproved) ? '1px solid #9333ea' : '1px solid var(--theme-border, #e2e8f0)',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.04)',
            padding: '1rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.45rem' }}>
              <Users size={18} color="#9333ea" style={{ marginTop: '0.12rem' }} />
              <div>
                <strong style={{ fontSize: '0.875rem', color: 'var(--theme-text)' }}>
                  Committee Deliberation &amp; Consensus
                </strong>
                {renderMemberChips(
                  approvals.comm?.approvedMembers || [],
                  approvals.comm?.pendingMembers || [],
                  'Committee assigned in Config'
                )}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <span
                style={{
                  fontSize: '0.6875rem',
                  fontWeight: 700,
                  padding: '0.15rem 0.5rem',
                  borderRadius: '9999px',
                  backgroundColor: Boolean(verse.confirms?.comm || approvals.comm?.isFullyApproved) ? 'rgba(147, 51, 234, 0.15)' : 'rgba(245, 158, 11, 0.15)',
                  color: Boolean(verse.confirms?.comm || approvals.comm?.isFullyApproved) ? '#9333ea' : '#d97706'
                }}
              >
                {Boolean(verse.confirms?.comm || approvals.comm?.isFullyApproved) ? '✓ Committee Approved' : '⏳ Committee Pending'}
              </span>
              <button
                type="button"
                onClick={() => setPopoutDiscipline('comm')}
                title="Expand committee deliberation history"
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--theme-text-muted)',
                  cursor: 'pointer',
                  padding: '0.2rem',
                  display: 'flex',
                  alignItems: 'center'
                }}
              >
                <Maximize2 size={14} />
              </button>
            </div>
          </div>

          {/* Committee Deliberation Comments */}
          {verse.comments && verse.comments.filter((c) => matchesCommentDiscipline(c, 'comm')).length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              {verse.comments.filter((c) => matchesCommentDiscipline(c, 'comm')).map((cmt) => (
                <div
                  key={cmt.id}
                  style={{
                    padding: '0.4rem 0.6rem',
                    backgroundColor: 'var(--theme-box-bg, #f8fafc)',
                    borderRadius: '0.375rem',
                    border: '1px solid var(--theme-border, #e2e8f0)',
                    fontSize: '0.75rem'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem', marginBottom: '0.15rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                      <strong style={{ color: 'var(--theme-text)' }}>{cmt.authorName}</strong>
                      {cmt.isApproval && (
                        <span style={{ fontSize: '0.625rem', fontWeight: 700, padding: '0.05rem 0.3rem', borderRadius: '0.25rem', backgroundColor: '#dcfce7', color: '#166534', border: '1px solid #86efac' }}>
                          ✓ Approved (Y)
                        </span>
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                      <span style={{ fontSize: '0.625rem', color: 'var(--theme-text-muted)' }}>{cmt.timeAgo || cmt.timestamp}</span>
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
                            padding: 0,
                            display: 'inline-flex',
                            alignItems: 'center'
                          }}
                        >
                          <Trash2 size={11} />
                        </button>
                      )}
                    </div>
                  </div>
                  <div style={{ color: 'var(--theme-text)', lineHeight: 1.35 }}>{cmt.text}</div>
                </div>
              ))}
            </div>
          )}

          {/* Conclusion Text Area & Actions */}
          {isUserAssignedToCommittee() && canEditWorkspace ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <textarea
                value={commConclusionText}
                onChange={(e) => setCommConclusionText(e.target.value)}
                placeholder="Add a committee deliberation note or consensus conclusion…"
                rows={2}
                style={{
                  width: '100%',
                  padding: '0.45rem 0.65rem',
                  fontSize: '0.8125rem',
                  border: '1px solid var(--theme-border, #cbd5e1)',
                  borderRadius: '0.375rem',
                  backgroundColor: 'var(--theme-input-bg, #ffffff)',
                  color: 'var(--theme-text)',
                  resize: 'vertical',
                  boxSizing: 'border-box'
                }}
              />
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={handleSendCommitteeComment}
                  disabled={!commConclusionText.trim() || isSubmittingComm}
                  style={{
                    padding: '0.45rem 0.85rem',
                    backgroundColor: '#0284c7',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '0.375rem',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    cursor: commConclusionText.trim() && !isSubmittingComm ? 'pointer' : 'default',
                    opacity: commConclusionText.trim() && !isSubmittingComm ? 1 : 0.55,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem'
                  }}
                  title="Post deliberation note without confirming"
                >
                  <Send size={13} />
                  <span>Send</span>
                </button>
                <button
                  type="button"
                  onClick={handleConfirmCommittee}
                  disabled={isSubmittingComm}
                  style={{
                    padding: '0.45rem 1rem',
                    backgroundColor: '#9333ea',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '0.375rem',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    cursor: isSubmittingComm ? 'wait' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem'
                  }}
                >
                  <CheckCircle2 size={14} />
                  <span>Confirm Committee Consensus</span>
                </button>
              </div>
            </div>
          ) : (
            <div
              style={{
                padding: '0.45rem 0.65rem',
                backgroundColor: 'var(--theme-box-bg, #f8fafc)',
                borderRadius: '0.375rem',
                fontSize: '0.75rem',
                color: 'var(--theme-text-muted)',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                border: '1px solid var(--theme-border, #e2e8f0)'
              }}
            >
              <Lock size={12} color="#64748b" />
              <span>
                {isFinalized
                  ? 'Finalized & Locked: Committee deliberation and edits are locked.'
                  : !isFocusEditable
                  ? 'Read-only observation mode for your role.'
                  : 'Read-only committee deliberation. Only assigned Committee members can confirm consensus.'}
              </span>
            </div>
          )}
        </div>
      )}

      {/* ── 6. Final Editor Sign-off (Role-Gated) ── */}
      {(isUserAssignedToFinalEditor() || verse.status === 'Needs Final' || verse.status === 'Done' || !!verse.finalReading) && (
        <div
          style={{
            backgroundColor: 'var(--theme-card-bg, #ffffff)',
            borderRadius: '0.625rem',
            border: Boolean(verse.confirms?.final) ? '1px solid #10b981' : '1px solid #be123c',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.04)',
            padding: '1rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <CheckCheck size={18} color="#be123c" />
              <div>
                <strong style={{ fontSize: '0.875rem', color: 'var(--theme-text)' }}>
                  Final Editor Sign-Off
                </strong>
                <span style={{ display: 'block', fontSize: '0.6875rem', color: 'var(--theme-text-muted)' }}>
                  Published canonical reading for {verse.verse}
                </span>
              </div>
            </div>

            <span
              style={{
                fontSize: '0.6875rem',
                fontWeight: 700,
                padding: '0.15rem 0.5rem',
                borderRadius: '9999px',
                backgroundColor: Boolean(verse.confirms?.final) ? 'rgba(16, 185, 129, 0.15)' : 'rgba(190, 18, 60, 0.15)',
                color: Boolean(verse.confirms?.final) ? '#10b981' : '#be123c'
              }}
            >
              {Boolean(verse.confirms?.final) ? '✓ Final Signed Off' : '⏳ Awaiting Final Sign-Off'}
            </span>
          </div>

          {/* Final Reading Editor */}
          {isUserAssignedToFinalEditor() && canEditWorkspace && !Boolean(verse.confirms?.final || verse.status === 'Done') ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              {/* 4-Point Editorial Pre-Flight Guidelines */}
              <div
                style={{
                  backgroundColor: 'var(--theme-box-bg, #f8fafc)',
                  border: '1px solid var(--theme-border, #e2e8f0)',
                  borderRadius: '0.5rem',
                  padding: '0.65rem 0.85rem'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.45rem', flexWrap: 'wrap', gap: '0.35rem' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.75rem', fontWeight: 800, color: 'var(--theme-text)' }}>
                    <ShieldCheck size={15} color="#059669" />
                    <span>EDITORIAL PRE-FLIGHT GUIDELINES</span>
                  </span>
                  <span style={{ fontSize: '0.6875rem', color: 'var(--theme-text-muted)', fontStyle: 'italic' }}>
                    {Object.values(checklist).filter(Boolean).length}/4 checked · Non-blocking
                  </span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.75rem', color: 'var(--theme-text)', cursor: 'pointer' }}>
                    <input type="checkbox" checked={checklist.fidelity} onChange={(e) => setChecklist({ ...checklist, fidelity: e.target.checked })} />
                    <span>KJV 1611 Fidelity Verified</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.75rem', color: 'var(--theme-text)', cursor: 'pointer' }}>
                    <input type="checkbox" checked={checklist.register} onChange={(e) => setChecklist({ ...checklist, register: e.target.checked })} />
                    <span>Kannada Register &amp; Syntax Checked</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.75rem', color: 'var(--theme-text)', cursor: 'pointer' }}>
                    <input type="checkbox" checked={checklist.theology} onChange={(e) => setChecklist({ ...checklist, theology: e.target.checked })} />
                    <span>Theological Terminology Aligned</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.75rem', color: 'var(--theme-text)', cursor: 'pointer' }}>
                    <input type="checkbox" checked={checklist.ortho} onChange={(e) => setChecklist({ ...checklist, ortho: e.target.checked })} />
                    <span>Standard Orthography &amp; Punctuation</span>
                  </label>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  onClick={() => setFinalReadingText(verse.proposed || '')}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#0284c7',
                    fontSize: '0.6875rem',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  Adopt Drafter Proposed Text ↵
                </button>
              </div>

              <textarea
                value={finalReadingText}
                onChange={(e) => setFinalReadingText(e.target.value)}
                placeholder="Enter final canonical Kannada text…"
                rows={3}
                style={{
                  width: '100%',
                  padding: '0.5rem 0.65rem',
                  fontSize: '0.9375rem',
                  fontFamily: 'Noto Sans Kannada, sans-serif',
                  lineHeight: 1.6,
                  border: '1px solid var(--theme-border, #cbd5e1)',
                  borderRadius: '0.375rem',
                  backgroundColor: 'var(--theme-input-bg, #ffffff)',
                  color: 'var(--theme-text)',
                  resize: 'vertical',
                  boxSizing: 'border-box'
                }}
              />

              <button
                type="button"
                onClick={handleConfirmFinal}
                disabled={isSubmittingFinal}
                style={{
                  alignSelf: 'flex-end',
                  padding: '0.45rem 1rem',
                  backgroundColor: '#be123c',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '0.375rem',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem'
                }}
              >
                <CheckCircle2 size={14} />
                <span>Sign Off &amp; Lock Verse</span>
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <div
                style={{
                  padding: '0.65rem 0.85rem',
                  backgroundColor: 'var(--theme-box-bg, #f8fafc)',
                  borderRadius: '0.375rem',
                  fontSize: '0.875rem',
                  fontFamily: 'Noto Sans Kannada, sans-serif',
                  lineHeight: 1.6,
                  color: 'var(--theme-text)',
                  border: '1px solid var(--theme-border, #e2e8f0)'
                }}
              >
                {verse.finalReading || <em style={{ color: 'var(--theme-text-muted)' }}>Final reading has not yet been submitted by Final Editor.</em>}
              </div>
              {Boolean(verse.confirms?.final || verse.status === 'Done') && renderFinalizedActions()}
            </div>
          )}
        </div>
      )}

      {/* ── WhatsApp Alert Banner (TVD-07) ── */}
      {!verse.isReferenceOnly && (
        <button type="button" className="whatsapp-link" onClick={() => onOpenWhatsApp(verse)}>
          <span className="whatsapp-mark" style={{ backgroundColor: '#25D366', color: '#ffffff' }}>↗</span>
          <span>
            <b>Send WhatsApp Alert</b>
          </span>
          <ArrowUpRight size={18} />
        </button>
      )}

      {/* ── 5. Sticky Tablet Bottom Action Dock ── */}
      <div style={{
        position: 'fixed',
        bottom: 0,
        left: 'var(--sidebar-width, 64px)',
        right: 0,
        zIndex: 40,
        padding: '0.5rem 1.25rem',
        backgroundColor: 'var(--theme-card-bg, #ffffff)',
        borderTop: '1px solid var(--theme-border, #e2e8f0)',
        boxShadow: '0 -2px 10px rgba(0, 0, 0, 0.08)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        backdropFilter: 'blur(10px)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <button
            type="button"
            onClick={onPrevVerse}
            disabled={currentIndex === 0}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.3rem',
              padding: '0.45rem 0.75rem',
              borderRadius: '0.375rem',
              border: '1px solid var(--theme-border)',
              backgroundColor: 'var(--theme-box-bg)',
              color: 'var(--theme-text)',
              fontSize: '0.8125rem',
              fontWeight: 700,
              cursor: currentIndex === 0 ? 'not-allowed' : 'pointer',
              opacity: currentIndex === 0 ? 0.5 : 1
            }}
          >
            <ChevronLeft size={16} />
            <span>Prev</span>
          </button>

          <span style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--theme-text)' }}>
            {verse.verse} ({currentIndex + 1} of {totalInChapter})
          </span>

          <button
            type="button"
            onClick={onNextVerse}
            disabled={currentIndex >= totalInChapter - 1}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.3rem',
              padding: '0.45rem 0.75rem',
              borderRadius: '0.375rem',
              border: '1px solid var(--theme-border)',
              backgroundColor: 'var(--theme-box-bg)',
              color: 'var(--theme-text)',
              fontSize: '0.8125rem',
              fontWeight: 700,
              cursor: currentIndex >= totalInChapter - 1 ? 'not-allowed' : 'pointer',
              opacity: currentIndex >= totalInChapter - 1 ? 0.5 : 1
            }}
          >
            <span>Next</span>
            <ChevronRight size={16} />
          </button>
        </div>

        <span style={{ fontSize: '0.75rem', color: 'var(--theme-text-muted)' }}>
          {currentBook} Focus Mode
        </span>
      </div>

      {/* ── Word-Pair Detail Modal ── */}
      {inspectingWordPair && (
        <div style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.6)',
          backdropFilter: 'blur(3px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 100,
          padding: '1rem'
        }}>
          <div style={{
            backgroundColor: 'var(--theme-card-bg, #ffffff)',
            borderRadius: '0.875rem',
            width: '100%',
            maxWidth: '380px',
            padding: '1.25rem',
            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.875rem'
          }}
          onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '0.6875rem', fontWeight: 800, color: '#0284c7', textTransform: 'uppercase' }}>
                Back-Translation Word Pair
              </span>
              <button
                type="button"
                onClick={() => setInspectingWordPair(null)}
                style={{ background: 'none', border: 'none', color: 'var(--theme-text-muted)', cursor: 'pointer' }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{
              padding: '0.75rem',
              backgroundColor: 'var(--theme-box-bg, #f8fafc)',
              borderRadius: '0.5rem',
              border: '1px solid var(--theme-border, #e2e8f0)'
            }}>
              {inspectingWordPair.kannadaHtml ? (
                <div
                  lang="kn"
                  className="word-pair-kannada"
                  style={{ fontFamily: 'Noto Sans Kannada, sans-serif', fontSize: '1.25rem', fontWeight: 700, color: 'var(--theme-text)', marginBottom: '0.35rem', lineHeight: 1.5 }}
                  dangerouslySetInnerHTML={{ __html: inspectingWordPair.kannadaHtml }}
                />
              ) : (
                <div style={{ fontFamily: 'Noto Sans Kannada, sans-serif', fontSize: '1.25rem', fontWeight: 700, color: 'var(--theme-text)', marginBottom: '0.35rem', lineHeight: 1.5 }}>
                  {inspectingWordPair.kannada}
                </div>
              )}
              {inspectingWordPair.englishHtml ? (
                <div
                  style={{ fontSize: '0.9375rem', color: 'var(--theme-text-muted)', fontStyle: 'italic', lineHeight: 1.45 }}
                  dangerouslySetInnerHTML={{ __html: inspectingWordPair.englishHtml }}
                />
              ) : (
                <div style={{ fontSize: '0.9375rem', color: 'var(--theme-text-muted)', fontStyle: 'italic', lineHeight: 1.45 }}>
                  "{inspectingWordPair.english}"
                </div>
              )}
            </div>

            <div style={{ fontSize: '0.75rem', color: 'var(--theme-text-muted)', lineHeight: 1.45 }}>
              Literal Kannada-to-English alignment mapped from drafter back-translation notes for {verse.verse}.
            </div>
          </div>
        </div>
      )}

      {/* ── Pop-Out Deliberation Modal (TVD-02) ── */}
      {popoutDiscipline && (() => {
        const isCommPopout = popoutDiscipline === 'comm';
        const disc = isCommPopout ? null : disciplinesConfig.find((d) => d.key === popoutDiscipline);
        return (
          <DiscussionPopoutModal
            isOpen={true}
            onClose={() => setPopoutDiscipline(null)}
            title={isCommPopout ? 'Committee Deliberations' : `${disc?.title || 'Discipline'} Review`}
            verseRef={verse.verse}
            comments={getCommentsForRole(popoutDiscipline)}
            currentUser={currentUser || undefined}
            activeRole={isCommPopout ? 'Committee' : (disc?.roleName || activeRole)}
            commentText={isCommPopout ? commConclusionText : (draftComments[popoutDiscipline] || '')}
            onCommentChange={(txt) => {
              if (isCommPopout) {
                setCommConclusionText(txt);
              } else {
                setDraftComments((prev) => ({ ...prev, [popoutDiscipline]: txt }));
              }
            }}
            onSendComment={async () => {
              if (isCommPopout) {
                await handleSendCommitteeComment();
              } else if (disc) {
                await handleSendDisciplineComment(disc.key, disc.roleName);
              }
            }}
            isSubmitting={isCommPopout ? isSubmittingComm : submittingDiscipline === popoutDiscipline}
            isFinalized={isFinalized || !isFocusEditable}
            isAssigned={isCommPopout ? isUserAssignedToCommittee() : (disc?.isAssigned || false)}
          />
        );
      })()}

      {/* ── Y / N Impact Confirmation Modal (MVD-01) ── */}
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
          isSubmitting={Boolean(submittingDiscipline) || isSubmittingComm || isSubmittingFinal}
        />
      )}
    </div>
  );
};
