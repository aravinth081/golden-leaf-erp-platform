// ──────────────────────────────────────────────────
// Golden Leaf Finance — Compact Branch Switch Pill
// Reusable active branch indicator & switcher for CM / BM / Admin pages
// ──────────────────────────────────────────────────

import React, { useEffect, useMemo, useState } from 'react';
import { Building2 } from 'lucide-react';
import { useAuthStore, useUIStore } from '../../store';
import { getStoredBranches } from '../../services/branchService';
import { creditManagerService, matchBranchId } from '../../services/creditManagerService';
import { canSwitchAllBranches } from '../../types';

interface BranchSwitchPillProps {
  allowAllForAdmin?: boolean;
  className?: string;
}

export const BranchSwitchPill: React.FC<BranchSwitchPillProps> = ({
  allowAllForAdmin = false,
  className = '',
}) => {
  const user = useAuthStore((s) => s.user);
  const switchActiveBranch = useAuthStore((s) => s.switchActiveBranch);
  const selectedBranchId = useUIStore((s) => s.selectedBranchId);
  const setSelectedBranchId = useUIStore((s) => s.setSelectedBranchId);
  const addToast = useUIStore((s) => s.addToast);

  const role = user?.customClaims?.role;
  const isAdmin = role === 'admin' || role === 'area_manager';
  const canSwitch = canSwitchAllBranches(role);
  const branches = useMemo(() => getStoredBranches(), [selectedBranchId]);
  const [alertRev, setAlertRev] = useState(0);

  useEffect(() => {
    const bump = () => setAlertRev((n) => n + 1);
    window.addEventListener('glf-customers-updated', bump);
    window.addEventListener('storage', bump);
    return () => {
      window.removeEventListener('glf-customers-updated', bump);
      window.removeEventListener('storage', bump);
    };
  }, []);

  const pendingByBranchId = useMemo(() => {
    const map = new Map<string, number>();
    const applicants = creditManagerService.getApplicants();
    for (const app of applicants) {
      if (!app) continue;
      const isPending =
        app.finalApprovalStatus === 'Pending' ||
        app.branchManagerApprovalStatus === 'Pending' ||
        app.kycStatus === 'Pending' ||
        app.customerVerificationStatus === 'Pending';
      if (!isPending) continue;
      const appBranch = app.branchId || (app as any).branchName || '';
      const target = branches.find(
        (b) =>
          matchBranchId(appBranch, b.id) ||
          (b.code ? matchBranchId(appBranch, b.code) : false) ||
          matchBranchId(appBranch, b.name)
      );
      if (target) {
        map.set(target.id, (map.get(target.id) || 0) + 1);
      }
    }
    return map;
  }, [branches, alertRev]);

  const totalPendingCount = useMemo(
    () => Array.from(pendingByBranchId.values()).reduce((sum, n) => sum + n, 0),
    [pendingByBranchId]
  );

  const rawBranch =
    selectedBranchId ||
    user?.customClaims?.branchId ||
    user?.customClaims?.homeBranchId ||
    user?.customClaims?.branchName;
  const cleanRaw = (rawBranch || '').trim().toLowerCase();
  const matched =
    rawBranch && rawBranch !== 'all'
      ? branches.find(
          (b) =>
            b.id.trim().toLowerCase() === cleanRaw ||
            (b.code || '').trim().toLowerCase() === cleanRaw ||
            b.name.trim().toLowerCase() === cleanRaw
        ) ||
        branches.find(
          (b) =>
            matchBranchId(rawBranch, b.id) ||
            (b.code ? matchBranchId(rawBranch, b.code) : false) ||
            matchBranchId(rawBranch, b.name)
        )
      : undefined;

  const selectValue =
    rawBranch === 'all' && allowAllForAdmin && isAdmin
      ? 'all'
      : matched?.id || branches[0]?.id || rawBranch || '';

  if (!canSwitch || branches.length === 0) {
    return (
      <div
        className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-[#0B1F3A] ${className}`}
      >
        <Building2 size={13} className="text-[#D4AF37] shrink-0" />
        <span className="truncate max-w-[190px]">
          {matched?.name || user?.customClaims?.branchName || 'Assigned Branch'}
        </span>
      </div>
    );
  }

  return (
    <div
      className={`relative inline-flex items-center gap-1.5 h-9 pl-3 pr-2 rounded-xl bg-white border border-slate-200/90 hover:border-[#D4AF37]/60 shadow-2xs transition-colors ${className}`}
    >
      <Building2 size={13.5} className="text-[#D4AF37] shrink-0" />
      {totalPendingCount > 0 && (
        <span
          className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse shrink-0"
          title={`${totalPendingCount} pending CRO registration(s) awaiting Credit Manager action`}
        />
      )}
      <select
        value={selectValue}
        onChange={(e) => {
          const val = e.target.value;
          if (val === 'all') {
            switchActiveBranch('all', 'All Branches');
            setSelectedBranchId('all');
            addToast({
              type: 'info',
              title: 'All Branches View',
              message: 'Showing records across all branches.',
              duration: 2000,
            });
            return;
          }
          const chosen = branches.find((b) => b.id === val);
          switchActiveBranch(val, chosen?.name);
          addToast({
            type: 'info',
            title: 'Branch Switched',
            message: `Now viewing ${chosen ? `${chosen.name} (${chosen.code})` : val}`,
            duration: 2200,
          });
        }}
        aria-label="Switch Active Branch"
        className="bg-transparent text-xs font-bold text-[#0B1F3A] focus:outline-none cursor-pointer pr-1"
      >
        {allowAllForAdmin && isAdmin && (
          <option value="all">
            {totalPendingCount > 0 ? `🔴 All Branches (${totalPendingCount} Pending)` : 'All Branches'}
          </option>
        )}
        {branches.map((b) => {
          const pending = pendingByBranchId.get(b.id) || 0;
          return (
            <option key={b.id} value={b.id}>
              {pending > 0 ? `🔴 ${b.name} (${b.code}) — ${pending} Pending` : `${b.name} (${b.code})`}
            </option>
          );
        })}
      </select>
    </div>
  );
};

export default BranchSwitchPill;
