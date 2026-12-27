// ──────────────────────────────────────────────────
// Golden Leaf Finance — App Router Configuration
// Strict Role-Based Access Control (RBAC) Routing Engine
// ──────────────────────────────────────────────────

import React, { Suspense, useState, useEffect } from 'react';
import { createBrowserRouter, Navigate, useRouteError, useNavigate, useLocation, Link } from 'react-router-dom';
import { AlertTriangle, RefreshCcw, Home } from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { AuthLayout } from '../layouts/AuthLayout';
import { ProtectedRoute } from '../components/guards/ProtectedRoute';
import { PageSkeleton, ErrorBoundary } from '../components/ui';
import { useAuthStore } from '../store';
import { getRoleLandingPath, normalizeUserRole } from '../types';
import { isDailyClosingEnabledForRole } from '../utils/featureFlags';
import {
  lazyWithRetry,
  clearLazyModuleCache,
  isModuleLoadError,
  recoverFromChunkError,
  canAutoRecoverFromChunkError,
} from '../utils/lazyWithRetry';

// Auth Pages
import LoginPage from '../modules/auth/LoginPage';
const AccountDeactivatedPage = lazyWithRetry(() => import('../modules/auth/AccountDeactivatedPage'), 'account-deactivated');
const ForgotPasswordPage = lazyWithRetry(() => import('../modules/auth/ForgotPasswordPage'), 'forgot-password');

// Role Dashboards
const AdminDashboard = lazyWithRetry(() => import('../modules/dashboard/AdminDashboard'), 'dashboard/admin');
const BranchDashboard = lazyWithRetry(() => import('../modules/dashboard/BranchDashboard'), 'dashboard/branch');
const CreditDashboard = lazyWithRetry(() => import('../modules/dashboard/CreditDashboard'), 'dashboard/credit');
const AgentDashboard = lazyWithRetry(() => import('../modules/dashboard/AgentDashboard'), 'dashboard/agent');
const HRPayrollDashboardPage = lazyWithRetry(() => import('../modules/hr/HRPayrollDashboardPage'), 'hr-payroll');
const HRCrossVerificationDashboardPage = lazyWithRetry(
  () => import('../modules/hr/verification/HRCrossVerificationDashboardPage'),
  'hr/cross-verification'
);
const HRLiveAttendanceDashboardPage = lazyWithRetry(
  () => import('../modules/hr/attendance/LiveAttendanceDashboardPage'),
  'hr-attendance/live'
);
const HRDailyAttendanceRegisterPage = lazyWithRetry(
  () => import('../modules/hr/attendance/DailyAttendanceRegisterPage'),
  'hr-attendance/register'
);
const HREmployeeCheckInOutPage = lazyWithRetry(
  () => import('../modules/hr/attendance/EmployeeCheckInOutPage'),
  'hr-attendance/check-in-out'
);
const HRMonthlyAttendancePage = lazyWithRetry(
  () => import('../modules/hr/attendance/MonthlyAttendancePage'),
  'hr-attendance/monthly'
);
const HRLateEarlyManagementPage = lazyWithRetry(
  () => import('../modules/hr/attendance/LateEarlyManagementPage'),
  'hr-attendance/late-early'
);
const HROvertimeManagementPage = lazyWithRetry(
  () => import('../modules/hr/attendance/OvertimeManagementPage'),
  'hr-attendance/overtime'
);
const HRAttendanceCorrectionsPage = lazyWithRetry(
  () => import('../modules/hr/attendance/AttendanceCorrectionRequestsPage'),
  'hr-attendance/corrections'
);
const HRShiftRosterManagementPage = lazyWithRetry(
  () => import('../modules/hr/attendance/ShiftRosterManagementPage'),
  'hr-attendance/shifts'
);
const HRLeaveManagementPage = lazyWithRetry(
  () => import('../modules/hr/attendance/HRLeaveManagementPage'),
  'hr-attendance/leave'
);
const HRAttendanceReportsPage = lazyWithRetry(
  () => import('../modules/hr/attendance/AttendanceReportsPage'),
  'hr-attendance/reports'
);

const EmployeeManagementDashboardPage = lazyWithRetry(
  () => import('../modules/hr/employees/EmployeeManagementDashboardPage'),
  'employee-management/overview'
);
const EmployeeDirectoryPage = lazyWithRetry(
  () => import('../modules/hr/employees/EmployeeDirectoryPage'),
  'employee-management/directory'
);
const EmployeeOnboardingPage = lazyWithRetry(
  () => import('../modules/hr/employees/EmployeeOnboardingPage'),
  'employee-management/onboarding'
);
const AdminOfferLettersPage = lazyWithRetry(
  () => import('../modules/hr/employees/AdminOfferLettersPage'),
  'employee-management/offer-letters'
);
const EmployeeOfferPortalPage = lazyWithRetry(
  () => import('../modules/onboarding/EmployeeOfferPortalPage'),
  'offer-portal'
);
const VerifyOfferLetterPage = lazyWithRetry(
  () => import('../modules/onboarding/VerifyOfferLetterPage'),
  'verify-offer'
);
const EmployeeDocumentsKYCPage = lazyWithRetry(
  () => import('../modules/hr/employees/EmployeeDocumentsKYCPage'),
  'employee-management/documents'
);
const EmployeePerformancePage = lazyWithRetry(
  () => import('../modules/hr/employees/EmployeePerformancePage'),
  'employee-management/performance'
);
const EmployeeExitOffboardingPage = lazyWithRetry(
  () => import('../modules/hr/employees/EmployeeExitOffboardingPage'),
  'employee-management/exit'
);
const EmployeeReportsCenterPage = lazyWithRetry(
  () => import('../modules/hr/employees/EmployeeReportsCenterPage'),
  'employee-management/reports'
);

