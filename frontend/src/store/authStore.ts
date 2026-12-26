// ──────────────────────────────────────────────────
// Golden Leaf Finance — Zustand Auth Store
// Persistent authentication state management
// Rule: Page refresh NEVER logs out; only explicit logout clears session
// ──────────────────────────────────────────────────

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import {
  type AuthUser,
  type UserRole,
  canSwitchAllBranches,
  normalizeUserRole,
} from '../types';
import { useUIStore } from './uiStore';
import { markUserOffline, markUserOnline } from '../services/presenceService';
import { getStoredBranches } from '../services/branchService';
import { matchBranchId } from '../services/creditManagerService';

interface AuthStore {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
  sessionTimeout: number; // minutes
  lastActivity: number;

  // Actions
  setUser: (user: AuthUser | null) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  updateLastActivity: () => void;
  switchActiveBranch: (
    branchId: string,
    branchName?: string
  ) => { branchId: string; branchName: string } | null;
  logout: () => void;

  // Derived
  hasRole: (role: UserRole) => boolean;
  getBranchId: () => string | undefined;
}

// Helper to ensure role titles, custom claims and branch scope are consistent
const sanitizeUser = (user: AuthUser | null): AuthUser | null => {
  if (!user) return null;
  const clone = { ...user };

  // Normalize customClaims
  if (!clone.customClaims) {
    const rawRole = (clone as any).role || 'branch_manager';
    const bId = (clone as any).branchId;
    const bName = (clone as any).branchName;
    clone.customClaims = {
      role: normalizeUserRole(rawRole),
      companyId: 'default',
      branchId: bId,
      branchName: bName,
      homeBranchId: bId,
      homeBranchName: bName,
    };
  } else {
    clone.customClaims = { ...clone.customClaims };
    if (clone.customClaims.role) {
      clone.customClaims.role = normalizeUserRole(clone.customClaims.role);
    }
    if (clone.customClaims.branchId && !clone.customClaims.homeBranchId) {
      clone.customClaims.homeBranchId = clone.customClaims.branchId;
    }
    if (clone.customClaims.branchName && !clone.customClaims.homeBranchName) {
      clone.customClaims.homeBranchName = clone.customClaims.branchName;
    }
    if (clone.customClaims.role === 'branch_manager' && clone.customClaims.homeBranchId) {
      clone.customClaims.branchId = clone.customClaims.homeBranchId;
      if (clone.customClaims.homeBranchName) {
        clone.customClaims.branchName = clone.customClaims.homeBranchName;
      }
    }
  }

  if (clone.displayName) {
    if (clone.displayName.trim().toLowerCase() === 'agent' || clone.displayName.trim().toLowerCase() === 'collection agent') {
      clone.displayName = 'Customer Relationship Officer (CRO)';
    } else {
      clone.displayName = clone.displayName.replace(/collection\s*agent/gi, 'Customer Relationship Officer (CRO)').replace(/\bagent\b/gi, 'CRO');
    }
  } else if (clone.customClaims?.role === 'collection_agent') {
    clone.displayName = 'Customer Relationship Officer (CRO)';
  }
  return clone;
};

// Purge legacy persistent localStorage tokens so closing the tab forces re-login
try {
  if (typeof window !== 'undefined' && window.localStorage) {
    localStorage.removeItem('glf-auth');
    localStorage.removeItem('glf_user_session');
  }
} catch (e) {
  // Ignore in non-browser or sandbox environments
}

// Synchronously retrieve cached session from sessionStorage on frame 0 (tab-isolated)
const getInitialStoredAuth = (): { user: AuthUser | null; isAuthenticated: boolean } => {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const raw = sessionStorage.getItem('glf-session-auth') || sessionStorage.getItem('glf_user_session');
      if (raw) {
        const parsed = JSON.parse(raw);
        const rawUser = parsed.state?.user || parsed.user || parsed;
        const user = sanitizeUser(rawUser);
        const isAuth = parsed.state?.isAuthenticated ?? !!user;
        if (user && user.uid) {
          return { user, isAuthenticated: isAuth };
        }
      }
    }
  } catch (e) {
    console.warn('Failed to parse cached session auth:', e);
  }
  return { user: null, isAuthenticated: false };
};

const initialAuth = getInitialStoredAuth();

