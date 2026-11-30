import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  signInWithPopup,
  signOut as fbSignOut,
  onAuthStateChanged
} from 'firebase/auth';
import { auth, db, googleProvider, isFirebaseConfigured } from '../services/firebase';
import { setApiAuthToken, fetchPermissionsApi, savePermissionsApi, clearVerseCache } from '../services/api';
import {
  subscribeFirestoreTeam,
  subscribeFirestoreRbac,
  saveFirestorePermissions,
  getBackendMode
} from '../services/firestoreService';
import type {
  TeamMember,
  AuthUser,
  AccessLevel,
  GovernedModule,
  TeamPermissionsMap
} from '../types';
import { DEFAULT_MEMBER_PERMISSIONS } from '../types';

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  authUser: AuthUser | null;
  currentUser: TeamMember | null;
  isLoading: boolean;
  error: string | null;
  unregisteredEmail: string | null;
  isSuperAdmin: boolean;
  previewRoleMode: boolean;
  setPreviewRoleMode: (enabled: boolean) => void;
  firestoreTeam: TeamMember[] | null;
  showPinModal: boolean;
  activeRole: string;
  availableRoles: string[];
  permissions: TeamPermissionsMap;
  hasAdminAccess: boolean;
  getModuleAccess: (module: GovernedModule, memberEmail?: string) => AccessLevel;
  canEdit: (module: GovernedModule, memberEmail?: string) => boolean;
  canView: (module: GovernedModule, memberEmail?: string) => boolean;
  updatePermissions: (newMap: TeamPermissionsMap) => Promise<boolean>;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  verifyAdminPin: (pin: string) => boolean;
  dismissPinModal: () => void;
  setActiveRole: (role: string) => void;
  clearError: () => void;
}

// Persist single AuthContext identity across Vite HMR reloads so child consumers never lose provider binding
const GLOBAL_AUTH_CONTEXT_KEY = '__glbc_auth_context__';
const AuthContext: React.Context<AuthContextValue | null> =
  ((globalThis as Record<string, unknown>)[GLOBAL_AUTH_CONTEXT_KEY] as React.Context<AuthContextValue | null> | undefined) ??
  createContext<AuthContextValue | null>(null);
(globalThis as Record<string, unknown>)[GLOBAL_AUTH_CONTEXT_KEY] = AuthContext;

const ADMIN_EMAILS: string[] = (import.meta.env.VITE_ADMIN_EMAIL || '')
  .split(',')
  .map((e: string) => e.trim().toLowerCase())
  .filter(Boolean);

const ADMIN_PIN: string = (import.meta.env.VITE_ADMIN_PIN || '1234').trim();

// =============================================================================
// LAYMAN EXPLANATION FOR AUTH VERSION MIGRATION:
// Whenever we make major changes to the authentication system (like adding
// Google Sign-In or fixing session security), bumping this version stamp tells
// every device (phone or laptop) to clear old legacy cached users/sessions
// and force a clean, secure Google login.
// =============================================================================
const CURRENT_AUTH_RELEASE_VERSION = 'glbc_auth_v2.3_firestore_role_sync';

const ALL_ROLES = [
  'Drafter',
  'Technical Reviewer',
  'Style & Language Reviewer',
  'Orthographic Reviewer',
  'Theological Reviewer',
  'Committee',
  'Final Editor'
];