// Admin Modules
const InvestorListPage = lazyWithRetry(() => import('../modules/investor/InvestorListPage'), 'investors');
const FDListPage = lazyWithRetry(() => import('../modules/fd/FDListPage'), 'fixed-deposits');
const FDRateSlabPage = lazyWithRetry(() => import('../modules/fd/FDRateSlabPage'), 'fixed-deposits/rates');
const GroupLoanRateSlabsPage = lazyWithRetry(() => import('../modules/admin/GroupLoanRateSlabsPage'), 'admin/loans/rate-slabs');
const GoldLoanRateSlabsPage = lazyWithRetry(() => import('../modules/admin/GoldLoanRateSlabsPage'), 'admin/loans/gold-rate-slabs');
const BusinessLoanRateSlabsPage = lazyWithRetry(() => import('../modules/admin/BusinessLoanRateSlabsPage'), 'admin/loans/business-rate-slabs');
const RateRevisionHistoryPage = lazyWithRetry(() => import('../modules/admin/RateRevisionHistoryPage'), 'admin/loans/rate-history');
const LoanConfigAuditLogsPage = lazyWithRetry(() => import('../modules/admin/LoanConfigAuditLogsPage'), 'admin/loans/rate-audit-logs');
const FDReferralPage = lazyWithRetry(() => import('../modules/fd/FDReferralPage'), 'fixed-deposits/referral');
const BusinessLoanPage = lazyWithRetry(() => import('../modules/loans/business/BusinessLoanPage'), 'business-loans');
const GoldLoanPage = lazyWithRetry(() => import('../modules/loans/gold/GoldLoanPage'), 'gold-loans');
const GroupLoanWorkspacePage = lazyWithRetry(() => import('../modules/loans/group/GroupLoanWorkspacePage'), 'group-loans');
const BranchListPage = lazyWithRetry(() => import('../modules/branch/BranchListPage'), 'branches');
const BranchDashboardPage = lazyWithRetry(() => import('../modules/branch/BranchDashboardPage'), 'branches/detail');
const EmployeeListPage = lazyWithRetry(() => import('../modules/employee/EmployeeListPage'), 'employees');
const SystemMonitoringPage = lazyWithRetry(() => import('../modules/monitoring/SystemMonitoringPage'), 'monitoring');
const AuditLogPage = lazyWithRetry(() => import('../modules/audit/AuditLogPage'), 'audit-logs');
const SettingsPage = lazyWithRetry(() => import('../modules/settings/SettingsPage'), 'settings');

// Admin Monitoring Pages
const CustomerMonitoringPage = lazyWithRetry(() => import('../modules/customer/CustomerMonitoringPage'), 'monitoring/customers');
const LoanMonitoringPage = lazyWithRetry(() => import('../modules/loan/LoanMonitoringPage'), 'monitoring/loans');
const SanctionLetterPage = lazyWithRetry(() => import('../modules/loan/SanctionLetterPage'), 'monitoring/sanction');
const CollectionMonitoringPage = lazyWithRetry(() => import('../modules/collection/CollectionMonitoringPage'), 'monitoring/collections');
const AttendanceMonitoringPage = lazyWithRetry(() => import('../modules/attendance/AttendanceMonitoringPage'), 'monitoring/attendance');

// Admin Roles & Security Pages
const RolesPermissionsPage = lazyWithRetry(() => import('../modules/employee/RolesPermissionsPage'), 'roles');
const StaffProfileManagementPage = lazyWithRetry(() => import('../modules/admin/StaffProfileManagementPage'), 'admin/staff-profiles');
const CompensationManagementPage = lazyWithRetry(() => import('../modules/admin/CompensationManagementPage'), 'admin/compensation');
const MyPayslipsPage = lazyWithRetry(() => import('../modules/employee/MyPayslipsPage'), 'my-payslips');
const SecurityPage = lazyWithRetry(() => import('../modules/settings/SecurityPage'), 'settings/security');

