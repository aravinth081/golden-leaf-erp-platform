// ──────────────────────────────────────────────────
// Golden Leaf Finance — Protected Route Guard
// Validates auth + role before rendering
// ──────────────────────────────────────────────────

import React, { useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '../../store';
import { normalizeUserRole, type UserRole } from '../../types';
import {
  checkUserAccessEligibility,
  purgeClientAuthSessionForRevokedUser,
} from '../../services/employeeOffboardingSecurityService';

interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles?: UserRole[];
  deniedRoles?: UserRole[];
  deniedRedirectTo?: string;
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  children,
  allowedRoles,
  deniedRoles,
  deniedRedirectTo = '/unauthorized',
}) => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isLoading = useAuthStore((s) => s.isLoading);
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const hasUser = Boolean(user);
  const userRole = user?.customClaims?.role;
  const location = useLocation();
  const accessCheck = user ? checkUserAccessEligibility(user) : { allowed: false, lockRecord: null, reasonCode: undefined };

  useEffect(() => {
    if (user && !accessCheck.allowed) {
      purgeClientAuthSessionForRevokedUser(accessCheck.lockRecord || null);
      logout();
    }
  }, [user, accessCheck.allowed, accessCheck.lockRecord, logout]);

  // Still checking auth state
  if (isLoading) {
    return (
      <div className="min-h-screen bg-surface-cream flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-gradient-to-br from-gold-500 to-gold-600 flex items-center justify-center shadow-gold animate-pulse-gold">
            <span className="text-white font-display font-bold text-xl">GL</span>
          </div>
          <p className="text-sm text-rich-silver font-body">Loading...</p>
        </div>
      </div>
    );
  }

  // Relieved or revoked employee → block all protected access immediately
  if (user && !accessCheck.allowed) {
    return (
      <Navigate
        to={accessCheck.reasonCode === 'EMPLOYEE_RELIEVED' ? '/account-deactivated' : '/login'}
        replace
      />
    );
  }

  // Not authenticated → redirect to login
  if (!isAuthenticated || !hasUser) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // Normalize authenticated role across raw / aliased claims (e.g., super_admin -> admin)
  const normalizedRole = userRole ? normalizeUserRole(userRole) : undefined;

  // Explicit route deny list takes precedence over Super Admin unrestricted access
  if (deniedRoles && deniedRoles.length > 0 && normalizedRole && deniedRoles.includes(normalizedRole)) {
    return <Navigate to={deniedRedirectTo} replace />;
  }

  // Role check (Super Admin has unrestricted access across all other routes on the platform)
  if (allowedRoles && allowedRoles.length > 0 && normalizedRole !== 'admin') {
    if (!normalizedRole || !allowedRoles.includes(normalizedRole)) {
      return <Navigate to="/unauthorized" replace />;
    }
  }

  return <>{children}</>;
};
