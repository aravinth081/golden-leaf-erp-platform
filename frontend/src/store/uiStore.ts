// ──────────────────────────────────────────────────
// Golden Leaf Finance — Zustand UI Store
// Global UI state management
// ──────────────────────────────────────────────────

import { create } from 'zustand';
import { canSwitchAllBranches } from '../types/auth.types';

export interface Toast {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  title: string;
  message?: string;
  duration?: number;
}

interface UIStore {
  // Sidebar
  isSidebarOpen: boolean;
  isSidebarCollapsed: boolean;
  toggleSidebar: () => void;
  setSidebarOpen: (open: boolean) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;

  // Loading
  globalLoading: boolean;
  loadingMessage: string;
  setGlobalLoading: (loading: boolean, message?: string) => void;

  // Toasts
  toasts: Toast[];
  addToast: (toast: Omit<Toast, 'id'>) => void;
  removeToast: (id: string) => void;

  // Modal
  activeModal: string | null;
  modalData: unknown;
  openModal: (modalId: string, data?: unknown) => void;
  closeModal: () => void;

  // Session expiration prompt
  isSessionExpiredModalOpen: boolean;
  setSessionExpiredModalOpen: (open: boolean) => void;

  // Mobile
  isMobile: boolean;
  setIsMobile: (isMobile: boolean) => void;

  // Selected branch (unified viewing state: 'all' for ALL mode or physical branch.id for SINGLE mode)
  selectedBranchId: string | null;
  setSelectedBranchId: (branchId: string | null) => void;
}

const SELECTED_BRANCH_STORAGE_KEY = 'glf_selected_branch_id';
const RECENT_TOAST_TIMESTAMPS = new Map<string, number>();

const getSessionStorageSafe = (): Storage | undefined => {
  if (typeof window !== 'undefined' && window.sessionStorage) return window.sessionStorage;
  if (typeof globalThis !== 'undefined' && (globalThis as any).sessionStorage) {
    return (globalThis as any).sessionStorage;
  }
  return undefined;
};

const getLocalStorageSafe = (): Storage | undefined => {
  if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  if (typeof globalThis !== 'undefined' && (globalThis as any).localStorage) {
    return (globalThis as any).localStorage;
  }
  return undefined;
};

const readSessionAuthUser = (): { role: string; homeBranch: string | null; homeBranchName: string | null } | null => {
  try {
    const storage = getSessionStorageSafe();
    const local = getLocalStorageSafe();
    const rawAuth =
      storage?.getItem('glf-session-auth') ||
      storage?.getItem('glf_user_session') ||
      local?.getItem('glf-auth') ||
      local?.getItem('glf_user_session');
    if (!rawAuth) return null;
    const parsed = JSON.parse(rawAuth);
    const user = parsed?.state?.user || parsed?.user || parsed;
    if (!user) return null;
    const role = String(user?.customClaims?.role || user?.role || '').toLowerCase();
    const claimBranch =
      user?.customClaims?.homeBranchId ||
      user?.customClaims?.branchId ||
      user?.branchId;
    const claimBranchName =
      user?.customClaims?.homeBranchName ||
      user?.customClaims?.branchName ||
      user?.branchName;
    return {
      role,
      homeBranch: claimBranch && String(claimBranch).trim() ? String(claimBranch).trim() : null,
      homeBranchName: claimBranchName && String(claimBranchName).trim() ? String(claimBranchName).trim() : null,
    };
  } catch {
    return null;
  }
};

const readSessionSelectedBranchId = (): string | null => {
  try {
    const session = getSessionStorageSafe();
    const local = getLocalStorageSafe();
    const authSession = readSessionAuthUser();
    const canAll = authSession
      ? canSwitchAllBranches(authSession.role, authSession.homeBranch, authSession.homeBranchName)
      : false;

    // Single-branch locked roles (Branch Manager, single-branch CRO, etc.) strictly lock to their homeBranch
    if (authSession && !canAll) {
      return authSession.homeBranch;
    }

    const saved =
      session?.getItem(SELECTED_BRANCH_STORAGE_KEY) ||
      local?.getItem(SELECTED_BRANCH_STORAGE_KEY);
    if (saved && saved.trim()) return saved.trim();

    if (authSession) {
      if (canAll) {
        return 'all';
      }
      if (authSession.homeBranch) {
        return authSession.homeBranch;
      }
    }
  } catch {
    // Ignore storage read errors in non-browser contexts
  }
  return null;
};