// Branch Manager & Operations Modules
const CustomerListPage = lazyWithRetry(() => import('../modules/customer/CustomerListPage'), 'customers');
const CustomerProfilePage = lazyWithRetry(() => import('../modules/customer/CustomerProfilePage'), 'customers/profile');
const CustomerRegistrationPage = lazyWithRetry(() => import('../modules/customer/CustomerRegistrationPage'), 'customer/registration');
const ClientManagementDashboard = lazyWithRetry(() => import('../modules/customer/ClientManagementDashboard'), 'client/management');
const CollectionGroupsPage = lazyWithRetry(() => import('../modules/collection/CollectionGroupsPage'), 'collections/groups');
const DailyClosingPage = lazyWithRetry(() => import('../modules/collection/DailyClosingPage'), 'collections/closing');
const TotalGroupClosingPage = lazyWithRetry(() => import('../modules/collection/TotalGroupClosingPage'), 'collections/total-group-closing');
const GroupSwitchingPage = lazyWithRetry(() => import('../modules/collection/GroupSwitchingPage'), 'collections/group-switching');
const ProfitAnalyticsPage = lazyWithRetry(() => import('../modules/dashboard/ProfitAnalyticsPage'), 'dashboard/profit');
const PrintingPage = lazyWithRetry(() => import('../modules/printing/PrintingPage'), 'printing');

// Credit Manager Verification Module
const CreditVerificationPage = lazyWithRetry(() => import('../modules/approval/CreditVerificationPage'), 'credit/verification');
const ApprovalQueuePage = lazyWithRetry(() => import('../modules/approval/ApprovalQueuePage'), 'approval/queue');

// Collections Modules (Weekly, Advance, Pending, History, Dashboard)
const CollectionsDashboard = lazyWithRetry(() => import('../modules/collection/CollectionsDashboard'), 'collections');
const WeeklyCollectionPage = lazyWithRetry(() => import('../modules/collection/WeeklyCollectionPage'), 'collections/weekly');
const AdvanceCollectionPage = lazyWithRetry(() => import('../modules/collection/AdvanceCollectionPage'), 'collections/advance');
const PendingCollectionPage = lazyWithRetry(() => import('../modules/collection/PendingCollectionPage'), 'collections/pending');
const CollectionListPage = lazyWithRetry(() => import('../modules/collection/CollectionListPage'), 'collections/history');
const DemandCollectionPage = lazyWithRetry(() => import('../modules/collection/DemandCollectionPage'), 'demand/collection');
const LateCollectionPage = lazyWithRetry(() => import('../modules/collection/LateCollectionPage'), 'collections/late');
const EODPage = lazyWithRetry(() => import('../modules/collection/EODPage'), 'collections/eod');

// Common & Shared Modules
const AttendancePage = lazyWithRetry(() => import('../modules/attendance/AttendancePage'), 'attendance');
const ReportViewPage = lazyWithRetry(() => import('../modules/reports/ReportViewPage'), 'reports/view');
const ReportsPage = lazyWithRetry(() => import('../modules/reports/ReportsPage'), 'reports');
const ClientSearchPage = lazyWithRetry(() => import('../modules/search/ClientSearchPage'), 'search');
const LocateCenterPage = lazyWithRetry(() => import('../modules/search/LocateCenterPage'), 'locate-center');
const ResetPasswordPage = lazyWithRetry(() => import('../modules/employee/ResetPasswordPage'), 'reset-password');

const EmployeeDirectoryOrLegacy: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const role = normalizeUserRole(user?.customClaims?.role);
  if (role === 'hr_payroll_manager') {
    return <Navigate to="/employee-management/directory" replace />;
  }
  return <EmployeeListPage />;
};

const AttendanceReportRoute: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const role = normalizeUserRole(user?.customClaims?.role);
  if (role === 'hr_payroll_manager' || role === 'admin') {
    return <Navigate to="/employee-management/attendance-reports" replace />;
  }
  return <ReportViewPage />;
};

// Role-Aware Dynamic Dashboard Router for 10 Enterprise Roles
const DashboardRouter: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const role = user?.customClaims?.role;

  if (!user || !role) {
    return <PageSkeleton />;
  }

  const normalizedRole = normalizeUserRole(role);

  switch (normalizedRole) {
    case 'admin':
    case 'area_manager':
      return <AdminDashboard />;
    case 'hr_payroll_manager':
      return <HRCrossVerificationDashboardPage />;
    case 'branch_manager':
    case 'accountant':
      return <BranchDashboard />;
    case 'credit_manager':
    case 'auditor':
      return <CreditDashboard />;
    case 'collection_agent':
    case 'recovery_officer':
      return <AgentDashboard />;
    default:
      return <BranchDashboard />;
  }
};