interface AuthProviderProps {
  children: React.ReactNode;
  team: TeamMember[];
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children, team }) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [idToken, setIdToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [unregisteredEmail, setUnregisteredEmail] = useState<string | null>(null);

  const [isSuperAdmin, setIsSuperAdmin] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('glbc_super_admin') === 'true' || Boolean(localStorage.getItem('glbc_super_admin_email'));
    } catch {
      return false;
    }
  });
  const [previewRoleMode, setPreviewRoleMode] = useState<boolean>(false);
  const [showPinModal, setShowPinModal] = useState<boolean>(false);
  const [activeRoleOverride, setActiveRoleOverride] = useState<string | null>(null);
  const [firestoreTeam, setFirestoreTeam] = useState<TeamMember[] | null>(() => {
    // Offline-only fallback: hydrate last live team roster from localStorage so
    // returning members aren't locked out while offline; live onSnapshot replaces it when online.
    if (typeof window !== 'undefined' && typeof navigator !== 'undefined' && !navigator.onLine) {
      try {
        const cached = localStorage.getItem('glbc_cached_team');
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      } catch {}
    }
    return null;
  });
  const [isTeamResolved, setIsTeamResolved] = useState<boolean>(false);
  const [rbacAdminEmails, setRbacAdminEmails] = useState<string[]>(ADMIN_EMAILS);

  // Purge any leftover legacy/demo session keys on startup
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.removeItem('glbc_demo_user');
      const storedVersion = localStorage.getItem('glbc_auth_release_version');
      if (storedVersion !== CURRENT_AUTH_RELEASE_VERSION) {
        localStorage.removeItem('glbc_active_member');
        localStorage.removeItem('glbc_legacy_user');
        localStorage.removeItem('glbc_demo_user');
        localStorage.setItem('glbc_auth_release_version', CURRENT_AUTH_RELEASE_VERSION);
      }
    } catch (e) {
      console.warn('Storage migration notice:', e);
    }
  }, []);

  const [permissionsMap, setPermissionsMap] = useState<TeamPermissionsMap>(() => {
    try {
      const stored = localStorage.getItem('glbc_rbac_permissions');
      return stored ? JSON.parse(stored) : {};
    } catch (e) {
      return {};
    }
  });

  // Fetch initial permissions from Sheets only when in legacy Google Sheets mode;
  // in Firebase mode, subscribeFirestoreRbac loads settings/rbac directly in real time.
  useEffect(() => {
    if (getBackendMode() === 'firestore') return;
    let isMounted = true;
    fetchPermissionsApi().then((res) => {
      if (isMounted && res.success && res.permissions) {
        setPermissionsMap(res.permissions);
      }
    });
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!db || !firebaseUser) {
      setFirestoreTeam(null);
      setIsTeamResolved(false);
      return;
    }

    // If offline at startup, hydrate cached team roster immediately while waiting for reconnection
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      try {
        const cached = localStorage.getItem('glbc_cached_team');
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setFirestoreTeam(parsed);
            setIsTeamResolved(true);
          }
        }
      } catch {}
    }

    const unsubTeam = subscribeFirestoreTeam(
      (members) => {
        setIsTeamResolved(true);
        if (members.length > 0) {
          setFirestoreTeam(members);
          try {
            localStorage.setItem('glbc_cached_team', JSON.stringify(members));
          } catch {}
        } else {
          setFirestoreTeam(null);
        }
      },
      () => {
        // Offline / uncached snapshot error: keep cached team if available
        try {
          const cached = localStorage.getItem('glbc_cached_team');
          if (cached) {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed) && parsed.length > 0) {
              setFirestoreTeam(parsed);
              setIsTeamResolved(true);
            }
          }
        } catch {}
      }
    );

    const unsubRbac = subscribeFirestoreRbac(({ permissions, adminEmails }) => {
      if (permissions && Object.keys(permissions).length > 0) {
        setPermissionsMap(permissions);
        try {
          localStorage.setItem('glbc_rbac_permissions', JSON.stringify(permissions));
        } catch {}
      }
      if (adminEmails && adminEmails.length > 0) {
        setRbacAdminEmails(Array.from(new Set([...ADMIN_EMAILS, ...adminEmails])));
      }
    });

    return () => {
      unsubTeam();
      unsubRbac();
    };
  }, [firebaseUser]);

  const effectiveTeam = useMemo<TeamMember[]>(() => {
    return firestoreTeam && firestoreTeam.length > 0 ? firestoreTeam : team;
  }, [firestoreTeam, team]);

  const clearError = useCallback(() => {
    setError(null);
    setUnregisteredEmail(null);
  }, []);

  // Listen to Firebase auth changes
  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setIsLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setIsLoading(true);
      if (user) {
        try {
          const token = await user.getIdToken();
          setIdToken(token);
          setApiAuthToken(token);
        } catch (err) {
          console.warn('Could not fetch ID token (possibly offline):', err);
        }
        const emailLower = (user.email || '').toLowerCase().trim();
        try {
          const savedAdminEmail = localStorage.getItem('glbc_super_admin_email');
          if (savedAdminEmail && savedAdminEmail !== emailLower) {
            localStorage.removeItem('glbc_super_admin_email');
            sessionStorage.removeItem('glbc_super_admin');
            setIsSuperAdmin(false);
          } else if (savedAdminEmail === emailLower) {
            sessionStorage.setItem('glbc_super_admin', 'true');
            setIsSuperAdmin(true);
          }
        } catch {}
        setFirebaseUser(user);
      } else {
        setFirebaseUser(null);
        setIdToken(null);
        setApiAuthToken(null);
        setIsSuperAdmin(false);
        sessionStorage.removeItem('glbc_super_admin');
        try {
          localStorage.removeItem('glbc_super_admin_email');
        } catch {}
        setShowPinModal(false);
      }
      setIsLoading(false);
    });

    const handleOnlineReconnect = async () => {
      if (auth?.currentUser) {
        try {
          const refreshed = await auth.currentUser.getIdToken(true);
          setIdToken(refreshed);
          setApiAuthToken(refreshed);
        } catch (err) {
          console.warn('Token refresh on reconnect notice:', err);
        }
      }
    };
    window.addEventListener('online', handleOnlineReconnect);

    return () => {
      unsubscribe();
      window.removeEventListener('online', handleOnlineReconnect);
    };
  }, []);

  // Check email registration & admin status when user or effectiveTeam list changes
  useEffect(() => {
    if (!firebaseUser) return;

    const email = (firebaseUser.email || '').toLowerCase().trim();
    if (!email) return;

    // Check if user is in designated admin emails
    const isAdminEmail = ADMIN_EMAILS.includes(email) || rbacAdminEmails.includes(email);

    // Find match in effective team config
    const matched = effectiveTeam.find(
      (m) => m.email && m.email.toLowerCase().trim() === email && m.active
    );

    if (!matched && !isAdminEmail) {
      // Do not falsely lock out a returning user offline before team data resolves
      if (!isTeamResolved && typeof navigator !== 'undefined' && !navigator.onLine) {
        setError('You are offline and your team profile has not been cached on this device yet. Please connect to the internet once to sync.');
        return;
      }
      if (!isTeamResolved && effectiveTeam.length === 0) {
        return;
      }
      setUnregisteredEmail(email);
      return;
    }

    setUnregisteredEmail(null);

    // If admin email, restore saved super admin elevation or prompt PIN once per session
    if (isAdminEmail && !isSuperAdmin) {
      const savedAdminEmail = (() => {
        try {
          return localStorage.getItem('glbc_super_admin_email');
        } catch {
          return null;
        }
      })();
      if (savedAdminEmail === email || sessionStorage.getItem('glbc_super_admin') === 'true') {
        setIsSuperAdmin(true);
      } else {
        setShowPinModal(true);
      }
    }
  }, [firebaseUser, effectiveTeam, isTeamResolved, isSuperAdmin, rbacAdminEmails]);

  // Construct AuthUser (P10 fix: Admin uses real Config roles unless Preview Any Role is explicitly toggled)
  const authUser = useMemo<AuthUser | null>(() => {
    if (!firebaseUser) return null;

    const email = (firebaseUser.email || '').toLowerCase().trim();
    const matched = effectiveTeam.find(
      (m) => m.email && m.email.toLowerCase().trim() === email && m.active
    ) || null;

    const isAdminEmail = ADMIN_EMAILS.includes(email) || rbacAdminEmails.includes(email);
    if (!matched && !isAdminEmail) {
      return null;
    }

    const realRoles = matched?.roles && matched.roles.length > 0
      ? matched.roles
      : matched?.role
      ? [matched.role]
      : ['Drafter'];

    const availableRoles = (isSuperAdmin && previewRoleMode) ? ALL_ROLES : realRoles;

    const effectiveRole = activeRoleOverride && availableRoles.includes(activeRoleOverride)
      ? activeRoleOverride
      : availableRoles[0];

    return {
      uid: firebaseUser.uid,
      email: firebaseUser.email,
      displayName: firebaseUser.displayName || matched?.name || 'Team Member',
      photoURL: firebaseUser.photoURL || null,
      idToken: idToken || undefined,
      isSuperAdmin,
      matchedMember: matched,
      activeRole: effectiveRole,
      availableRoles,
      realRoles,
      isPreviewMode: isSuperAdmin && previewRoleMode
    };
  }, [firebaseUser, effectiveTeam, isSuperAdmin, previewRoleMode, idToken, activeRoleOverride, rbacAdminEmails]);

  // Derive TeamMember for compatibility with existing components
  const currentUser = useMemo<TeamMember | null>(() => {
    if (!authUser) return null;

    if (authUser.matchedMember) {
      return {
        ...authUser.matchedMember,
        role: authUser.activeRole,
        roles: authUser.availableRoles,
        avatar: authUser.photoURL || authUser.matchedMember.avatar
      };
    }

    // Fallback for super admin without matching row in Config
    return {
      name: authUser.displayName || 'Super Admin',
      role: authUser.activeRole,
      phone: '',
      email: authUser.email || '',
      active: true,
      avatar: authUser.photoURL || undefined,
      roles: authUser.availableRoles
    };
  }, [authUser]);

  const signInWithGoogle = useCallback(async () => {
    clearError();
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setError('No internet connection detected. Please connect to the internet to sign in with Google.');
      return;
    }
    if (!isFirebaseConfigured || !auth || !googleProvider) {
      setError('Firebase authentication is not configured yet. Please check your .env credentials.');
      return;
    }

    setIsLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: any) {
      console.error('Firebase signInWithPopup error:', err);
      if (err.code === 'auth/network-request-failed' || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        setError('No internet connection detected. Please connect to the internet to sign in with Google.');
      } else if (err.code !== 'auth/popup-closed-by-user') {
        setError(err.message || 'Failed to sign in with Google. Please try again.');
      }
    } finally {
      setIsLoading(false);
    }
  }, [clearError]);

  const signOut = useCallback(async () => {
    clearError();
    setIsSuperAdmin(false);
    setPreviewRoleMode(false);
    sessionStorage.removeItem('glbc_super_admin');
    try {
      localStorage.removeItem('glbc_super_admin_email');
      localStorage.removeItem('glbc_demo_user');
    } catch {}
    setActiveRoleOverride(null);
    setShowPinModal(false);
    setApiAuthToken(null);
    clearVerseCache();
    try {
      for (let i = sessionStorage.length - 1; i >= 0; i--) {
        const k = sessionStorage.key(i);
        if (k && (k.startsWith('glbc_bundle_') || k.startsWith('glbc_verses_'))) {
          sessionStorage.removeItem(k);
        }
      }
    } catch {}

    if (auth) {
      try {
        await fbSignOut(auth);
      } catch (err) {
        console.error('Sign out error:', err);
      }
    }
  }, [clearError]);

  const verifyAdminPin = useCallback((pin: string): boolean => {
    if (pin.trim() === ADMIN_PIN) {
      setIsSuperAdmin(true);
      sessionStorage.setItem('glbc_super_admin', 'true');
      const email = (firebaseUser?.email || '').toLowerCase().trim();
      if (email) {
        try {
          localStorage.setItem('glbc_super_admin_email', email);
        } catch {}
      }
      setShowPinModal(false);
      return true;
    }
    return false;
  }, [firebaseUser?.email]);

  const dismissPinModal = useCallback(() => {
    setShowPinModal(false);
  }, []);

  const setActiveRole = useCallback((role: string) => {
    setActiveRoleOverride(role);
  }, []);

  const hasAdminAccess = useMemo<boolean>(() => {
    if (isSuperAdmin) return true;
    const userEmail = (authUser?.email || '').toLowerCase().trim();
    if (!userEmail) return false;
    if (ADMIN_EMAILS.includes(userEmail)) return true;
    const perm = permissionsMap[userEmail];
    return perm?.admin === 'edit';
  }, [isSuperAdmin, authUser?.email, permissionsMap]);

  const getModuleAccess = useCallback(
    (module: GovernedModule, memberEmail?: string): AccessLevel => {
      const targetEmail = (memberEmail || authUser?.email || '').toLowerCase().trim();
      if (!targetEmail) return DEFAULT_MEMBER_PERMISSIONS[module];

      // Super Admin is ALWAYS 'edit' across all modules
      if (isSuperAdmin && targetEmail === (authUser?.email || '').toLowerCase().trim()) {
        return 'edit';
      }
      if (ADMIN_EMAILS.includes(targetEmail)) {
        return 'edit';
      }

      const memberPerm = permissionsMap[targetEmail];
      if (memberPerm && memberPerm[module]) {
        return memberPerm[module];
      }

      return DEFAULT_MEMBER_PERMISSIONS[module];
    },
    [authUser?.email, isSuperAdmin, permissionsMap]
  );

  const canEdit = useCallback(
    (module: GovernedModule, memberEmail?: string): boolean => {
      return getModuleAccess(module, memberEmail) === 'edit';
    },
    [getModuleAccess]
  );

  const canView = useCallback(
    (module: GovernedModule, memberEmail?: string): boolean => {
      const level = getModuleAccess(module, memberEmail);
      return level === 'edit' || level === 'read';
    },
    [getModuleAccess]
  );

  const updatePermissions = useCallback(
    async (newMap: TeamPermissionsMap): Promise<boolean> => {
      try {
        setPermissionsMap(newMap);
        if (db && (getBackendMode() === 'firestore' || firestoreTeam !== null)) {
          const fsRes = await saveFirestorePermissions(
            newMap,
            rbacAdminEmails,
            authUser?.email || ADMIN_EMAILS[0] || 'admin'
          );
          if (fsRes.success) return true;
        }
        const res = await savePermissionsApi(newMap, authUser?.email || undefined);
        return res.success;
      } catch (err) {
        console.error('Failed to update permissions:', err);
        return false;
      }
    },
    [authUser?.email, firestoreTeam, rbacAdminEmails]
  );

  const value = useMemo(
    () => ({
      firebaseUser,
      authUser,
      currentUser,
      isLoading,
      error,
      unregisteredEmail,
      isSuperAdmin,
      previewRoleMode,
      setPreviewRoleMode,
      firestoreTeam,
      showPinModal,
      activeRole: authUser?.activeRole || 'Drafter',
      availableRoles: authUser?.availableRoles || [],
      permissions: permissionsMap,
      hasAdminAccess,
      getModuleAccess,
      canEdit,
      canView,
      updatePermissions,
      signInWithGoogle,
      signOut,
      verifyAdminPin,
      dismissPinModal,
      setActiveRole,
      clearError
    }),
    [
      firebaseUser,
      authUser,
      currentUser,
      isLoading,
      error,
      unregisteredEmail,
      isSuperAdmin,
      previewRoleMode,
      setPreviewRoleMode,
      firestoreTeam,
      showPinModal,
      permissionsMap,
      hasAdminAccess,
      getModuleAccess,
      canEdit,
      canView,
      updatePermissions,
      signInWithGoogle,
      signOut,
      verifyAdminPin,
      dismissPinModal,
      setActiveRole,
      clearError
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = (): AuthContextValue => {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
};
