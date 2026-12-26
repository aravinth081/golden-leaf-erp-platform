// ──────────────────────────────────────────────────
// Golden Leaf Finance — Main Responsive App Layout
// Seamless support across Mobile (320-768px), Laptop (769-1440px) & Large Monitor (1441px+)
// ──────────────────────────────────────────────────

import React, { useEffect } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { clsx } from 'clsx';
import { Sidebar } from '../components/layout/Sidebar';
import { TopBar } from '../components/layout/TopBar';
import { SessionTimeoutManager } from '../components/security/SessionTimeoutManager';
import { useAuthStore, useUIStore } from '../store';
import { usePlatformSmoothScroll } from '../hooks/usePlatformSmoothScroll';
import { scrollBehaviorFor } from '../utils/scrollBehavior';
import {
  checkUserAccessEligibility,
  purgeClientAuthSessionForRevokedUser,
  subscribeToAccountRevocationEvents,
} from '../services/employeeOffboardingSecurityService';
import { markUserOffline } from '../services/presenceService';

export const AppLayout: React.FC = () => {
  const isSidebarCollapsed = useUIStore((s) => s.isSidebarCollapsed);
  const isMobile = useUIStore((s) => s.isMobile);
  const setIsMobile = useUIStore((s) => s.setIsMobile);
  const setSidebarOpen = useUIStore((s) => s.setSidebarOpen);
  const location = useLocation();
  const navigate = useNavigate();
  const currentUser = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);

  // Real-time forced logout across all tabs/devices when employee transitions to RELIEVED / DISABLED
  useEffect(() => {
    if (!currentUser) return;

    const triggerForcedLogout = (lock: any) => {
      try {
        void markUserOffline(currentUser);
      } catch {}
      purgeClientAuthSessionForRevokedUser(lock || null);
      logout();
      navigate('/account-deactivated', { replace: true });
    };

    const initialCheck = checkUserAccessEligibility(currentUser);
    if (!initialCheck.allowed) {
      triggerForcedLogout(initialCheck.lockRecord || null);
      return;
    }

    return subscribeToAccountRevocationEvents(
      (lock) => triggerForcedLogout(lock),
      () => useAuthStore.getState().user
    );
  }, [currentUser, logout, navigate]);

  // Mount platform-wide natural mouse scroll and 4-way keyboard arrow navigation
  usePlatformSmoothScroll();

  // Reset scroll position on route change, or smoothly scroll to target section hash
  useEffect(() => {
    try {
      const reducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (location.hash && location.hash.length > 1) {
        const targetId = decodeURIComponent(location.hash.slice(1));
        const targetEl = document.getElementById(targetId);
        if (targetEl) {
          targetEl.scrollIntoView({
            behavior: scrollBehaviorFor(false, reducedMotion),
            block: 'start',
          });
          return;
        }
      }
      const mainEl = document.getElementById('main-content-scroll');
      if (mainEl) {
        mainEl.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      }
    } catch {
      // Safe fallback
    }
  }, [location.pathname, location.hash]);

  // Responsive viewport detection
  useEffect(() => {
    const handleResize = () => {
      const mobile = window.innerWidth < 1024;
      if (useUIStore.getState().isMobile !== mobile) {
        setIsMobile(mobile);
        if (mobile) {
          setSidebarOpen(false);
        }
      }
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [setIsMobile, setSidebarOpen]);

  const sidebarWidth = isMobile ? 0 : isSidebarCollapsed ? 0 : 260;

  return (
    <div className="h-[100dvh] print:h-auto w-full bg-[#F8FAFC] print:bg-white overflow-hidden print:overflow-visible flex print:block relative">
      {/* Accessible skip link for keyboard users */}
      <a
        href="#main-content-scroll"
        className="print:hidden sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:bg-[#D4AF37] focus:text-[#0B1F3A] focus:font-bold focus:rounded-xl focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]"
      >
        Skip to main content
      </a>

      {/* Sidebar (handles desktop fixed and mobile/tablet slide-in drawer) */}
      <Sidebar />

      {/* Main content area */}
      <div
        className={clsx(
          "transition-[margin-left] print:transition-none duration-300 flex-1 h-[100dvh] print:h-auto flex flex-col print:block min-w-0 overflow-hidden print:overflow-visible print:!ml-0",
          isMobile || isSidebarCollapsed ? "ml-0" : "ml-0 lg:ml-[260px]"
        )}
        style={{ marginLeft: isMobile ? 0 : sidebarWidth }}
      >
        <TopBar />
        <main
          id="main-content-scroll"
          tabIndex={-1}
          role="main"
          className="px-2.5 sm:px-6 lg:px-8 xl:px-10 py-3 sm:py-6 print:p-0 print:m-0 w-full flex-1 overflow-y-auto overflow-x-hidden print:overflow-visible custom-scrollbar min-h-0 min-w-0 outline-none overscroll-y-contain scroll-pt-20"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          <div className="w-full max-w-[1600px] print:max-w-none mx-auto">
            <Outlet />
          </div>
        </main>
      </div>

      {/* Institutional Security: Inactivity Session Timeout Manager */}
      <SessionTimeoutManager />
    </div>
  );
};

export default AppLayout;