const RouteErrorBoundary: React.FC = () => {
  const error = useRouteError() as any;
  const navigate = useNavigate();
  const location = useLocation();
  const user = useAuthStore((s) => s.user);
  const targetDashboard = getRoleLandingPath(user?.customClaims?.role);
  const isChunkError = isModuleLoadError(error);
  const [isAutoReloading, setIsAutoReloading] = useState(false);

  useEffect(() => {
    if (!isChunkError || !canAutoRecoverFromChunkError()) return;
    let cancelled = false;
    setIsAutoReloading(true);
    const timerId = setTimeout(() => {
      void recoverFromChunkError().then((triggered) => {
        if (!cancelled && !triggered) {
          setIsAutoReloading(false);
        }
      });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timerId);
    };
  }, [isChunkError]);

  const handleRetry = () => {
    clearLazyModuleCache();
    if (isChunkError) {
      setIsAutoReloading(true);
      void recoverFromChunkError({ force: true }).then((triggered) => {
        if (!triggered) setIsAutoReloading(false);
      });
      return;
    }
    // Retry route rendering within client router smoothly without disruptive full browser reload
    navigate(location.pathname + location.search, { replace: true });
  };

  const handleGoDashboard = () => {
    clearLazyModuleCache();
    if (isChunkError) {
      setIsAutoReloading(true);
      void recoverFromChunkError({ targetPath: targetDashboard, force: true }).then((triggered) => {
        if (!triggered) setIsAutoReloading(false);
      });
      return;
    }
    navigate(targetDashboard, { replace: true });
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-[50vh] py-16 px-6 font-sans">
      <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center mb-4 text-[#D4AF37]">
        {isAutoReloading ? (
          <RefreshCcw size={28} className="animate-spin text-[#D4AF37]" />
        ) : (
          <AlertTriangle size={30} />
        )}
      </div>
      <h3 className="text-xl font-bold text-[#0F1F38] tracking-tight mb-2">
        {isAutoReloading
          ? 'Updating Application...'
          : isChunkError
          ? 'Page Resource Notice'
          : 'Navigation Interrupted'}
      </h3>
      <p className="text-xs sm:text-sm text-[#64748B] text-center max-w-md mb-6 leading-relaxed">
        {isAutoReloading
          ? 'Loading the latest dashboard modules smoothly...'
          : isChunkError
          ? 'A newer optimized module is available. Click below to load the updated view smoothly.'
          : error?.message || 'A temporary transition glitch occurred. Click below to proceed smoothly.'}
      </p>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={handleRetry}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#162D4A] text-white font-bold text-xs uppercase tracking-wider shadow-md transition-all cursor-pointer active:scale-[0.98]"
        >
          <RefreshCcw size={14} className={isAutoReloading ? 'animate-spin' : ''} />
          Try Again
        </button>
        <button
          type="button"
          onClick={handleGoDashboard}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#C9A227] text-[#0B1F3A] font-bold text-xs uppercase tracking-wider shadow-md transition-all cursor-pointer active:scale-[0.98]"
        >
          <Home size={14} />
          Return to Dashboard
        </button>
      </div>
    </div>
  );
};

const SuspenseWrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const targetDashboard = getRoleLandingPath(user?.customClaims?.role);

  return (
    <ErrorBoundary
      resetKey={location.pathname + location.search}
      onNavigateDashboard={() => {
        navigate(targetDashboard, { replace: true });
      }}
    >
      <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
    </ErrorBoundary>
  );
};

const RootRoute: React.FC = () => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const user = useAuthStore((s) => s.user);
  if (isAuthenticated && user) {
    const target = getRoleLandingPath(user.customClaims?.role);
    return <Navigate to={target} replace />;
  }
  return <LoginPage />;
};

const UnauthorizedFallback: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const target = getRoleLandingPath(user?.customClaims?.role);

  return (
    <div className="flex flex-col items-center justify-center py-20 font-body">
      <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center mb-4 text-amber-600">
        <span className="text-3xl">🔒</span>
      </div>
      <h1 className="text-2xl font-display font-bold text-[#0B1F3A]">Access Restricted</h1>
      <p className="mt-2 text-sm text-gray-500 max-w-sm text-center">
        Your role does not possess authorization to access this panel. Please navigate to your permitted dashboard.
      </p>
      <Link
        to={target}
        className="mt-6 px-6 py-2.5 rounded-[10px] bg-[#D4AF37] hover:bg-[#C9A227] text-white font-semibold text-xs transition-colors shadow-sm"
      >
        Return to Authorized Dashboard
      </Link>
    </div>
  );
};

const CatchAllRedirect: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const target = getRoleLandingPath(user?.customClaims?.role);
  return <Navigate to={target} replace />;
};

