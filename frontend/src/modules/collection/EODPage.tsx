import React, { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { ClipboardCheck, ShieldCheck } from 'lucide-react';
import { useAuthStore } from '../../store/authStore';
import { BranchManagerEODRegister } from './BranchManagerEODRegister';
import { EODSettlementPanel } from './EODSettlementPanel';
import { isDailyClosingEnabledForRole } from '../../utils/featureFlags';

export const EODPage: React.FC = () => {
  const { user } = useAuthStore();
  const role = user?.customClaims?.role;
  if (!isDailyClosingEnabledForRole(role)) {
    return <Navigate to="/dashboard" replace />;
  }
  return <EODPageInner />;
};

const EODPageInner: React.FC = () => {
  const { user } = useAuthStore();
  const role = user?.customClaims?.role;
  const [adminView, setAdminView] = useState<'bm_register' | 'cro_audit'>('bm_register');

  // Branch Manager sees the dedicated 6-step EOD Register & Cash Settlement exclusively
  if (role === 'branch_manager') {
    return (
      <div className="p-3 sm:p-5 lg:p-6 max-w-[1440px] mx-auto pb-20">
        <BranchManagerEODRegister />
      </div>
    );
  }

  // Admin & Area Manager can toggle between BM EOD Registers and CRO Cash Verifications
  if (role === 'admin' || role === 'area_manager') {
    return (
      <div className="p-3 sm:p-5 lg:p-6 max-w-[1440px] mx-auto pb-20 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-2xl px-4 py-2.5 shadow-sm">
          <span className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
            EOD Workspace View
          </span>
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setAdminView('bm_register')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                adminView === 'bm_register'
                  ? 'bg-[#0B1F3A] text-[#D4AF37] shadow-sm'
                  : 'text-slate-600 hover:text-[#0B1F3A]'
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              BM EOD Registers
            </button>
            <button
              type="button"
              onClick={() => setAdminView('cro_audit')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                adminView === 'cro_audit'
                  ? 'bg-[#0B1F3A] text-[#D4AF37] shadow-sm'
                  : 'text-slate-600 hover:text-[#0B1F3A]'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              CRO Settlement Audit
            </button>
          </div>
        </div>

        {adminView === 'bm_register' ? <BranchManagerEODRegister /> : <EODSettlementPanel />}
      </div>
    );
  }

  return (
    <div className="p-3 sm:p-5 lg:p-6 max-w-[1440px] mx-auto pb-20">
      <EODSettlementPanel />
    </div>
  );
};

export default EODPage;
