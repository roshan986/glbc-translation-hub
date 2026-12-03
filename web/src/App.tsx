import React, { useState, useEffect, useRef } from 'react';
import { Topbar } from './components/Topbar';
import { Sidebar } from './components/Sidebar';
import type { ActiveTab } from './components/Sidebar';
import { FocusModeCard } from './components/FocusModeCard';
import { AnalyticsView } from './components/AnalyticsView';
import { CommitteeChamber } from './components/CommitteeChamber';
import { FinalEditorView } from './components/FinalEditorView';
import { WhatsAppModal } from './components/WhatsAppModal';
import { HelpModal } from './components/HelpModal';
import { ConnectionModal } from './components/ConnectionModal';
import { SmartAssistantDrawer } from './components/SmartAssistantDrawer';
import { BookChapterModal } from './components/BookChapterModal';
import { TeamManagementModal } from './components/TeamManagementModal';
import { FloatingBookProgress } from './components/FloatingBookProgress';
import { ToastContainer } from './components/ToastContainer';
import { MobileBottomNav } from './components/MobileBottomNav';
import { SettingsView, type SettingsSubTab } from './components/SettingsView';
import { useMediaQuery } from './hooks/useMediaQuery';
import { MobileFocusView } from './components/mobile/MobileFocusView';
import { MobileAnalyticsView } from './components/mobile/MobileAnalyticsView';
import { MobileSettingsView } from './components/mobile/MobileSettingsView';
import { TabletAnalyticsView } from './components/tablet/TabletAnalyticsView';
import { TabletSettingsView } from './components/tablet/TabletSettingsView';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { LoginPage } from './components/LoginPage';
import { AdminPinModal } from './components/AdminPinModal';
import { SecurityConsole } from './components/SecurityConsole';
import { NotificationsView } from './components/NotificationsView';
import type {
  VerseItem,
  TeamMember,
  ReviewerRole,
  BookAnalytics,
  ParsedImportVerse,
  VerseApprovals,
  VerseConfirms,
  BgTheme,
  CommentItem,
  MemberScope,
  DisciplineKey,
  ActivityThreadDoc,
  ActivityEventDoc,
  UserNotificationState,
  NotificationDiscipline,
  NotificationTarget,
  OpenBookNotificationItem
} from './types';
import {
  fetchVerses,
  fetchInitialBundle,
  getCachedInitialBundle,
  fetchBooks,
  fetchConfig,
  submitReview,
  submitFinal,
  importVersesApi,
  initBookSheetApi,
  saveMemberApi,
  syncProtectionsApi,
  updateVerseInCache,
  isLiveApiConfigured,
  fetchAnalytics
} from './services/api';
import {
  getBackendMode,
  fetchFirestoreBooks,
  subscribeFirestoreBooks,
  fetchFirestoreVerses,
  subscribeFirestoreChapterVerses,
  fetchFirestoreAnalytics,
  subscribeFirestoreAnalytics,
  initFirestoreBook,
  prefetchActiveBooksToOfflineCache,
  submitFirestoreReview,
  submitFirestoreFinal,
  unlockFirestoreFinalVerse,
  importVersesToFirestore,
  saveFirestoreMember,
  softDeleteFirestoreComment,
  roleToDisciplineKey,
  deriveVerseStatus,
  bookIdFromName,
  subscribeActivityThreads,
  subscribeActivityEvents,
  subscribeUserNotificationState,
  markNotificationThreadsRead,
  markAllNotificationsReadForUser,
  type FirestoreSyncMeta
} from './services/firestoreService';
import { roleToReviewKey } from './utils/commentSync';
import { computeVerseApprovals, formatApprovalSignature, isMemberScopedToVerse, sanitizeEmailKey } from './utils/approvalEngine';
import {
  buildActivityThreadId,
  buildRecentNotificationHistory,
  computeTwoLevelNotifications
} from './utils/notificationEngine';
import { getVerseKey, hasDrafterProposal, isVerseMissingDraft } from './utils/verseKey';
import { showToast } from './utils/toast';
import { getBookTotalVerses, warmKjvOfflineCache } from './services/kjvService';
import { warmKjvStrongsOfflineCache } from './services/kjvStrongsService';
import { Eye, Bell, BarChart3, Sliders, WifiOff, RefreshCw } from 'lucide-react';

interface AppContentProps {
  onTeamSync?: (team: TeamMember[]) => void;
}