export const useAuthStore = create<AuthStore>()(
  persist(
    (set, get) => ({
      user: initialAuth.user,
      isAuthenticated: initialAuth.isAuthenticated,
      isLoading: false, // Frame-0 ready, no skeleton or auth flicker
      error: null,
      sessionTimeout: 15, // 15 minutes banking/finance inactivity timeout
      lastActivity: Date.now(),

      setUser: (rawUser) => {
        const prevUser = get().user;
        const user = sanitizeUser(rawUser);
        if (user) {
          const isNewUserLogin = !prevUser || prevUser.uid !== user.uid;
          const role = user.customClaims?.role;
          if (
            isNewUserLogin &&
            (canSwitchAllBranches(
              role,
              user.customClaims?.homeBranchId || user.customClaims?.branchId,
              user.customClaims?.homeBranchName || user.customClaims?.branchName
            ) ||
              role === 'admin' ||
              role === 'area_manager' ||
              role === 'hr_payroll_manager' ||
              String(role) === 'super_admin')
          ) {
            const persistedScope = useUIStore.getState().selectedBranchId;
            const currentBranch = String(user.customClaims?.branchId || '').trim();
            const homeBranch = String(user.customClaims?.homeBranchId || '').trim();
            const targetScope =
              persistedScope && persistedScope.trim()
                ? persistedScope.trim()
                : !currentBranch || currentBranch === homeBranch
                  ? 'all'
                  : currentBranch;
            if (targetScope === 'all') {
              user.customClaims = {
                ...user.customClaims,
                branchId: 'all',
                branchName: 'All Branches',
              };
            }
            useUIStore.getState().setSelectedBranchId(targetScope);
          } else if (user.customClaims?.branchId) {
            useUIStore.getState().setSelectedBranchId(user.customClaims.branchId);
          }
          try {
            sessionStorage.setItem('glf_user_session', JSON.stringify(user));
          } catch (e) {
            console.warn('Failed to cache session user:', e);
          }
          useUIStore.getState().setSessionExpiredModalOpen(false);
          void markUserOnline(user);
        } else {
          if (prevUser) {
            void markUserOffline(prevUser);
          }
          try {
            sessionStorage.removeItem('glf_user_session');
            sessionStorage.removeItem('glf-session-auth');
          } catch (e) {
            console.warn('Failed to remove session user:', e);
          }
          useUIStore.getState().setSelectedBranchId(null);
        }
        set({
          user,
          isAuthenticated: !!user,
          isLoading: false,
          error: null,
          lastActivity: Date.now(),
        });
      },

      setLoading: (isLoading) => set({ isLoading }),

      setError: (error) => set({ error, isLoading: false }),

      updateLastActivity: () => {
        const now = Date.now();
        // Throttle state update to at most once per 15 seconds to prevent component re-render thrashing
        if (now - get().lastActivity > 15000) {
          set({ lastActivity: now });
        }
      },

      // Switch active operating branch for roles with All-Branch Access (Admin, Area Mgr, HR, BM, CM, Multi-Branch CRO)
      switchActiveBranch: (branchId, branchName) => {
        const current = get().user;
        if (!current) return null;
        const currentRole = current.customClaims?.role || (current as any).role;
        const checkBranchId =
          current.customClaims?.homeBranchId || current.customClaims?.branchId;
        const checkBranchName =
          current.customClaims?.homeBranchName || current.customClaims?.branchName;
        if (!canSwitchAllBranches(currentRole, checkBranchId, checkBranchName)) {
          return null;
        }

        const storedBranches = (() => {
          try {
            return getStoredBranches();
          } catch {
            return [];
          }
        })();

        const isAllBranchesTarget = !branchId || branchId.trim().toLowerCase() === 'all';
        const matched = !isAllBranchesTarget
          ? storedBranches.find(
              (b) =>
                matchBranchId(branchId, b.id) ||
                matchBranchId(branchId, b.code) ||
                matchBranchId(branchId, b.name)
            )
          : undefined;

        const resolvedId = isAllBranchesTarget ? 'all' : matched?.id || branchId;
        const resolvedName = isAllBranchesTarget
          ? 'All Branches'
          : matched?.name || branchName || resolvedId;

        const prevClaimBranch = String(current.customClaims?.branchId || '').trim().toLowerCase();
        const prevSelected = String(useUIStore.getState().selectedBranchId || '').trim().toLowerCase();
        const changed =
          prevClaimBranch !== resolvedId.trim().toLowerCase() ||
          prevSelected !== resolvedId.trim().toLowerCase();

        const nextUser: AuthUser = {
          ...current,
          customClaims: {
            ...current.customClaims,
            homeBranchId:
              current.customClaims?.homeBranchId || current.customClaims?.branchId,
            homeBranchName:
              current.customClaims?.homeBranchName || current.customClaims?.branchName,
            branchId: resolvedId,
            branchName: resolvedName,
          },
        };

        try {
          if (typeof window !== 'undefined' && window.sessionStorage) {
            sessionStorage.setItem('glf_user_session', JSON.stringify(nextUser));
          }
        } catch {
          // Ignore in non-browser contexts
        }

        useUIStore.getState().setSelectedBranchId(resolvedId);
        set({ user: nextUser, lastActivity: Date.now() });

        if (changed && typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
          window.dispatchEvent(
            new CustomEvent('glf-branch-switched', {
              detail: { branchId: resolvedId, branchName: resolvedName },
            })
          );
          window.dispatchEvent(
            new CustomEvent('glf-branch-changed', {
              detail: { branchId: resolvedId, branchName: resolvedName },
            })
          );
        }

        return { branchId: resolvedId, branchName: resolvedName, changed } as {
          branchId: string;
          branchName: string;
          changed?: boolean;
        };
      },

      // Terminate active session and purge storage
      logout: () => {
        const prevUser = get().user;
        if (prevUser) {
          void markUserOffline(prevUser);
        }
        try {
          if (typeof window !== 'undefined') {
            sessionStorage.removeItem('glf-session-auth');
            sessionStorage.removeItem('glf_user_session');
            localStorage.removeItem('glf-auth');
            localStorage.removeItem('glf_user_session');
          }
          useUIStore.getState().setSelectedBranchId(null);
        } catch (e) {
          console.warn('Failed to clear auth storage on logout:', e);
        }
        set({
          user: null,
          isAuthenticated: false,
          isLoading: false,
          error: null,
          lastActivity: Date.now(),
        });
      },

      hasRole: (role) => {
        const currentRole = get().user?.customClaims?.role;
        if (!currentRole) return false;
        return normalizeUserRole(currentRole) === normalizeUserRole(role);
      },

      getBranchId: () => {
        const u = get().user;
        if (u?.customClaims?.role === 'branch_manager') {
          return u.customClaims.homeBranchId || u.customClaims.branchId || undefined;
        }
        return u?.customClaims?.branchId || useUIStore.getState().selectedBranchId || undefined;
      },
    }),
    {
      name: 'glf-session-auth',
      storage: createJSONStorage(() => sessionStorage),
      partialize: (state) => ({
        user: state.user,
        isAuthenticated: state.isAuthenticated,
        sessionTimeout: state.sessionTimeout,
      }),
    }
  )
);