export const router = createBrowserRouter([
  // Auth routes
  {
    element: <AuthLayout />,
    errorElement: <RouteErrorBoundary />,
    children: [
      {
        path: '/',
        element: <RootRoute />,
      },
      {
        path: '/login',
        element: <LoginPage />,
      },
      {
        path: '/forgot-password',
        element: <SuspenseWrapper><ForgotPasswordPage /></SuspenseWrapper>,
      },
      {
        path: '/account-deactivated',
        element: <SuspenseWrapper><AccountDeactivatedPage /></SuspenseWrapper>,
      },
      {
        path: '/verify-offer',
        element: <SuspenseWrapper><VerifyOfferLetterPage /></SuspenseWrapper>,
      },
      {
        path: '/verify-offer/:token',
        element: <SuspenseWrapper><VerifyOfferLetterPage /></SuspenseWrapper>,
      },
      {
        path: '/offer-portal',
        element: <SuspenseWrapper><EmployeeOfferPortalPage /></SuspenseWrapper>,
      },
      {
        path: '/offer-portal/:token',
        element: <SuspenseWrapper><EmployeeOfferPortalPage /></SuspenseWrapper>,
      },
    ],
  },

  // Protected application routes
  {
    element: (
      <ProtectedRoute>
        <AppLayout />
      </ProtectedRoute>
    ),
    errorElement: <RouteErrorBoundary />,
    children: [
      // Shared Universal Dashboard Route (Automatically adapts to user's role)
      {
        path: '/dashboard',
        element: <SuspenseWrapper><DashboardRouter /></SuspenseWrapper>,
      },
      {
        path: '/admin',
        element: <Navigate to="/dashboard" replace />,
      },
      {
        path: '/hr',
        element: <Navigate to="/hr-payroll" replace />,
      },
      {
        path: '/branch',
        element: <Navigate to="/dashboard" replace />,
      },
      {
        path: '/credit',
        element: <Navigate to="/dashboard" replace />,
      },
      {
        path: '/credit-manager',
        element: <Navigate to="/dashboard" replace />,
      },
      {
        path: '/agent',
        element: <Navigate to="/dashboard" replace />,
      },

      // ── HR & PAYROLL FINANCE SUITE (COMPANY-WIDE) ──
      {
        path: '/hr-payroll',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager']}>
            <SuspenseWrapper><HRPayrollDashboardPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },

      // ── ADMIN EXCLUSIVE & MULTI-BRANCH ROUTES ──
      // ── INVESTOR & FIXED DEPOSIT (FD) MODULES ──
      {
        path: '/investors',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'area_manager']}>
            <SuspenseWrapper><InvestorListPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/fixed-deposits',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager', 'area_manager', 'branch_manager']}>
            <SuspenseWrapper><FDListPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/fixed-deposits/rates',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'area_manager']}>
            <SuspenseWrapper><FDRateSlabPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/fixed-deposits/referral',
        element: (
          <ProtectedRoute
            allowedRoles={['area_manager', 'branch_manager', 'credit_manager', 'collection_agent']}
            deniedRoles={['admin']}
            deniedRedirectTo="/fixed-deposits"
          >
            <SuspenseWrapper><FDReferralPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },

      // ── GROUP LOANS, BUSINESS LOANS & GOLD LOANS MODULES ──
      {
        path: '/loans',
        element: <Navigate to="/loans/business" replace />,
      },
      {
        path: '/loans/group',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager', 'area_manager', 'branch_manager', 'credit_manager', 'collection_agent']}>
            <SuspenseWrapper><GroupLoanWorkspacePage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/loans/business',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager', 'area_manager', 'branch_manager', 'credit_manager', 'collection_agent']}>
            <SuspenseWrapper><BusinessLoanPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/loans/gold',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager', 'area_manager', 'branch_manager', 'credit_manager', 'collection_agent']}>
            <SuspenseWrapper><GoldLoanPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/admin/loans/rate-slabs',
        element: (
          <ProtectedRoute allowedRoles={['admin']}>
            <SuspenseWrapper><GroupLoanRateSlabsPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/admin/loans/gold-rate-slabs',
        element: (
          <ProtectedRoute allowedRoles={['admin']}>
            <SuspenseWrapper><GoldLoanRateSlabsPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/admin/loans/business-rate-slabs',
        element: (
          <ProtectedRoute allowedRoles={['admin']}>
            <SuspenseWrapper><BusinessLoanRateSlabsPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/admin/loans/rate-history',
        element: (
          <ProtectedRoute allowedRoles={['admin']}>
            <SuspenseWrapper><RateRevisionHistoryPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/admin/loans/rate-audit-logs',
        element: (
          <ProtectedRoute allowedRoles={['admin']}>
            <SuspenseWrapper><LoanConfigAuditLogsPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/companies',
        element: <Navigate to="/dashboard" replace />,
      },
      {
        path: '/branches',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'area_manager', 'auditor']}>
            <SuspenseWrapper><BranchListPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/branches/add',
        element: (
          <ProtectedRoute allowedRoles={['admin']}>
            <SuspenseWrapper><BranchListPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/branches/edit',
        element: (
          <ProtectedRoute allowedRoles={['admin']}>
            <SuspenseWrapper><BranchListPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/branches/:branchId/dashboard',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'area_manager', 'auditor']}>
            <SuspenseWrapper><BranchDashboardPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/admin/branches/:branchId/dashboard',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'area_manager', 'auditor']}>
            <SuspenseWrapper><BranchDashboardPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/employees',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager', 'area_manager', 'auditor']}>
            <SuspenseWrapper><EmployeeDirectoryOrLegacy /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/employees/add',
        element: (
          <ProtectedRoute allowedRoles={['admin']} deniedRedirectTo="/employee-management/directory">
            <Navigate to="/employee-management/onboarding" replace />
          </ProtectedRoute>
        ),
      },

      // ── CENTRALIZED HR EMPLOYEE MANAGEMENT MODULE ──
      {
        path: '/employee-management',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager']}>
            <SuspenseWrapper><EmployeeManagementDashboardPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/employee-management/directory',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager', 'branch_manager']}>
            <SuspenseWrapper><EmployeeDirectoryPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/employee-management/onboarding',
        element: (
          <ProtectedRoute allowedRoles={['admin']} deniedRedirectTo="/employee-management/directory">
            <SuspenseWrapper><EmployeeOnboardingPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/employee-management/offer-letters',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager']}>
            <SuspenseWrapper><AdminOfferLettersPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/employee-management/master-kyc',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager']}>
            <SuspenseWrapper><EmployeeDocumentsKYCPage initialFocus="kyc" /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/employee-management/attendance-live',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager']}>
            <SuspenseWrapper><HRLiveAttendanceDashboardPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/employee-management/attendance-register',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager']}>
            <SuspenseWrapper><HRDailyAttendanceRegisterPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/employee-management/check-in-out',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager']}>
            <SuspenseWrapper><HREmployeeCheckInOutPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/employee-management/attendance-monthly',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager']}>
            <SuspenseWrapper><HRMonthlyAttendancePage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/employee-management/late-early',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager']}>
            <SuspenseWrapper><HRLateEarlyManagementPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/employee-management/overtime',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager']}>
            <SuspenseWrapper><HROvertimeManagementPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/employee-management/attendance-corrections',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager']}>
            <SuspenseWrapper><HRAttendanceCorrectionsPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/employee-management/shifts',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager']}>
            <SuspenseWrapper><HRShiftRosterManagementPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/employee-management/leave',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager']}>
            <SuspenseWrapper><HRLeaveManagementPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/employee-management/documents',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager']}>
            <SuspenseWrapper><EmployeeDocumentsKYCPage initialFocus="documents" /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/employee-management/performance',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager', 'branch_manager']}>
            <SuspenseWrapper><EmployeePerformancePage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/employee-management/exit',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager', 'branch_manager']}>
            <SuspenseWrapper><EmployeeExitOffboardingPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/employee-management/reports',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager', 'branch_manager']}>
            <SuspenseWrapper><EmployeeReportsCenterPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/employee-management/attendance-reports',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager']}>
            <SuspenseWrapper><HRAttendanceReportsPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },

      // ── LEGACY HR ATTENDANCE REDIRECTS (PRESERVED BOOKMARKS) ──
      {
        path: '/hr-attendance',
        element: <Navigate to="/employee-management/attendance-live" replace />,
      },
      {
        path: '/hr-attendance/live',
        element: <Navigate to="/employee-management/attendance-live" replace />,
      },
      {
        path: '/hr-attendance/register',
        element: <Navigate to="/employee-management/attendance-register" replace />,
      },
      {
        path: '/hr-attendance/check-in-out',
        element: <Navigate to="/employee-management/check-in-out" replace />,
      },
      {
        path: '/hr-attendance/monthly',
        element: <Navigate to="/employee-management/attendance-monthly" replace />,
      },
      {
        path: '/hr-attendance/late-early',
        element: <Navigate to="/employee-management/late-early" replace />,
      },
      {
        path: '/hr-attendance/overtime',
        element: <Navigate to="/employee-management/overtime" replace />,
      },
      {
        path: '/hr-attendance/corrections',
        element: <Navigate to="/employee-management/attendance-corrections" replace />,
      },
      {
        path: '/hr-attendance/shifts',
        element: <Navigate to="/employee-management/shifts" replace />,
      },
      {
        path: '/hr-attendance/leave',
        element: <Navigate to="/employee-management/leave" replace />,
      },
      {
        path: '/hr-attendance/reports',
        element: <Navigate to="/employee-management/attendance-reports" replace />,
      },
      {
        path: '/system-monitoring',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'auditor']}>
            <SuspenseWrapper><SystemMonitoringPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/audit-logs',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager', 'area_manager', 'auditor']}>
            <SuspenseWrapper><AuditLogPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/settings',
        element: (
          <ProtectedRoute allowedRoles={['admin']}>
            <SuspenseWrapper><SettingsPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },

      // ── ADMIN MONITORING ROUTES ──
      {
        path: '/admin/monitoring',
        element: <Navigate to="/admin/customers" replace />,
      },
      {
        path: '/admin/customers',
        element: (
          <ProtectedRoute allowedRoles={['admin']}>
            <SuspenseWrapper><CustomerMonitoringPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/admin/loans',
        element: (
          <ProtectedRoute allowedRoles={['admin']}>
            <SuspenseWrapper><LoanMonitoringPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/admin/collections',
        element: (
          <ProtectedRoute allowedRoles={['admin']}>
            <SuspenseWrapper><CollectionMonitoringPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/admin/attendance',
        element: (
          <ProtectedRoute allowedRoles={['admin']}>
            <SuspenseWrapper><AttendanceMonitoringPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/admin/eod',
        element: (
          <ProtectedRoute
            allowedRoles={['admin', 'area_manager', 'auditor']}
            deniedRoles={isDailyClosingEnabledForRole('hr_payroll_manager') ? [] : ['hr_payroll_manager']}
            deniedRedirectTo="/dashboard"
          >
            <SuspenseWrapper><EODPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/admin/roles-permissions',
        element: (
          <ProtectedRoute allowedRoles={['admin']}>
            <SuspenseWrapper><RolesPermissionsPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/admin/staff-profiles',
        element: (
          <ProtectedRoute allowedRoles={['admin']}>
            <SuspenseWrapper><StaffProfileManagementPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/admin/compensation',
        element: (
          <ProtectedRoute allowedRoles={['admin']}>
            <SuspenseWrapper><CompensationManagementPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/admin/security',
        element: (
          <ProtectedRoute allowedRoles={['admin']}>
            <SuspenseWrapper><SecurityPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },

      // ── BRANCH MANAGER & OPERATIONS ROUTES ──
      {
        path: '/customers',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager', 'area_manager', 'branch_manager', 'credit_manager', 'accountant', 'auditor']}>
            <SuspenseWrapper><CustomerListPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/customer/list',
        element: <Navigate to="/customers" replace />,
      },
      {
        path: '/customers/new',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'branch_manager', 'collection_agent']}>
            <SuspenseWrapper><CustomerRegistrationPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/customers/:customerId',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager', 'area_manager', 'branch_manager', 'credit_manager', 'collection_agent', 'recovery_officer', 'auditor', 'accountant']}>
            <SuspenseWrapper><CustomerProfilePage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/collection-groups',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'area_manager', 'branch_manager']}>
            <SuspenseWrapper><CollectionGroupsPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/daily-closing',
        element: (
          <ProtectedRoute
            allowedRoles={['admin', 'area_manager', 'branch_manager', 'accountant', 'auditor']}
            deniedRoles={isDailyClosingEnabledForRole('hr_payroll_manager') ? [] : ['hr_payroll_manager']}
            deniedRedirectTo="/dashboard"
          >
            <SuspenseWrapper><DailyClosingPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/daily-branch-closing',
        element: (
          <ProtectedRoute
            allowedRoles={['admin', 'area_manager', 'branch_manager', 'accountant', 'auditor']}
            deniedRoles={isDailyClosingEnabledForRole('hr_payroll_manager') ? [] : ['hr_payroll_manager']}
            deniedRedirectTo="/dashboard"
          >
            <Navigate to="/daily-closing" replace />
          </ProtectedRoute>
        ),
      },
      {
        path: '/day-closing',
        element: (
          <ProtectedRoute
            allowedRoles={['admin', 'area_manager', 'branch_manager', 'accountant', 'auditor']}
            deniedRoles={isDailyClosingEnabledForRole('hr_payroll_manager') ? [] : ['hr_payroll_manager']}
            deniedRedirectTo="/dashboard"
          >
            <Navigate to="/daily-closing" replace />
          </ProtectedRoute>
        ),
      },
      {
        path: '/branch-closing',
        element: (
          <ProtectedRoute
            allowedRoles={['admin', 'area_manager', 'branch_manager', 'accountant', 'auditor']}
            deniedRoles={isDailyClosingEnabledForRole('hr_payroll_manager') ? [] : ['hr_payroll_manager']}
            deniedRedirectTo="/dashboard"
          >
            <Navigate to="/daily-closing" replace />
          </ProtectedRoute>
        ),
      },
      {
        path: '/end-of-day-closing',
        element: (
          <ProtectedRoute
            allowedRoles={['admin', 'area_manager', 'branch_manager', 'accountant', 'auditor']}
            deniedRoles={isDailyClosingEnabledForRole('hr_payroll_manager') ? [] : ['hr_payroll_manager']}
            deniedRedirectTo="/dashboard"
          >
            <Navigate to="/daily-closing" replace />
          </ProtectedRoute>
        ),
      },
      {
        path: '/total-group-closing',
        element: (
          <ProtectedRoute
            allowedRoles={['admin', 'area_manager', 'branch_manager', 'accountant', 'auditor']}
            deniedRoles={isDailyClosingEnabledForRole('hr_payroll_manager') ? [] : ['hr_payroll_manager']}
            deniedRedirectTo="/dashboard"
          >
            <SuspenseWrapper><TotalGroupClosingPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/group-switching',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'area_manager', 'branch_manager']}>
            <SuspenseWrapper><GroupSwitchingPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/admin/profit',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'area_manager']}>
            <SuspenseWrapper><ProfitAnalyticsPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/printing',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'area_manager', 'branch_manager', 'accountant', 'collection_agent']}>
            <SuspenseWrapper><PrintingPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/approvals',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager', 'area_manager', 'branch_manager', 'credit_manager']}>
            <SuspenseWrapper><ApprovalQueuePage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/sanction-letter',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'area_manager', 'branch_manager', 'credit_manager', 'auditor']}>
            <SuspenseWrapper><SanctionLetterPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/sanction-letter/:loanId',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'area_manager', 'branch_manager', 'credit_manager', 'auditor']}>
            <SuspenseWrapper><SanctionLetterPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },

      // ── CREDIT MANAGER & LOAN VERIFICATION ROUTES ──
      {
        path: '/verification/customer',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'credit_manager']}>
            <SuspenseWrapper><CreditVerificationPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/verification/kyc',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'credit_manager']}>
            <SuspenseWrapper><CreditVerificationPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/verification/docs',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'credit_manager']}>
            <SuspenseWrapper><CreditVerificationPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/verification/recommend',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'credit_manager']}>
            <SuspenseWrapper><CreditVerificationPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/verification/approval',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'credit_manager', 'branch_manager', 'area_manager']}>
            <SuspenseWrapper><CreditVerificationPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },

      // ── CLIENT MANAGEMENT ROUTES ──
      {
        path: '/client',
        element: <Navigate to="/client/enrollment" replace />,
      },
      {
        path: '/client/dashboard',
        element: <Navigate to="/client/enrollment" replace />,
      },
      {
        path: '/client/enrollment',
        element: (
          <ProtectedRoute allowedRoles={['branch_manager', 'collection_agent']}>
            <SuspenseWrapper><CustomerRegistrationPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/client/kyc-documents',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'branch_manager', 'credit_manager']}>
            <SuspenseWrapper><CreditVerificationPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/client/kyc-update',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'branch_manager', 'credit_manager']}>
            <SuspenseWrapper><CustomerListPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/client/loan-onboarding',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'branch_manager', 'credit_manager']}>
            <SuspenseWrapper><CustomerRegistrationPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },

      // ── COLLECTION ROUTES ──
      {
        path: '/collections',
        element: <Navigate to="/collections/weekly" replace />,
      },
      {
        path: '/collections/dashboard',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager', 'area_manager', 'branch_manager', 'collection_agent', 'recovery_officer', 'accountant']}>
            <SuspenseWrapper><CollectionsDashboard /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/collections/weekly',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager', 'area_manager', 'branch_manager', 'collection_agent', 'recovery_officer', 'accountant']}>
            <SuspenseWrapper><WeeklyCollectionPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/collections/advance',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager', 'area_manager', 'branch_manager', 'credit_manager', 'collection_agent', 'recovery_officer', 'accountant']}>
            <SuspenseWrapper><AdvanceCollectionPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/collections/pending',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager', 'area_manager', 'branch_manager', 'credit_manager', 'collection_agent', 'recovery_officer', 'accountant']}>
            <SuspenseWrapper><PendingCollectionPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/collections/history',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager', 'area_manager', 'branch_manager', 'credit_manager', 'collection_agent', 'recovery_officer', 'accountant', 'auditor']}>
            <SuspenseWrapper><CollectionListPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/collections/daily',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager', 'area_manager', 'branch_manager', 'collection_agent', 'recovery_officer']}>
            <SuspenseWrapper><DemandCollectionPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/collections/demand',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager', 'area_manager', 'branch_manager', 'collection_agent', 'recovery_officer']}>
            <SuspenseWrapper><DemandCollectionPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/collections/late',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager', 'area_manager', 'branch_manager', 'credit_manager', 'recovery_officer', 'collection_agent', 'accountant']}>
            <SuspenseWrapper><LateCollectionPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/collections/eod',
        element: (
          <ProtectedRoute
            allowedRoles={['admin', 'area_manager', 'branch_manager', 'credit_manager', 'recovery_officer', 'accountant', 'auditor']}
            deniedRoles={isDailyClosingEnabledForRole('hr_payroll_manager') ? [] : ['hr_payroll_manager']}
            deniedRedirectTo="/dashboard"
          >
            <SuspenseWrapper><EODPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },

      // ── ATTENDANCE & SEARCH ──
      {
        path: '/attendance',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager', 'branch_manager', 'credit_manager', 'collection_agent']}>
            <SuspenseWrapper><AttendancePage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/client-search',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'area_manager', 'branch_manager', 'credit_manager', 'collection_agent', 'recovery_officer', 'auditor', 'accountant']}>
            <SuspenseWrapper><ClientSearchPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/locate-center',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'area_manager', 'branch_manager', 'credit_manager', 'collection_agent', 'recovery_officer', 'auditor', 'accountant']}>
            <SuspenseWrapper><LocateCenterPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/employee-reset',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'area_manager', 'branch_manager']}>
            <SuspenseWrapper><ResetPasswordPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/my-payslips',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager', 'branch_manager', 'credit_manager', 'collection_agent', 'area_manager', 'auditor', 'accountant', 'recovery_officer']}>
            <SuspenseWrapper><MyPayslipsPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },

      // ── REPORTS ──
      {
        path: '/reports',
        element: <Navigate to="/reports/all" replace />,
      },
      {
        path: '/reports/all',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager', 'area_manager', 'branch_manager', 'credit_manager', 'accountant', 'auditor']}>
            <SuspenseWrapper><ReportsPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/reports/employee',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager', 'area_manager', 'branch_manager', 'accountant', 'auditor']}>
            <SuspenseWrapper><ReportViewPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/reports/attendance',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager', 'area_manager', 'branch_manager', 'accountant', 'auditor']}>
            <SuspenseWrapper><AttendanceReportRoute /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },
      {
        path: '/reports/:reportType',
        element: (
          <ProtectedRoute allowedRoles={['admin', 'hr_payroll_manager', 'area_manager', 'branch_manager', 'credit_manager', 'accountant', 'auditor']}>
            <SuspenseWrapper><ReportViewPage /></SuspenseWrapper>
          </ProtectedRoute>
        ),
      },

      // ── UNAUTHORIZED ACCESS FALLBACK ──
      {
        path: '/unauthorized',
        element: <UnauthorizedFallback />,
      },
    ],
  },

  // Catch-all
  {
    path: '*',
    element: <CatchAllRedirect />,
  },
]);

export default router;
