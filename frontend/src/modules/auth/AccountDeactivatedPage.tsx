// ──────────────────────────────────────────────────
// Golden Leaf Finance — Employee Account Deactivated Screen
// Shown cleanly without internal navigation, dashboards, or sensitive company records
// ──────────────────────────────────────────────────

import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldOff, ArrowLeft } from 'lucide-react';
import { DEACTIVATED_NOTICE_SESSION_KEY } from '../../services/employeeOffboardingSecurityService';

export const AccountDeactivatedPage: React.FC = () => {
  const navigate = useNavigate();

  const handleReturnToLogin = () => {
    try {
      sessionStorage.removeItem(DEACTIVATED_NOTICE_SESSION_KEY);
    } catch {
      // Ignore storage cleanup errors
    }
    navigate('/login', { replace: true });
  };

  return (
    <div className="py-4 text-center space-y-5 font-body">
      <div className="w-16 h-16 mx-auto rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 shadow-sm">
        <ShieldOff size={30} />
      </div>

      <div className="space-y-2">
        <h1 className="text-2xl sm:text-3xl font-display font-bold text-[#0B1F3A] tracking-tight">
          Account Deactivated
        </h1>
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold uppercase tracking-wider">
          <span className="w-2 h-2 rounded-full bg-rose-600" />
          <span>Employment Status — Relieved</span>
        </div>
      </div>

      <p className="text-sm text-slate-600 leading-relaxed max-w-md mx-auto">
        Your employment with Golden Leaf Finance has ended. Your employee account and application
        access have been deactivated. Please contact the HR department for further assistance.
      </p>

      <div className="pt-2">
        <button
          type="button"
          onClick={handleReturnToLogin}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#163359] text-white text-xs font-bold transition-colors cursor-pointer shadow-xs"
        >
          <ArrowLeft size={14} />
          <span>Return to Sign In</span>
        </button>
      </div>
    </div>
  );
};

export default AccountDeactivatedPage;