const writeSessionSelectedBranchId = (branchId: string | null): void => {
  try {
    const session = getSessionStorageSafe();
    const local = getLocalStorageSafe();
    for (const store of [session, local]) {
      if (!store) continue;
      if (branchId && branchId.trim()) {
        store.setItem(SELECTED_BRANCH_STORAGE_KEY, branchId.trim());
      } else {
        store.removeItem(SELECTED_BRANCH_STORAGE_KEY);
      }
    }
  } catch {
    // Ignore storage write errors
  }
};

const getInitialIsMobile = () => (typeof window !== 'undefined' ? window.innerWidth < 1024 : false);

export const useUIStore = create<UIStore>()((set, get) => {
  const isMobileInitial = getInitialIsMobile();
  const initialBranchId = readSessionSelectedBranchId();
  return {
    // Sidebar
    isSidebarOpen: !isMobileInitial,
    isSidebarCollapsed: false,
    toggleSidebar: () => set((s) => ({ isSidebarOpen: !s.isSidebarOpen })),
    setSidebarOpen: (open) => set({ isSidebarOpen: open }),
    setSidebarCollapsed: (collapsed) => set({ isSidebarCollapsed: collapsed }),

    // Loading
    globalLoading: false,
    loadingMessage: '',
    setGlobalLoading: (loading, message = '') =>
      set({ globalLoading: loading, loadingMessage: message }),

    // Toasts
    toasts: [],
    addToast: (toast) => {
      const dedupeKey = `${toast.type}|${toast.title}|${toast.message || ''}`;
      const now = Date.now();
      const prevAt = RECENT_TOAST_TIMESTAMPS.get(dedupeKey);
      if (prevAt !== undefined && now - prevAt < 1500) {
        return;
      }
      RECENT_TOAST_TIMESTAMPS.set(dedupeKey, now);
      if (RECENT_TOAST_TIMESTAMPS.size > 40) {
        for (const [k, ts] of RECENT_TOAST_TIMESTAMPS.entries()) {
          if (now - ts > 5000) RECENT_TOAST_TIMESTAMPS.delete(k);
        }
      }

      const id = `toast-${now}-${Math.random().toString(36).slice(2)}`;
      const isWelcomeToast = toast.title?.toLowerCase().startsWith('welcome');
      const newToast = { ...toast, id, duration: toast.duration ?? (isWelcomeToast ? 2000 : 5000) };
      set((s) => ({ toasts: [...s.toasts, newToast] }));

      // Auto-remove after duration
      setTimeout(() => {
        get().removeToast(id);
      }, newToast.duration);
    },
    removeToast: (id) =>
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

    // Modal
    activeModal: null,
    modalData: null,
    openModal: (modalId, data) => set({ activeModal: modalId, modalData: data }),
    closeModal: () => set({ activeModal: null, modalData: null }),

    // Session expiration prompt
    isSessionExpiredModalOpen: false,
    setSessionExpiredModalOpen: (open) => set({ isSessionExpiredModalOpen: open }),

    // Mobile
    isMobile: isMobileInitial,
    setIsMobile: (isMobile) => set({ isMobile }),

    // Selected branch
    selectedBranchId: initialBranchId,
    setSelectedBranchId: (branchId) => {
      let normalized = branchId && branchId.trim() ? branchId.trim() : null;
      if (normalized !== null) {
        const authSession = readSessionAuthUser();
        const canAll = authSession
          ? canSwitchAllBranches(authSession.role, authSession.homeBranch, authSession.homeBranchName)
          : true;
        if (authSession && !canAll && authSession.homeBranch) {
          normalized = authSession.homeBranch;
        } else if (normalized.toLowerCase() === 'all') {
          normalized = 'all';
        }
      }
      if (get().selectedBranchId === normalized) {
        writeSessionSelectedBranchId(normalized);
        return;
      }
      writeSessionSelectedBranchId(normalized);
      set({ selectedBranchId: normalized });
    },
  };
});