const AppContent: React.FC<AppContentProps> = ({ onTeamSync }) => {
  const {
    authUser,
    currentUser: authCurrentUser,
    isSuperAdmin,
    previewRoleMode,
    setPreviewRoleMode,
    firestoreTeam,
    showPinModal,
    verifyAdminPin,
    dismissPinModal,
    signInWithGoogle,
    signOut,
    isLoading: authLoading,
    error: authError,
    unregisteredEmail,
    clearError,
    availableRoles,
    setActiveRole,
    hasAdminAccess,
    canView
  } = useAuth();

  // Read deep link params from URL if present
  const initialParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const initialBook = initialParams?.get('book') || 'Romans';
  const initialChapRaw = initialParams?.get('chapter');
  const initialChapter = (initialChapRaw && !isNaN(parseInt(initialChapRaw, 10))) ? parseInt(initialChapRaw, 10) : 1;
  const initialVerseTarget = initialParams?.get('verse') || null;

  const initialMode = getBackendMode();
  const initialBundle = initialMode === 'sheets' ? getCachedInitialBundle(initialBook, initialChapter) : null;

  const [books, setBooks] = useState<string[]>(initialBundle?.books || ['Romans']);
  const [currentBook, setCurrentBook] = useState<string>(initialBook);
  const [currentChapter, setCurrentChapter] = useState<number>(initialChapter);
  const [team, setTeam] = useState<TeamMember[]>(initialBundle?.team || []);
  // ===========================================================================
  // LAYMAN EXPLANATION FOR CURRENT USER BINDING:
  // The current active user is strictly tied to the verified Google session
  // (authCurrentUser). If no user is logged in, currentUser is null, which
  // immediately activates the <LoginPage> gate.
  // ===========================================================================
  const [currentUser, setCurrentUser] = useState<TeamMember | null>(() => authCurrentUser);

  useEffect(() => {
    setCurrentUser(authCurrentUser);
  }, [authCurrentUser]);
  const [verses, setVerses] = useState<VerseItem[]>(initialBundle?.verses || []);
  const [currentVerseIndex, setCurrentVerseIndex] = useState<number>(0);
  const [activeTab, setActiveTab] = useState<ActiveTab>('focus');
  const [settingsSubTab, setSettingsSubTab] = useState<SettingsSubTab>('team');
  const [analytics, setAnalytics] = useState<BookAnalytics | null>(initialBundle?.analytics || null);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    return localStorage.getItem('glbc_sidebar_collapsed') === 'true';
  });

  const handleToggleSidebar = () => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem('glbc_sidebar_collapsed', String(next));
      return next;
    });
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        const activeEl = document.activeElement;
        const isInput = activeEl?.tagName === 'INPUT' || activeEl?.tagName === 'TEXTAREA';
        if (!isInput) {
          e.preventDefault();
          handleToggleSidebar();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);
  const [whatsAppVerse, setWhatsAppVerse] = useState<VerseItem | null>(null);
  const [showTeamModal, setShowTeamModal] = useState<boolean>(false);
  const [showFloatingProgress, setShowFloatingProgress] = useState<boolean>(true);
  const [showHelp, setShowHelp] = useState<boolean>(false);
  const [showAssistant, setShowAssistant] = useState<boolean>(false);
  const [showBookModal, setShowBookModal] = useState<boolean>(false);
  const [showConnectionModal, setShowConnectionModal] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(!initialBundle);
  const [backendMode, setLocalBackendMode] = useState<'firestore' | 'sheets'>(() => getBackendMode());
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [syncMeta, setSyncMeta] = useState<FirestoreSyncMeta>({ fromCache: false, hasPendingWrites: false });
  const [isLiveConnected, setIsLiveConnected] = useState<boolean>(() =>
    getBackendMode() === 'firestore'
      ? (typeof navigator !== 'undefined' ? navigator.onLine : true)
      : isLiveApiConfigured()
  );
  const [pendingTargetVerse, setPendingTargetVerse] = useState<string | null>(initialVerseTarget);
  const pendingTargetVerseRef = useRef<string | null>(initialVerseTarget);
  pendingTargetVerseRef.current = pendingTargetVerse;
  const [focusDisciplineTarget, setFocusDisciplineTarget] = useState<{ key: NotificationDiscipline; nonce: number } | null>(null);
  const [activityThreads, setActivityThreads] = useState<ActivityThreadDoc[]>([]);
  const [activityEvents, setActivityEvents] = useState<ActivityEventDoc[]>([]);
  const [userNotifState, setUserNotifState] = useState<UserNotificationState | null>(null);
  const isMobile = useMediaQuery('(max-width: 640px)');
  const isTablet = useMediaQuery('(min-width: 641px) and (max-width: 1024px)');

  // Background Theme Screen Changer State (Default: Obsidian Tela Dark, Sepia: Obsidian Wasp, Mist: Blue Topaz, Obsidian: Obsidian Nebula)
  const [bgTheme, setBgTheme] = useState<BgTheme>(() => {
    if (typeof window !== 'undefined') {
      // Auto-activate Obsidian Tela Dark as the active default on update
      const version = localStorage.getItem('glbc_theme_release');
      if (version !== 'tela-dark-v2') {
        localStorage.setItem('glbc_theme_release', 'tela-dark-v2');
        localStorage.setItem('glbc_bg_theme', 'default');
        return 'default';
      }
      return (localStorage.getItem('glbc_bg_theme') as BgTheme) || 'default';
    }
    return 'default';
  });

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-bg-theme', bgTheme);
      localStorage.setItem('glbc_bg_theme', bgTheme);
    }
  }, [bgTheme]);

  const isInitialMount = useRef(true);
  const teamRef = useRef<TeamMember[]>(team);
  useEffect(() => {
    teamRef.current = team;
  }, [team]);

  // Sync team state in real time whenever Firestore team snapshot updates & refresh approvals
  useEffect(() => {
    if (firestoreTeam && firestoreTeam.length > 0) {
      setTeam(firestoreTeam);
      teamRef.current = firestoreTeam;
      if (onTeamSync) onTeamSync(firestoreTeam);
      setVerses((prev) =>
        prev.map((v) => ({
          ...v,
          approvals: computeVerseApprovals(
            v.reviews,
            v.confirms,
            firestoreTeam,
            v.reviewerApprovals,
            v.stageSnapshots,
            { book: currentBook, chapter: v.chapter, verseNumber: v.verseNumber }
          )
        }))
      );
    }
  }, [firestoreTeam, onTeamSync, currentBook]);

  const reloadData = async () => {
    if (!initialBundle) setLoading(true);
    const activeMode = getBackendMode();
    setLocalBackendMode(activeMode);
    setIsLiveConnected(
      activeMode === 'firestore'
        ? (typeof navigator !== 'undefined' ? navigator.onLine : true)
        : isLiveApiConfigured()
    );

    if (activeMode === 'firestore') {
      const [fsBooks, fsAnalytics] = await Promise.all([
        fetchFirestoreBooks(),
        fetchFirestoreAnalytics(currentBook, teamRef.current)
      ]);
      setBooks(fsBooks.length > 0 ? fsBooks : ['Romans']);
      setAnalytics(fsAnalytics);
      setLoading(false);
      return;
    }

    const bundle = await fetchInitialBundle(currentBook, currentChapter);

    setBooks(bundle.books);
    setTeam(bundle.team);
    if (onTeamSync) onTeamSync(bundle.team);
    if (bundle.team.length > 0) {
      setCurrentUser((prev) => {
        if (authCurrentUser) return authCurrentUser;
        if (prev) {
          const matched = bundle.team.find((m) => m.name === prev.name || m.email === prev.email);
          if (matched) return matched;
        }
        return bundle.team[0];
      });
    }
    setVerses(bundle.verses);
    setAnalytics(bundle.analytics);
    setLoading(false);

    // Handle deep-linked verse targeting
    if (pendingTargetVerse && bundle.verses.length > 0) {
      const cleanTarget = pendingTargetVerse.toLowerCase().replace(/\s+/g, '');
      const idx = bundle.verses.findIndex(
        (v) => v.verse.toLowerCase().replace(/\s+/g, '') === cleanTarget ||
               v.verse.toLowerCase().includes(cleanTarget)
      );
      if (idx !== -1) {
        setCurrentVerseIndex(idx);
        setPendingTargetVerse(null);
      }
    }
  };

  // RBAC Access Level Dynamic Fallback:
  // If user is currently on a tab they do not have permission to view, automatically route to permitted tab
  useEffect(() => {
    if (activeTab === 'focus' && !canView('focus')) {
      if (canView('analytics')) setActiveTab('analytics');
      else if (canView('settings')) setActiveTab('settings');
      else if (hasAdminAccess) setActiveTab('security');
    } else if (activeTab === 'analytics' && !canView('analytics')) {
      if (canView('focus')) setActiveTab('focus');
      else if (canView('settings')) setActiveTab('settings');
    } else if (activeTab === 'settings' && !canView('settings')) {
      if (canView('focus')) setActiveTab('focus');
      else if (canView('analytics')) setActiveTab('analytics');
    } else if (activeTab === 'security' && !hasAdminAccess) {
      setActiveTab('focus');
    }
  }, [activeTab, canView, hasAdminAccess]);

  // Track live browser online/offline transitions and re-sync automatically on reconnect
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => {
      setIsOnline(true);
      setIsLiveConnected(true);
      showToast('success', 'Back online! Syncing workspace with Cloud Firestore.');
      void reloadData();
    };
    const handleOffline = () => {
      setIsOnline(false);
      setIsLiveConnected(false);
      showToast('info', 'Offline mode: viewing cached data & KJV scripture. Any saved edits will sync when back online.');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [currentBook]);

  // Initial load
  useEffect(() => {
    reloadData();
  }, []);

  const isVersePendingForMember = (v: VerseItem, user: TeamMember | null): boolean => {
    if (!user || !user.role || v.isReferenceOnly || v.status === 'Done') return false;
    if (!isMemberScopedToVerse(user, { book: currentBook, chapter: v.chapter, verseNumber: v.verseNumber })) {
      return false;
    }
    const r = user.role.toLowerCase();
    const hasDraft = hasDrafterProposal(v) && !isVerseMissingDraft(v);
    if (r.includes('draft')) return !hasDraft;
    if (!hasDraft) return false;
    if (r.includes('tech')) return !v.confirms.tech;
    if (r.includes('style')) return !v.confirms.style;
    if (r.includes('ortho')) return !v.confirms.ortho;
    if (r.includes('theo')) return !v.confirms.theo;
    if (r.includes('comm')) return !v.confirms.comm;
    if (r.includes('final')) return !v.confirms.final;
    return false;
  };

  // Real-time Cloud Firestore initialized-books list (`books/*`) + background offline warm-up
  useEffect(() => {
    if (backendMode !== 'firestore' || !authUser) return;
    let warmTimer: ReturnType<typeof setTimeout> | null = null;
    const unsubBooks = subscribeFirestoreBooks((liveBooks) => {
      const resolvedBooks = liveBooks.length > 0 ? liveBooks : ['Romans'];
      setBooks(resolvedBooks);
      if (typeof navigator === 'undefined' || navigator.onLine) {
        if (warmTimer) clearTimeout(warmTimer);
        warmTimer = setTimeout(() => {
          void warmKjvOfflineCache();
          void warmKjvStrongsOfflineCache([currentBook, ...resolvedBooks], !isMobile);
          void prefetchActiveBooksToOfflineCache(resolvedBooks);
        }, 1500);
      }
    });
    return () => {
      unsubBooks();
      if (warmTimer) clearTimeout(warmTimer);
    };
  }, [backendMode, authUser]);

  // Warm current book's Greek Strong's dataset whenever switching books online
  useEffect(() => {
    if (!authUser) return;
    if (typeof navigator === 'undefined' || navigator.onLine) {
      void warmKjvStrongsOfflineCache([currentBook], false);
    }
  }, [authUser, currentBook]);

  // Real-time Cloud Firestore chapter subscription (FMR-11)
  useEffect(() => {
    if (backendMode !== 'firestore' || !authUser) return;

    let isFirstSnapshot = true;
    const unsubscribe = subscribeFirestoreChapterVerses(
      currentBook,
      currentChapter,
      () => teamRef.current,
      (liveVerses, meta) => {
        setVerses(liveVerses);
        if (meta) setSyncMeta(meta);
        setLoading(false);
        fetchFirestoreAnalytics(currentBook, teamRef.current).then(setAnalytics).catch(() => {});

        if (isFirstSnapshot) {
          isFirstSnapshot = false;
          const activeTarget = pendingTargetVerseRef.current;
          if (activeTarget && liveVerses.length > 0) {
            const cleanTarget = activeTarget.toLowerCase().replace(/\s+/g, '');
            const idx = liveVerses.findIndex(
              (v) =>
                v.verse.toLowerCase().replace(/\s+/g, '') === cleanTarget ||
                `${v.chapter}:${v.verseNumber}` === cleanTarget ||
                v.verse.toLowerCase().includes(cleanTarget)
            );
            if (idx !== -1) {
              setCurrentVerseIndex(idx);
              setPendingTargetVerse(null);
              return;
            }
          }

          const firstPendingIdx = liveVerses.findIndex(
            (v) => isVersePendingForMember(v, authCurrentUser)
          );
          setCurrentVerseIndex(firstPendingIdx !== -1 ? firstPendingIdx : 0);
        }
      }
    );

    return () => unsubscribe();
  }, [backendMode, authUser, currentBook, currentChapter]);

  // Real-time Notifications subscriptions (two-level unread threads + 20/10 history + cross-device read state)
  useEffect(() => {
    if (backendMode !== 'firestore' || !authUser?.email) return;
    const unsubThreads = subscribeActivityThreads(setActivityThreads);
    const unsubEvents = subscribeActivityEvents(setActivityEvents);
    const unsubUserState = subscribeUserNotificationState(authUser.email, setUserNotifState);
    return () => {
      unsubThreads();
      unsubEvents();
      unsubUserState();
    };
  }, [backendMode, authUser?.email]);

  const twoLevelNotifications = React.useMemo(
    () =>
      computeTwoLevelNotifications(
        activityThreads,
        userNotifState,
        currentBook,
        currentUser,
        isSuperAdmin
      ),
    [activityThreads, userNotifState, currentBook, currentUser, isSuperAdmin]
  );

  const recentNotificationHistory = React.useMemo(
    () => buildRecentNotificationHistory(activityEvents, currentUser, isSuperAdmin),
    [activityEvents, currentUser, isSuperAdmin]
  );

  const applyOptimisticReadEntries = (entries: Array<{ threadId: string; seenCount: number }>) => {
    if (!authUser?.email || entries.length === 0) return;
    const emailLower = authUser.email.trim().toLowerCase();
    const nowIso = new Date().toISOString();
    setUserNotifState((prev) => {
      const nextReadThreads = { ...(prev?.readThreads || {}) };
      let changed = false;
      for (const { threadId, seenCount } of entries) {
        const prevCount = nextReadThreads[threadId]?.seenCount ?? -1;
        if (seenCount > prevCount) {
          nextReadThreads[threadId] = { seenCount, readAt: nowIso };
          changed = true;
        }
      }
      if (!changed) return prev;
      return {
        email: emailLower,
        readThreads: nextReadThreads,
        lastMarkedAllReadAt: prev?.lastMarkedAllReadAt || null,
        updatedAt: nowIso
      };
    });
    void markNotificationThreadsRead(emailLower, entries);
  };

  const handleMarkThreadItemRead = (item: OpenBookNotificationItem) => {
    applyOptimisticReadEntries([{ threadId: item.thread.id, seenCount: item.thread.totalCount }]);
  };

  const handleMarkVerseDisciplineRead = (verse: VerseItem, discipline: NotificationDiscipline) => {
    const bookId = bookIdFromName(verse.book || currentBook);
    const threadId = buildActivityThreadId(bookId, verse.chapter, verse.verseNumber, discipline);
    const thread = activityThreads.find((t) => t.id === threadId);
    if (!thread) return;
    applyOptimisticReadEntries([{ threadId, seenCount: thread.totalCount }]);
  };

  const handleMarkAllNotificationsRead = () => {
    if (!authUser?.email) return;
    const emailLower = authUser.email.trim().toLowerCase();
    const nowIso = new Date().toISOString();
    setUserNotifState((prev) => {
      const nextReadThreads = { ...(prev?.readThreads || {}) };
      for (const t of activityThreads) {
        const prevCount = nextReadThreads[t.id]?.seenCount ?? 0;
        if (t.totalCount > prevCount) {
          nextReadThreads[t.id] = { seenCount: t.totalCount, readAt: nowIso };
        }
      }
      return {
        email: emailLower,
        readThreads: nextReadThreads,
        lastMarkedAllReadAt: nowIso,
        updatedAt: nowIso
      };
    });
    void markAllNotificationsReadForUser(emailLower, activityThreads);
  };

  const handleNavigateToNotificationTarget = (target: NotificationTarget) => {
    setActiveTab('focus');
    if (target.discipline) {
      setFocusDisciplineTarget({ key: target.discipline, nonce: Date.now() });
    }

    const sameBook = target.book.trim().toLowerCase() === currentBook.trim().toLowerCase();
    const sameChapter = target.chapter === currentChapter;

    if (sameBook && sameChapter) {
      const idx = verses.findIndex(
        (v) =>
          v.verseNumber === target.verseNumber ||
          (target.verse && v.verse.toLowerCase().replace(/\s+/g, '') === target.verse.toLowerCase().replace(/\s+/g, ''))
      );
      if (idx !== -1) {
        setCurrentVerseIndex(idx);
      }
      if (target.discipline) {
        const bookId = bookIdFromName(target.book);
        const threadId = buildActivityThreadId(bookId, target.chapter, target.verseNumber, target.discipline);
        const thread = activityThreads.find((t) => t.id === threadId);
        if (thread) applyOptimisticReadEntries([{ threadId, seenCount: thread.totalCount }]);
      }
      return;
    }

    if (!sameBook) {
      setVerses([]);
      setAnalytics(null);
      setCurrentVerseIndex(0);
    }
    setPendingTargetVerse(target.verse || `${target.chapter}:${target.verseNumber}`);
    setCurrentBook(target.book);
    setCurrentChapter(target.chapter);

    if (target.discipline) {
      const bookId = bookIdFromName(target.book);
      const threadId = buildActivityThreadId(bookId, target.chapter, target.verseNumber, target.discipline);
      const thread = activityThreads.find((t) => t.id === threadId);
      if (thread) applyOptimisticReadEntries([{ threadId, seenCount: thread.totalCount }]);
    }
  };

  // CAR-02: Live real-time analytics subscription (Firestore mode only).
  // onSnapshot fires immediately with current data and again on every write,
  // so the Coordinator Analytics funnel & bottleneck counts update without
  // the coordinator having to press "Refresh".
  useEffect(() => {
    if (backendMode !== 'firestore' || !authUser) return;
    const unsubAnalytics = subscribeFirestoreAnalytics(
      currentBook,
      () => teamRef.current,
      (liveAnalytics) => setAnalytics(liveAnalytics)
    );
    return () => unsubAnalytics();
  }, [backendMode, authUser, currentBook]);

  // When chapter or book changes in Google Sheets mode (skip initial mount to prevent redundant duplicate fetch)
  useEffect(() => {
    if (backendMode === 'firestore') return;
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }
    async function loadChapterVerses() {
      const data = await fetchVerses(currentBook, currentChapter);
      setVerses(data);
      fetchAnalytics(currentBook).then(setAnalytics).catch(() => {});

      if (pendingTargetVerse && data.length > 0) {
        const cleanTarget = pendingTargetVerse.toLowerCase().replace(/\s+/g, '');
        const idx = data.findIndex(
          (v) => v.verse.toLowerCase().replace(/\s+/g, '') === cleanTarget ||
                 v.verse.toLowerCase().includes(cleanTarget)
        );
        if (idx !== -1) {
          setCurrentVerseIndex(idx);
          setPendingTargetVerse(null);
          return;
        }
      }

      // Smart Resume: automatically land on the first pending verse for the active user
      const firstPendingIdx = data.findIndex((v) => isVersePendingForMember(v, currentUser));
      setCurrentVerseIndex(firstPendingIdx !== -1 ? firstPendingIdx : 0);
    }
    loadChapterVerses();
  }, [currentBook, currentChapter]);

  // Re-trigger floating progress card on book switch with blast entrance
  useEffect(() => {
    setShowFloatingProgress(true);
  }, [currentBook]);

  // Handle 1-Click Book Setup Wizard (Task 4.2 + SR-04 book switch sync)
  const handleInitBookSheet = async (bookToInit: string) => {
    setLoading(true);
    try {
      const isSameBook = bookToInit.toLowerCase() === currentBook.toLowerCase();
      const targetChapter = isSameBook ? currentChapter : 1;

      if (getBackendMode() === 'firestore') {
        const res = await initFirestoreBook(bookToInit, authUser?.email || 'admin');
        if (!res.success) {
          const msg = res.message || `Failed to initialize book "${bookToInit}".`;
          showToast('error', msg);
          throw new Error(msg);
        }
        const updatedBooks = await fetchFirestoreBooks();
        setBooks(updatedBooks);
        if (!isSameBook) {
          setCurrentBook(bookToInit);
          setCurrentChapter(1);
        }
        const newVerses = await fetchFirestoreVerses(bookToInit, targetChapter, team);
        setVerses(newVerses);
        setCurrentVerseIndex(0);
        showToast('success', res.message || `Book "${bookToInit}" initialized!`);
        return;
      }

      const res = await initBookSheetApi(bookToInit);
      if (res.success) {
        const updatedBooks = await fetchBooks();
        setBooks(updatedBooks);
        if (!isSameBook) {
          setCurrentBook(bookToInit);
          setCurrentChapter(1);
        }
        const newVerses = await fetchVerses(bookToInit, targetChapter);
        setVerses(newVerses);
        setCurrentVerseIndex(0);
        showToast('success', res.message || `Book "${bookToInit}" initialized successfully!`);
      } else {
        const msg = res.error || 'Unknown error';
        showToast('error', `Failed to initialize book: ${msg}`);
        throw new Error(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  // Handle Save / Edit Member in Team Directory (Task 4.3 + Scoping)
  const handleSaveMember = async (memberData: {
    name: string;
    role: string;
    phone: string;
    email: string;
    active: boolean;
    roles: string[];
    scope?: MemberScope;
    originalEmail?: string;
    originalName?: string;
  }) => {
    if (getBackendMode() === 'firestore') {
      return await saveFirestoreMember(memberData, authUser?.email || 'admin');
    }
    const res = await saveMemberApi(memberData);
    if (res.success) {
      const updatedTeam = await fetchConfig();
      setTeam(updatedTeam);
      if (currentUser && (currentUser.email === memberData.email || currentUser.name === memberData.name)) {
        const match = updatedTeam.find((m) => m.email === memberData.email || m.name === memberData.name);
        if (match) setCurrentUser(match);
      }
    }
    return res;
  };

  // Handle Sync Column Protections
  const handleSyncProtections = async () => {
    return await syncProtectionsApi();
  };

  const handleNavigateToSettings = (subtab: SettingsSubTab = 'team') => {
    setSettingsSubTab(subtab);
    setActiveTab('settings');
  };

  // Synchronize browser address bar for seamless sharing / deep-linking
  useEffect(() => {
    if (typeof window === 'undefined' || verses.length === 0) return;
    const currentVerse = verses[currentVerseIndex];
    if (currentVerse) {
      const newUrl = `${window.location.pathname}?book=${encodeURIComponent(currentBook)}&chapter=${currentChapter}&verse=${encodeURIComponent(currentVerse.verse)}`;
      window.history.replaceState(null, '', newUrl);
    }
  }, [currentBook, currentChapter, currentVerseIndex, verses]);

  // Handle Approve Verse
  const handleApproveVerse = async (verseKey: string, role: ReviewerRole, comment?: string) => {
    if (!currentUser) return;

    const targetVerse = verses.find((v) => getVerseKey(v) === verseKey);
    if (targetVerse && (targetVerse.finalLocked || targetVerse.confirms?.final || targetVerse.status === 'Done')) {
      showToast('warning', `${targetVerse.verse} is finalized and locked.`);
      return;
    }
    if (targetVerse && !isMemberScopedToVerse(currentUser, { book: currentBook, chapter: targetVerse.chapter, verseNumber: targetVerse.verseNumber })) {
      showToast('warning', `Read-only outside your assigned Book & Chapter scope (${targetVerse.verse}).`);
      return;
    }

    const approvalSig = formatApprovalSignature(comment);
    const revKey = roleToReviewKey(role);
    const discKey = roleToDisciplineKey(role) as DisciplineKey;
    const legacyRow = targetVerse?.row || 0;
    const emailKey = currentUser.email ? sanitizeEmailKey(currentUser.email) : sanitizeEmailKey(currentUser.name);

    // Optimistic update
    setVerses((prev) =>
      prev.map((v) => {
        if (getVerseKey(v) === verseKey) {
          const updatedReviews = { ...v.reviews };
          const formattedSig = `${currentUser.name}: ${approvalSig}`;
          const currentCell = updatedReviews[revKey] || '';
          updatedReviews[revKey] = currentCell ? `${currentCell}\n\n${formattedSig}` : formattedSig;

          const updatedReviewerApprovals = { ...(v.reviewerApprovals || {}) };
          updatedReviewerApprovals[discKey] = {
            ...(updatedReviewerApprovals[discKey] || {}),
            [emailKey]: {
              status: 'Y',
              memberName: currentUser.name,
              email: (currentUser.email || '').toLowerCase(),
              updatedAt: new Date().toISOString(),
              note: comment?.trim() || undefined
            }
          };

          const updatedComments = v.comments ? [...v.comments] : [];
          updatedComments.push({
            id: `c_${Date.now()}`,
            discipline: discKey,
            authorName: currentUser.name,
            authorEmail: currentUser.email,
            authorRole: role,
            avatarColor: currentUser.avatarColor,
            timeAgo: 'Just now',
            text: comment?.trim() || 'Approved',
            isApproval: true,
            approvalStatus: 'Y'
          });

          const newApprovals = computeVerseApprovals(
            updatedReviews,
            v.confirms,
            team,
            updatedReviewerApprovals,
            v.stageSnapshots,
            { book: currentBook, chapter: v.chapter, verseNumber: v.verseNumber }
          );
          const newConfirms: VerseConfirms = { ...v.confirms };

          const roleKey = role.toLowerCase() as keyof VerseApprovals;
          if (newApprovals[roleKey]) {
            newConfirms[roleKey as keyof VerseConfirms] = newApprovals[roleKey].isFullyApproved;
          }

          const newStatus = deriveVerseStatus(newConfirms);

          const updatedVerse = {
            ...v,
            confirms: newConfirms,
            status: newStatus,
            reviews: updatedReviews,
            reviewerApprovals: updatedReviewerApprovals,
            comments: updatedComments,
            approvals: newApprovals
          };
          if (getBackendMode() !== 'firestore') {
            updateVerseInCache(currentBook, currentChapter, updatedVerse);
          }
          return updatedVerse;
        }
        return v;
      })
    );

    if (getBackendMode() === 'firestore' && targetVerse) {
      const res = await submitFirestoreReview({
        book: currentBook,
        chapter: targetVerse.chapter,
        verseNumber: targetVerse.verseNumber,
        row: legacyRow,
        verseRef: targetVerse.verse,
        oldReading: targetVerse.oldReading,
        role,
        comment,
        confirm: 'Y',
        userName: currentUser.name,
        userEmail: currentUser.email || '',
        team
      });
      if (res.queuedOffline) {
        showToast('info', 'Offline mode: Approval saved locally and queued to sync when back online.');
      } else if (!res.success && res.error) {
        showToast('error', res.error);
      }
      fetchFirestoreAnalytics(currentBook).then(setAnalytics).catch(() => {});
    } else {
      await submitReview({
        book: currentBook,
        row: legacyRow,
        role,
        comment,
        confirm: 'Y',
        userName: currentUser.name,
        userEmail: currentUser.email
      });
    }

    // Auto-advance to next verse in Focus Mode
    if (currentVerseIndex < verses.length - 1) {
      setCurrentVerseIndex((idx) => idx + 1);
    }
  };

  // Handle Add Discussion Note / Review Observation (Clean Natural Deliberation)
  const handlePostComment = async (verseKey: string, role: ReviewerRole, comment: string) => {
    if (!currentUser) return;

    const trimmed = comment.trim();
    if (!trimmed) return;
    const targetVerse = verses.find((v) => getVerseKey(v) === verseKey);
    if (targetVerse && (targetVerse.finalLocked || targetVerse.confirms?.final || targetVerse.status === 'Done')) {
      showToast('warning', `${targetVerse.verse} is finalized and locked.`);
      return;
    }
    if (targetVerse && !isMemberScopedToVerse(currentUser, { book: currentBook, chapter: targetVerse.chapter, verseNumber: targetVerse.verseNumber })) {
      showToast('warning', `Read-only outside your assigned Book & Chapter scope (${targetVerse.verse}).`);
      return;
    }
    const revKey = roleToReviewKey(role);
    const discKey = roleToDisciplineKey(role) as DisciplineKey;
    const legacyRow = targetVerse?.row || 0;

    setVerses((prev) =>
      prev.map((v) => {
        if (getVerseKey(v) === verseKey) {
          const updatedReviews = { ...v.reviews };
          const formattedSig = `${currentUser.name}: ${trimmed}`;
          const currentCell = updatedReviews[revKey] || '';
          updatedReviews[revKey] = currentCell ? `${currentCell}\n\n${formattedSig}` : formattedSig;

          const updatedComments = v.comments ? [...v.comments] : [];
          updatedComments.push({
            id: `c_${Date.now()}`,
            discipline: discKey,
            authorName: currentUser.name,
            authorEmail: currentUser.email,
            authorRole: role,
            avatarColor: currentUser.avatarColor,
            timeAgo: 'Just now',
            text: trimmed
          });

          const updatedVerse = {
            ...v,
            reviews: updatedReviews,
            comments: updatedComments
          };
          if (getBackendMode() !== 'firestore') {
            updateVerseInCache(currentBook, currentChapter, updatedVerse);
          }
          return updatedVerse;
        }
        return v;
      })
    );

    if (getBackendMode() === 'firestore' && targetVerse) {
      const res = await submitFirestoreReview({
        book: currentBook,
        chapter: targetVerse.chapter,
        verseNumber: targetVerse.verseNumber,
        row: legacyRow,
        verseRef: targetVerse.verse,
        oldReading: targetVerse.oldReading,
        role,
        comment: trimmed,
        confirm: 'N',
        userName: currentUser.name,
        userEmail: currentUser.email || '',
        team
      });
      if (res.queuedOffline) {
        showToast('info', 'Offline mode: Comment saved locally and queued to sync when back online.');
      } else if (!res.success && res.error) {
        showToast('error', res.error);
      }
    } else {
      await submitReview({
        book: currentBook,
        row: legacyRow,
        role,
        comment: trimmed,
        confirm: 'N',
        userName: currentUser.name,
        userEmail: currentUser.email
      });
    }
  };

  // Handle Committee Consensus Approval
  const handleApproveConsensus = async (verseKey: string, conclusionNotes: string) => {
    if (!currentUser) return;

    const targetVerse = verses.find((v) => getVerseKey(v) === verseKey);
    if (targetVerse && (targetVerse.finalLocked || targetVerse.confirms?.final || targetVerse.status === 'Done')) {
      showToast('warning', `${targetVerse.verse} is finalized and locked.`);
      return;
    }
    if (targetVerse && !isMemberScopedToVerse(currentUser, { book: currentBook, chapter: targetVerse.chapter, verseNumber: targetVerse.verseNumber })) {
      showToast('warning', `Read-only outside your assigned Book & Chapter scope (${targetVerse.verse}).`);
      return;
    }
    const approvalSig = formatApprovalSignature(conclusionNotes);
    const legacyRow = targetVerse?.row || 0;
    const emailKey = currentUser.email ? sanitizeEmailKey(currentUser.email) : sanitizeEmailKey(currentUser.name);

    setVerses((prev) =>
      prev.map((v) => {
        if (getVerseKey(v) === verseKey) {
          const updatedReviews = { ...v.reviews };
          const formattedSig = `${currentUser.name}: ${approvalSig}`;
          const currentCell = updatedReviews.conclusion || '';
          updatedReviews.conclusion = currentCell ? `${currentCell}\n\n${formattedSig}` : formattedSig;

          const updatedReviewerApprovals = { ...(v.reviewerApprovals || {}) };
          updatedReviewerApprovals.comm = {
            ...(updatedReviewerApprovals.comm || {}),
            [emailKey]: {
              status: 'Y',
              memberName: currentUser.name,
              email: (currentUser.email || '').toLowerCase(),
              updatedAt: new Date().toISOString(),
              note: conclusionNotes?.trim() || undefined
            }
          };

          const updatedComments = v.comments ? [...v.comments] : [];
          updatedComments.push({
            id: `c_${Date.now()}`,
            discipline: 'comm',
            authorName: currentUser.name,
            authorEmail: currentUser.email,
            authorRole: 'Committee',
            avatarColor: currentUser.avatarColor,
            timeAgo: 'Just now',
            text: conclusionNotes?.trim() || 'Approved',
            isApproval: true,
            approvalStatus: 'Y'
          });

          const newApprovals = computeVerseApprovals(
            updatedReviews,
            v.confirms,
            team,
            updatedReviewerApprovals,
            v.stageSnapshots,
            { book: currentBook, chapter: v.chapter, verseNumber: v.verseNumber }
          );
          const newConfirms: VerseConfirms = { ...v.confirms };
          const isCommFullyApproved = newApprovals.comm?.isFullyApproved ?? true;
          newConfirms.comm = isCommFullyApproved;

          return {
            ...v,
            status: isCommFullyApproved ? 'Needs Final' : 'Awaiting Committee',
            confirms: newConfirms,
            reviews: updatedReviews,
            reviewerApprovals: updatedReviewerApprovals,
            comments: updatedComments,
            approvals: newApprovals
          };
        }
        return v;
      })
    );

    if (getBackendMode() === 'firestore' && targetVerse) {
      const res = await submitFirestoreReview({
        book: currentBook,
        chapter: targetVerse.chapter,
        verseNumber: targetVerse.verseNumber,
        row: legacyRow,
        verseRef: targetVerse.verse,
        oldReading: targetVerse.oldReading,
        role: 'COMM',
        comment: conclusionNotes,
        confirm: 'Y',
        userName: currentUser.name,
        userEmail: currentUser.email || '',
        team
      });
      if (res.queuedOffline) {
        showToast('info', 'Offline mode: Consensus saved locally and queued to sync when back online.');
      } else if (!res.success && res.error) {
        showToast('error', res.error);
      }
      fetchFirestoreAnalytics(currentBook).then(setAnalytics).catch(() => {});
    } else {
      await submitReview({
        book: currentBook,
        row: legacyRow,
        role: 'COMM',
        comment: conclusionNotes,
        confirm: 'Y',
        userName: currentUser.name,
        userEmail: currentUser.email
      });
    }
  };

  // Handle Committee Request Re-Review / Deliberation Notes
  const handleRequestReReview = async (verseKey: string, notes: string) => {
    if (!currentUser) return;

    const trimmed = notes.trim();
    if (!trimmed) return;
    const targetVerse = verses.find((v) => getVerseKey(v) === verseKey);
    if (targetVerse && (targetVerse.finalLocked || targetVerse.confirms?.final || targetVerse.status === 'Done')) {
      showToast('warning', `${targetVerse.verse} is finalized and locked.`);
      return;
    }
    if (targetVerse && !isMemberScopedToVerse(currentUser, { book: currentBook, chapter: targetVerse.chapter, verseNumber: targetVerse.verseNumber })) {
      showToast('warning', `Read-only outside your assigned Book & Chapter scope (${targetVerse.verse}).`);
      return;
    }
    const legacyRow = targetVerse?.row || 0;

    setVerses((prev) =>
      prev.map((v) => {
        if (getVerseKey(v) === verseKey) {
          const updatedReviews = { ...v.reviews };
          const formattedSig = `${currentUser.name}: ${trimmed}`;
          const currentCell = updatedReviews.conclusion || '';
          updatedReviews.conclusion = currentCell ? `${currentCell}\n\n${formattedSig}` : formattedSig;

          const updatedComments = v.comments ? [...v.comments] : [];
          updatedComments.push({
            id: `c_${Date.now()}`,
            discipline: 'comm',
            authorName: currentUser.name,
            authorEmail: currentUser.email,
            authorRole: 'Committee',
            avatarColor: currentUser.avatarColor,
            timeAgo: 'Just now',
            text: trimmed
          });

          const newConfirms: VerseConfirms = { ...v.confirms, comm: false };
          const newApprovals = computeVerseApprovals(
            updatedReviews,
            newConfirms,
            team,
            v.reviewerApprovals,
            v.stageSnapshots,
            { book: currentBook, chapter: v.chapter, verseNumber: v.verseNumber }
          );

          return {
            ...v,
            status: 'Under Review',
            confirms: newConfirms,
            reviews: updatedReviews,
            comments: updatedComments,
            approvals: newApprovals
          };
        }
        return v;
      })
    );

    if (getBackendMode() === 'firestore' && targetVerse) {
      const res = await submitFirestoreReview({
        book: currentBook,
        chapter: targetVerse.chapter,
        verseNumber: targetVerse.verseNumber,
        row: legacyRow,
        verseRef: targetVerse.verse,
        oldReading: targetVerse.oldReading,
        role: 'COMM',
        comment: notes,
        confirm: 'N',
        userName: currentUser.name,
        userEmail: currentUser.email || '',
        team
      });
      if (res.queuedOffline) {
        showToast('info', 'Offline mode: Note saved locally and queued to sync when back online.');
      }
    } else {
      await submitReview({
        book: currentBook,
        row: legacyRow,
        role: 'COMM',
        comment: notes,
        confirm: 'N',
        userName: currentUser.name,
        userEmail: currentUser.email
      });
    }
  };

  // Handle Final Editor Sign-off
  const handleSubmitFinal = async (verseKey: string, finalReading: string, confirm: 'Y' | 'N') => {
    const targetVerse = verses.find((v) => getVerseKey(v) === verseKey);
    if (targetVerse && currentUser && !isMemberScopedToVerse(currentUser, { book: currentBook, chapter: targetVerse.chapter, verseNumber: targetVerse.verseNumber })) {
      showToast('warning', `Read-only outside your assigned Book & Chapter scope (${targetVerse.verse}).`);
      return;
    }
    const legacyRow = targetVerse?.row || 0;

    setVerses((prev) =>
      prev.map((v) => {
        if (getVerseKey(v) === verseKey) {
          const newConfirms: VerseConfirms = { ...v.confirms, final: confirm === 'Y' };
          const updatedReviews = { ...v.reviews, final: finalReading };
          const newApprovals = computeVerseApprovals(
            updatedReviews,
            newConfirms,
            team,
            v.reviewerApprovals,
            v.stageSnapshots,
            { book: currentBook, chapter: v.chapter, verseNumber: v.verseNumber }
          );

          return {
            ...v,
            status: confirm === 'Y' ? 'Done' : 'Needs Final',
            confirms: newConfirms,
            reviews: updatedReviews,
            finalReading,
            finalLocked: confirm === 'Y',
            approvals: newApprovals
          };
        }
        return v;
      })
    );

    if (getBackendMode() === 'firestore' && targetVerse && currentUser) {
      const res = await submitFirestoreFinal({
        book: currentBook,
        chapter: targetVerse.chapter,
        verseNumber: targetVerse.verseNumber,
        row: legacyRow,
        verseRef: targetVerse.verse,
        oldReading: targetVerse.oldReading,
        finalReading,
        confirm,
        userName: currentUser.name,
        userEmail: currentUser.email || ''
      });
      if (res.queuedOffline) {
        showToast('info', 'Offline mode: Final reading saved locally and queued to sync when back online.');
      } else if (!res.success && res.error) {
        showToast('error', res.error);
      }
      fetchFirestoreAnalytics(currentBook).then(setAnalytics).catch(() => {});
    } else {
      await submitFinal({
        book: currentBook,
        row: legacyRow,
        finalReading,
        confirm
      });
    }
  };

  // Admin: Soft-delete comment / revoke erroneous approval in Firestore
  const handleDeleteComment = async (verse: VerseItem, comment: CommentItem) => {
    if (getBackendMode() !== 'firestore') {
      showToast('info', 'Comment deletion is available when running on Cloud Firestore.');
      return;
    }
    const adminEmail = authUser?.email || currentUser?.email || '';
    const revokeDiscipline = comment.isApproval && comment.discipline && comment.discipline !== 'final'
      ? comment.discipline
      : undefined;

    const res = await softDeleteFirestoreComment({
      book: currentBook,
      chapter: verse.chapter,
      verseNumber: verse.verseNumber,
      commentId: comment.id,
      adminEmail,
      revokeDiscipline,
      revokeAuthorEmail: revokeDiscipline ? comment.authorEmail : undefined,
      team
    });

    if (res.success) {
      showToast('success', revokeDiscipline ? 'Entry deleted and approval revoked.' : 'Comment deleted.');
      const refreshed = await fetchFirestoreVerses(currentBook, currentChapter, team);
      setVerses(refreshed);
    } else {
      showToast('error', res.error || 'Failed to delete comment.');
    }
  };

  // Admin: Unlock a finalized verse so Final Editor / team can revise it
  const handleUnlockVerse = async (verse: VerseItem) => {
    if (!hasAdminAccess || !currentUser) return;
    const verseKey = getVerseKey(verse);

    if (getBackendMode() === 'firestore') {
      const adminEmail = authUser?.email || currentUser.email || '';
      const res = await unlockFirestoreFinalVerse({
        book: currentBook,
        chapter: verse.chapter,
        verseNumber: verse.verseNumber,
        verseRef: verse.verse,
        adminEmail
      });
      if (!res.success) {
        showToast('error', res.error || 'Failed to unlock verse.');
        return;
      }
      setVerses((prev) =>
        prev.map((v) => {
          if (getVerseKey(v) !== verseKey) return v;
          const newConfirms: VerseConfirms = { ...v.confirms, final: false };
          const nextSnapshots = { ...(v.stageSnapshots || {}) };
          delete nextSnapshots.final;
          return {
            ...v,
            confirms: newConfirms,
            finalLocked: false,
            stageSnapshots: nextSnapshots,
            status: res.newStatus || deriveVerseStatus(newConfirms)
          };
        })
      );
      showToast('success', `${verse.verse} unlocked for editing.`);
    } else {
      await handleSubmitFinal(verseKey, verse.finalReading || verse.reviews?.final || '', 'N');
      showToast('success', `${verse.verse} unlocked for editing.`);
    }
  };

  // Handle Drafter Batch Import
  const handleImportSuccess = async (importedVerses: ParsedImportVerse[]) => {
    setVerses((prev) => {
      const updated = [...prev];
      for (const iv of importedVerses) {
        const idx = updated.findIndex(
          (v) =>
            (iv.chapter && iv.verseNumber && v.chapter === iv.chapter && v.verseNumber === iv.verseNumber) ||
            (iv.existingRow && v.row === iv.existingRow) ||
            v.verse === iv.verse
        );
        if (idx !== -1) {
          updated[idx] = {
            ...updated[idx],
            oldReading: iv.oldReading || updated[idx].oldReading,
            proposed: iv.proposed,
            proposedHtml: iv.proposedHtml,
            drafterCmt: iv.drafterCmt,
            drafterCmtHtml: iv.drafterCmtHtml,
            wordPairs: iv.wordPairs || updated[idx].wordPairs,
            isMissingDraft: false,
            isReferenceOnly: false,
            confirms: { ...updated[idx].confirms, drafter: true },
            status: updated[idx].status === 'Not Started' ? 'Awaiting Review' : updated[idx].status
          };
        } else {
          // If the verse belongs to the active chapter, add it to the state list
          const chapNum = iv.chapter || currentChapter;
          if (chapNum === currentChapter) {
            const maxRow = updated.length > 0 ? Math.max(...updated.map((u) => u.row)) : 1;
            updated.push({
              row: iv.existingRow || maxRow + 1,
              verse: iv.verse,
              chapter: currentChapter,
              verseNumber: iv.verseNumber || updated.length + 1,
              status: 'Awaiting Review',
              oldReading: iv.oldReading || '',
              proposed: iv.proposed,
              proposedHtml: iv.proposedHtml,
              drafterCmt: iv.drafterCmt,
              drafterCmtHtml: iv.drafterCmtHtml,
              wordPairs: iv.wordPairs,
              version: '1.0',
              lastEdited: 'Just now',
              confirms: {
                drafter: true,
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
              comments: []
            });
          }
        }
      }
      return updated;
    });

    if (getBackendMode() === 'firestore') {
      await importVersesToFirestore({
        book: currentBook,
        verses: importedVerses,
        importerName: currentUser?.name || 'Drafter',
        importerEmail: currentUser?.email || authUser?.email || ''
      });
      fetchFirestoreAnalytics(currentBook).then(setAnalytics).catch(() => {});
    } else {
      await importVersesApi({
        book: currentBook,
        verses: importedVerses.map((iv) => ({
          row: iv.existingRow,
          verse: iv.verse,
          oldReading: iv.oldReading,
          oldReadingSection: iv.oldReadingSection,
          proposed: iv.proposed,
          proposedSection: iv.proposedSection,
          drafterCmt: iv.drafterCmt,
          drafterCmtSection: iv.drafterCmtSection
        }))
      });
      fetchAnalytics(currentBook).then(setAnalytics).catch(() => {});
    }
  };

  const currentVerse = verses[currentVerseIndex] || verses[0];

  // Count pending verses for active reviewer (excluding undrafted & out-of-scope slots)
  const pendingCount = verses.filter((v) => isVersePendingForMember(v, currentUser)).length;

  const committeePendingCount = verses.filter(
    (v) => hasDrafterProposal(v) && (v.status === 'Awaiting Committee' || (!v.confirms.comm && v.confirms.tech && v.confirms.style && v.confirms.ortho && v.confirms.theo))
  ).length;

  const finalPendingCount = verses.filter(
    (v) => hasDrafterProposal(v) && (v.status === 'Needs Final' || (!v.confirms.final && v.confirms.comm))
  ).length;

  // Scope analytics strictly to the currently open book so switching books never shows stale numbers
  const activeBookAnalytics =
    analytics && analytics.book.toLowerCase() === currentBook.toLowerCase()
      ? analytics
      : null;
  const activeBookCompletedVerses = activeBookAnalytics
    ? activeBookAnalytics.completed
    : verses.filter((v) => v.status === 'Done').length;
  const activeBookTotalVerses =
    activeBookAnalytics?.total || getBookTotalVerses(currentBook);

  if (!authUser) {
    return (
      <LoginPage
        onSignInWithGoogle={signInWithGoogle}
        isLoading={authLoading}
        error={authError}
        unregisteredEmail={unregisteredEmail}
        onClearError={clearError}
      />
    );
  }

  if (loading || !currentUser) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100vh', gap: '1.25rem', backgroundColor: '#0b1120', color: '#f8fafc' }}>
        <div style={{ width: '42px', height: '42px', borderRadius: '50%', border: '3px solid #1e293b', borderTopColor: '#3b82f6', animation: 'spin 0.8s linear infinite' }} />
        <div style={{ textAlign: 'center' }}>
          <b style={{ display: 'block', fontSize: '1.125rem', color: '#ffffff', marginBottom: '0.25rem' }}>GLBC Translation Hub</b>
          <span style={{ fontSize: '0.8125rem', color: '#94a3b8' }}>Connecting to translation database…</span>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <ToastContainer />
      <AdminPinModal
        isOpen={showPinModal}
        userEmail={authUser.email || ''}
        userName={authUser.displayName || undefined}
        onConfirmPin={verifyAdminPin}
        onContinueAsRegular={dismissPinModal}
      />
      {/* Topbar */}
      <Topbar
        currentBook={currentBook}
        books={books}
        onSelectBook={(book) => {
          if (book.toLowerCase() !== currentBook.toLowerCase()) {
            setVerses([]);
            setAnalytics(null);
            setCurrentVerseIndex(0);
          }
          setCurrentBook(book);
        }}
        onOpenBookModal={() => setShowBookModal(true)}
        currentUser={currentUser}
        team={team}
        onSelectUser={setCurrentUser}
        onOpenHelp={() => setShowHelp(true)}
        onOpenAssistant={() => setShowAssistant(true)}
        isLiveConnected={isLiveConnected}
        isOnline={isOnline}
        hasPendingWrites={syncMeta.hasPendingWrites}
        onOpenTeamModal={canView('settings') ? () => handleNavigateToSettings('team') : undefined}
        onOpenSettings={canView('settings') ? handleNavigateToSettings : undefined}
        totalVerses={activeBookTotalVerses}
        isSuperAdmin={isSuperAdmin}
        previewRoleMode={previewRoleMode}
        onTogglePreviewRole={setPreviewRoleMode}
        backendMode={backendMode}
        onSignOut={signOut}
        availableRoles={availableRoles}
        onChangeRole={(newRole) => {
          setActiveRole(newRole);
          setCurrentUser((u) => (u ? { ...u, role: newRole } : null));
        }}
        unreadNotificationCount={twoLevelNotifications.totalUnreadCount}
        openBookNotificationItems={twoLevelNotifications.openBookItems}
        otherBookNotificationSummaries={twoLevelNotifications.otherBookSummaries}
        onNavigateToNotificationTarget={handleNavigateToNotificationTarget}
        onMarkNotificationThreadRead={handleMarkThreadItemRead}
        onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
        onOpenNotificationsHistory={() => setActiveTab('notifications')}
      />

      <div className="workspace">
        {/* Sidebar */}
        <Sidebar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          pendingQueueCount={pendingCount}
          committeePendingCount={committeePendingCount}
          finalPendingCount={finalPendingCount}
          unreadNotificationsCount={twoLevelNotifications.totalUnreadCount}
          team={team}
          currentUser={currentUser || undefined}
          currentBook={currentBook}
          completedVerses={activeBookCompletedVerses}
          totalVerses={activeBookTotalVerses}
          onOpenHelp={() => setShowHelp(true)}
          onOpenTeamModal={canView('settings') ? () => handleNavigateToSettings('team') : undefined}
          onToggleFloatingProgress={() => setShowFloatingProgress((v) => !v)}
          bgTheme={bgTheme}
          onSelectBgTheme={setBgTheme}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={handleToggleSidebar}
        />

        {/* Main Content Area in Full-Width Viewport Aligned to Browser Edge */}
        <div className="main-viewport">
          <main className={`main-content ${activeTab === 'security' ? 'main-content--wide' : ''}`}>
          {/* Offline / Queued-Sync Banner */}
          {(!isOnline || syncMeta.hasPendingWrites) && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.6rem',
                padding: '0.55rem 0.9rem',
                marginBottom: '0.75rem',
                borderRadius: '0.5rem',
                backgroundColor: !isOnline ? 'rgba(245, 158, 11, 0.12)' : 'rgba(59, 130, 246, 0.12)',
                border: `1px solid ${!isOnline ? 'rgba(245, 158, 11, 0.35)' : 'rgba(59, 130, 246, 0.35)'}`,
                color: !isOnline ? '#fbbf24' : '#60a5fa',
                fontSize: '0.78rem',
                fontWeight: 500,
                lineHeight: 1.4
              }}
            >
              {!isOnline ? (
                <WifiOff size={15} style={{ flexShrink: 0 }} />
              ) : (
                <RefreshCw size={15} className="animate-spin" style={{ flexShrink: 0 }} />
              )}
              <span>
                {!isOnline
                  ? 'Offline Mode — Viewing cached data & canonical KJV scripture. Any comments or approvals you submit are saved locally and will automatically sync when internet returns.'
                  : 'Back online — syncing queued offline edits with Cloud Firestore…'}
              </span>
            </div>
          )}

          {/* Mobile / Tablet responsive tabs (RBAC-Gated) */}
          <div className="mobile-tabs">
            {canView('focus') && (
              <button
                type="button"
                className={activeTab === 'focus' ? 'active' : ''}
                onClick={() => setActiveTab('focus')}
              >
                <Eye size={16} /> Focus
              </button>
            )}
            <button
              type="button"
              className={activeTab === 'notifications' ? 'active' : ''}
              onClick={() => setActiveTab('notifications')}
              style={{ position: 'relative' }}
            >
              <Bell size={16} /> Notifications
              {twoLevelNotifications.totalUnreadCount > 0 && (
                <span
                  style={{
                    fontSize: '0.625rem',
                    fontWeight: 800,
                    backgroundColor: '#ef4444',
                    color: '#ffffff',
                    padding: '0 5px',
                    borderRadius: '9999px',
                    lineHeight: '15px'
                  }}
                >
                  {twoLevelNotifications.totalUnreadCount}
                </span>
              )}
            </button>
            {canView('settings') && (
              <button
                type="button"
                className={activeTab === 'settings' || activeTab === 'drafter' ? 'active' : ''}
                onClick={() => setActiveTab('settings')}
              >
                <Sliders size={16} /> Settings
              </button>
            )}
            {canView('analytics') && (
              <button
                type="button"
                className={activeTab === 'analytics' ? 'active' : ''}
                onClick={() => setActiveTab('analytics')}
              >
                <BarChart3 size={16} /> Analytics
              </button>
            )}
          </div>

          {activeTab === 'focus' && currentVerse && (
            isMobile ? (
              <MobileFocusView
                verse={currentVerse}
                currentIndex={currentVerseIndex}
                totalInChapter={verses.length}
                allChapterVerses={verses}
                currentBook={currentBook}
                currentUser={currentUser}
                team={team}
                bookCompletedCount={activeBookCompletedVerses}
                bookTotalCount={activeBookTotalVerses}
                onNextVerse={() => {
                  if (currentVerseIndex < verses.length - 1) {
                    setCurrentVerseIndex((idx) => idx + 1);
                  }
                }}
                onPrevVerse={() => {
                  if (currentVerseIndex > 0) {
                    setCurrentVerseIndex((idx) => idx - 1);
                  }
                }}
                onSelectVerseIndex={(idx) => setCurrentVerseIndex(idx)}
                onApproveVerse={handleApproveVerse}
                onAddComment={handlePostComment}
                onOpenWhatsApp={(v) => setWhatsAppVerse(v)}
                onNavigateTab={setActiveTab}
                onApproveConsensus={handleApproveConsensus}
                onSubmitFinal={(verseKey, finalReading) => handleSubmitFinal(verseKey, finalReading, 'Y')}
                onSelectUserRole={(newRole) => {
                  setCurrentUser((u) => u ? { ...u, role: newRole } : null);
                }}
                onDeleteComment={handleDeleteComment}
                onUnlockVerse={hasAdminAccess ? handleUnlockVerse : undefined}
                unreadByVerse={twoLevelNotifications.unreadByVerseInOpenBook}
                focusDisciplineTarget={focusDisciplineTarget}
                onMarkVerseDisciplineRead={handleMarkVerseDisciplineRead}
              />
            ) : (
              <FocusModeCard
                verse={currentVerse}
                currentIndex={currentVerseIndex}
                totalInChapter={verses.length}
                allChapterVerses={verses}
                currentBook={currentBook}
                currentUser={currentUser}
                team={team}
                bookCompletedCount={activeBookCompletedVerses}
                bookTotalCount={activeBookTotalVerses}
                onNextVerse={() => {
                  if (currentVerseIndex < verses.length - 1) {
                    setCurrentVerseIndex((idx) => idx + 1);
                  }
                }}
                onPrevVerse={() => {
                  if (currentVerseIndex > 0) {
                    setCurrentVerseIndex((idx) => idx - 1);
                  }
                }}
                onSelectVerseIndex={(idx) => setCurrentVerseIndex(idx)}
                onApproveVerse={handleApproveVerse}
                onAddComment={handlePostComment}
                onRequestEdit={handlePostComment}
                onOpenWhatsApp={(v) => setWhatsAppVerse(v)}
                onOpenShortcuts={() => setShowHelp(true)}
                onNavigateTab={setActiveTab}
                onSelectUserRole={(newRole) => {
                  setCurrentUser((u) => u ? { ...u, role: newRole } : null);
                }}
                onApproveConsensus={handleApproveConsensus}
                onRequestReReview={handleRequestReReview}
                onSubmitFinal={(verseKey, finalReading) => handleSubmitFinal(verseKey, finalReading, 'Y')}
                onOpenPicker={() => setShowBookModal(true)}
                onInitBook={handleInitBookSheet}
                onDeleteComment={handleDeleteComment}
                onUnlockVerse={hasAdminAccess ? handleUnlockVerse : undefined}
                unreadByVerse={twoLevelNotifications.unreadByVerseInOpenBook}
                focusDisciplineTarget={focusDisciplineTarget}
                onMarkVerseDisciplineRead={handleMarkVerseDisciplineRead}
              />
            )
          )}

          {activeTab === 'committee' && (
            <CommitteeChamber
              verses={verses}
              currentBook={currentBook}
              team={team}
              currentUser={currentUser}
              onApproveConsensus={handleApproveConsensus}
              onRequestReReview={handleRequestReReview}
            />
          )}

          {activeTab === 'final' && (
            <FinalEditorView
              verses={verses}
              currentBook={currentBook}
              team={team}
              currentUser={currentUser}
              onSubmitFinal={(verseKey, finalReading) => handleSubmitFinal(verseKey, finalReading, 'Y')}
            />
          )}

          {(activeTab === 'settings' || activeTab === 'drafter') && (
            isMobile ? (
              <MobileSettingsView
                currentBook={currentBook}
                books={books}
                team={team}
                verses={verses}
                currentChapter={currentChapter}
                completedVerses={activeBookCompletedVerses}
                initialSubTab={settingsSubTab}
                onSaveMember={handleSaveMember}
                onSyncProtections={handleSyncProtections}
                onInitBook={handleInitBookSheet}
                onRefreshData={reloadData}
                onImportSuccess={handleImportSuccess}
                onNavigateToFocus={() => setActiveTab('focus')}
                isLiveConnected={isLiveConnected}
                onOpenConnectionModal={() => setShowConnectionModal(true)}
              />
            ) : isTablet ? (
              <TabletSettingsView
                currentBook={currentBook}
                books={books}
                team={team}
                verses={verses}
                currentChapter={currentChapter}
                completedVerses={activeBookCompletedVerses}
                initialSubTab={settingsSubTab}
                onSaveMember={handleSaveMember}
                onSyncProtections={handleSyncProtections}
                onInitBook={handleInitBookSheet}
                onRefreshData={reloadData}
                onImportSuccess={handleImportSuccess}
                onNavigateToFocus={() => setActiveTab('focus')}
                isLiveConnected={isLiveConnected}
                onOpenConnectionModal={() => setShowConnectionModal(true)}
              />
            ) : (
              <SettingsView
                currentBook={currentBook}
                books={books}
                team={team}
                verses={verses}
                currentChapter={currentChapter}
                completedVerses={activeBookCompletedVerses}
                initialSubTab={settingsSubTab}
                onSaveMember={handleSaveMember}
                onSyncProtections={handleSyncProtections}
                onInitBook={handleInitBookSheet}
                onRefreshData={reloadData}
                onImportSuccess={handleImportSuccess}
                onNavigateToFocus={() => setActiveTab('focus')}
                isLiveConnected={isLiveConnected}
                onOpenConnectionModal={() => setShowConnectionModal(true)}
              />
            )
          )}

          {activeTab === 'analytics' && activeBookAnalytics && (
            isMobile ? (
              <MobileAnalyticsView
                analytics={activeBookAnalytics}
                currentBook={currentBook}
                team={team}
                availableBooks={books}
                onNavigateToSettings={() => {
                  setSettingsSubTab('books');
                  setActiveTab('settings');
                }}
                onRefresh={reloadData}
              />
            ) : isTablet ? (
              <TabletAnalyticsView
                analytics={activeBookAnalytics}
                currentBook={currentBook}
                team={team}
                availableBooks={books}
                onNavigateToSettings={() => {
                  setSettingsSubTab('books');
                  setActiveTab('settings');
                }}
                onRefresh={reloadData}
              />
            ) : (
              <AnalyticsView
                analytics={activeBookAnalytics}
                currentBook={currentBook}
                team={team}
                availableBooks={books}
                onNavigateToSettings={() => {
                  setSettingsSubTab('books');
                  setActiveTab('settings');
                }}
                onRefresh={reloadData}
              />
            )
          )}

          {activeTab === 'notifications' && (
            <NotificationsView
              currentBook={currentBook}
              totalUnreadCount={twoLevelNotifications.totalUnreadCount}
              openBookItems={twoLevelNotifications.openBookItems}
              otherBookSummaries={twoLevelNotifications.otherBookSummaries}
              commentsHistory={recentNotificationHistory.comments}
              approvalsHistory={recentNotificationHistory.approvals}
              combinedHistory={recentNotificationHistory.combined}
              threads={activityThreads}
              userNotifState={userNotifState}
              onNavigateToTarget={handleNavigateToNotificationTarget}
              onOpenBook={(book) => {
                if (book.toLowerCase() !== currentBook.toLowerCase()) {
                  setVerses([]);
                  setAnalytics(null);
                  setCurrentVerseIndex(0);
                }
                setCurrentBook(book);
                setActiveTab('focus');
              }}
              onMarkAllRead={handleMarkAllNotificationsRead}
            />
          )}

          {activeTab === 'security' && hasAdminAccess && (
            <SecurityConsole
              team={team}
              currentUser={currentUser}
              onNavigateToTab={setActiveTab}
            />
          )}
        </main>
        </div>
      </div>

      {/* Native Mobile Bottom Navigation Bar (Thumb Zone for <= 640px) */}
      <MobileBottomNav
        activeTab={activeTab}
        onTabChange={setActiveTab}
        pendingCount={pendingCount}
        unreadNotificationsCount={twoLevelNotifications.totalUnreadCount}
        currentBook={currentBook}
        currentUser={currentUser || undefined}
        team={team}
        completedVerses={activeBookCompletedVerses}
        totalVerses={activeBookTotalVerses}
        bgTheme={bgTheme}
        onSelectBgTheme={setBgTheme}
        onOpenBookModal={() => setShowBookModal(true)}
        onOpenHelp={() => setShowHelp(true)}
        onOpenAssistant={() => setShowAssistant(true)}
        onToggleFloatingProgress={() => setShowFloatingProgress((v) => !v)}
        onOpenTeamModal={canView('settings') ? () => handleNavigateToSettings('team') : undefined}
      />

      {/* WhatsApp Modal */}
      {whatsAppVerse && (
        <WhatsAppModal
          verse={whatsAppVerse}
          book={currentBook}
          team={team}
          onClose={() => setWhatsAppVerse(null)}
        />
      )}

      {/* Help & Keyboard Shortcuts Modal */}
      {showHelp && <HelpModal onClose={() => setShowHelp(false)} />}

      {/* Google Sheet Connection Modal */}
      {showConnectionModal && (
        <ConnectionModal
          onClose={() => setShowConnectionModal(false)}
          onConnected={reloadData}
        />
      )}

      {/* Global Smart Assistant Drawer */}
      {showAssistant && currentVerse && (
        <SmartAssistantDrawer
          isOpen={showAssistant}
          onClose={() => setShowAssistant(false)}
          verse={currentVerse}
          currentBook={currentBook}
          currentUser={currentUser}
          team={team}
          allChapterVerses={verses}
        />
      )}

      {/* Bible Book & Chapter Selector Modal (YouVersion Style) */}
      <BookChapterModal
        isOpen={showBookModal}
        onClose={() => setShowBookModal(false)}
        currentBook={currentBook}
        currentChapter={currentChapter}
        onSelect={(b, c) => {
          if (b.toLowerCase() !== currentBook.toLowerCase()) {
            setVerses([]);
            setAnalytics(null);
            setCurrentVerseIndex(0);
          }
          setCurrentBook(b);
          setCurrentChapter(c);
        }}
        availableBooks={books}
        unreadByBook={twoLevelNotifications.unreadByBook}
      />

      {/* Team Directory & Role Management Modal (Task 4.3) */}
      <TeamManagementModal
        isOpen={showTeamModal}
        onClose={() => setShowTeamModal(false)}
        team={team}
        onSaveMember={handleSaveMember}
        onSyncProtections={handleSyncProtections}
      />

      {/* Floating Book Progress Card with Blast Entrance & 6s Auto-Close */}
      <FloatingBookProgress
        book={currentBook}
        completedVerses={activeBookCompletedVerses}
        totalVerses={activeBookTotalVerses}
        isOpen={showFloatingProgress}
        onClose={() => setShowFloatingProgress(false)}
      />
    </div>
  );
};

export const App: React.FC = () => {
  const [syncedTeam, setSyncedTeam] = useState<TeamMember[]>(() => {
    if (getBackendMode() === 'firestore') return [];
    const bundle = getCachedInitialBundle('Romans', 1);
    return bundle?.team || [];
  });

  return (
    <AuthProvider team={syncedTeam}>
      <AppContent onTeamSync={setSyncedTeam} />
    </AuthProvider>
  );
};

export default App;
