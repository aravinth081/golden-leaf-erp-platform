// ──────────────────────────────────────────────────
// Golden Leaf Finance — Zustand UI Store
// Global UI state management
// ──────────────────────────────────────────────────

import { create } from 'zustand';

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

  // Mobile
  isMobile: boolean;
  setIsMobile: (isMobile: boolean) => void;

  // Selected branch (for Admin cross-branch views)
  selectedBranchId: string | null;
  setSelectedBranchId: (branchId: string | null) => void;
}

const SELECTED_BRANCH_STORAGE_KEY = 'glf_selected_branch_id';

const getSessionStorageSafe = (): Storage | undefined => {
  if (typeof window !== 'undefined' && window.sessionStorage) return window.sessionStorage;
  if (typeof globalThis !== 'undefined' && (globalThis as any).sessionStorage) {
    return (globalThis as any).sessionStorage;
  }
  return undefined;
};

const readSessionAuthUser = (): { role: string; homeBranch: string | null } | null => {
  try {
    const storage = getSessionStorageSafe();
    if (!storage) return null;
    const rawAuth = storage.getItem('glf-session-auth') || storage.getItem('glf_user_session');
    if (!rawAuth) return null;
    const parsed = JSON.parse(rawAuth);
    const user = parsed?.state?.user || parsed?.user || parsed;
    if (!user) return null;
    const role = String(user?.customClaims?.role || user?.role || '').toLowerCase();
    const claimBranch =
      user?.customClaims?.homeBranchId ||
      user?.customClaims?.branchId ||
      user?.branchId;
    return {
      role,
      homeBranch: claimBranch && String(claimBranch).trim() ? String(claimBranch).trim() : null,
    };
  } catch {
    return null;
  }
};

const readSessionSelectedBranchId = (): string | null => {
  try {
    const storage = getSessionStorageSafe();
    if (!storage) return null;

    const authSession = readSessionAuthUser();
    // Branch Manager is strictly locked to their assigned branch; ignore tampered/stale selectedBranchId
    if (authSession?.role === 'branch_manager') {
      return authSession.homeBranch;
    }

    const saved = storage.getItem(SELECTED_BRANCH_STORAGE_KEY);
    if (saved && saved.trim()) return saved.trim();

    if (authSession) {
      if (authSession.role === 'admin' || authSession.role === 'area_manager') {
        return authSession.homeBranch || 'all';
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
    const storage = getSessionStorageSafe();
    if (!storage) return;
    if (branchId && branchId.trim()) {
      storage.setItem(SELECTED_BRANCH_STORAGE_KEY, branchId.trim());
    } else {
      storage.removeItem(SELECTED_BRANCH_STORAGE_KEY);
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
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2)}`;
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

    // Mobile
    isMobile: isMobileInitial,
    setIsMobile: (isMobile) => set({ isMobile }),

    // Selected branch
    selectedBranchId: initialBranchId,
    setSelectedBranchId: (branchId) => {
      let normalized = branchId && branchId.trim() ? branchId.trim() : null;
      if (normalized !== null) {
        const authSession = readSessionAuthUser();
        if (authSession?.role === 'branch_manager' && authSession.homeBranch) {
          normalized = authSession.homeBranch;
        }
      }
      writeSessionSelectedBranchId(normalized);
      set({ selectedBranchId: normalized });
    },
  };
});
