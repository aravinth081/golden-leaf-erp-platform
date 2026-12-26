// ──────────────────────────────────────────────────
// Golden Leaf Finance — App Entry Point
// ──────────────────────────────────────────────────

import React, { useEffect } from 'react';
import { RouterProvider } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import { router } from './routes/AppRouter';
import { ToastContainer, ErrorBoundary } from './components/ui';
import { SessionExpiredModal } from './components/security/SessionExpiredModal';
import { useAuthListener } from './hooks/useAuthListener';
import { fetchBranchesFromSupabase } from './services/branchService';
import { goldLoanService } from './services/goldLoanService';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000, // 5 minutes
      retry: 2,
      refetchOnWindowFocus: false,
    },
  },
});

const AppInner: React.FC = () => {
  // Listen to Firebase Auth state changes and sync with Zustand store
  useAuthListener();

  // Fetch branches from Supabase on mount and keep daily Gobichettipalayam gold rate synced
  useEffect(() => {
    fetchBranchesFromSupabase().catch((err) =>
      console.warn('[App] Initial branches load warning:', err)
    );
    goldLoanService.ensureDailyGoldRateSynced().catch(() => {});

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        goldLoanService.ensureDailyGoldRateSynced().catch(() => {});
      }
    }, 5 * 60 * 1000);

    return () => window.clearInterval(intervalId);
  }, []);

  return (
    <>
      <RouterProvider router={router} />
      <ToastContainer />
      <SessionExpiredModal onLoginAgain={() => void router.navigate('/login', { replace: true })} />
    </>
  );
};

const App: React.FC = () => {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <QueryClientProvider client={queryClient}>
          <AppInner />
        </QueryClientProvider>
      </MotionConfig>
    </ErrorBoundary>
  );
};

export default App;

