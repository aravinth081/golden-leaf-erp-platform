// ──────────────────────────────────────────────────
// Golden Leaf Finance — Compact Branch Switch Pill
// Reusable active branch indicator & switcher for CM / BM / Admin pages
// ──────────────────────────────────────────────────

import React, { useEffect, useMemo, useState } from 'react';
import { Building2 } from 'lucide-react';
import { useAuthStore, useUIStore } from '../../store';
import { getStoredBranches } from '../../services/branchService';
import { matchBranchId } from '../../services/creditManagerService';
import { canSwitchAllBranches } from '../../types';

import {
  computeBranchPendingCounts,
  type BranchPendingSource,
} from '../../utils/branchScope';

interface BranchSwitchPillProps {
  allowAllForAdmin?: boolean;
  allowAllBranches?: boolean;
  pendingSource?: BranchPendingSource;
  className?: string;
}

export const BranchSwitchPill: React.FC<BranchSwitchPillProps> = ({
  allowAllForAdmin = true,
  allowAllBranches = true,
  pendingSource = 'all',
  className = '',
}) => {
  const user = useAuthStore((s) => s.user);
  const switchActiveBranch = useAuthStore((s) => s.switchActiveBranch);
  const selectedBranchId = useUIStore((s) => s.selectedBranchId);
  const setSelectedBranchId = useUIStore((s) => s.setSelectedBranchId);
  const addToast = useUIStore((s) => s.addToast);

  const role = user?.customClaims?.role;
  const checkBranchId = user?.customClaims?.homeBranchId || user?.customClaims?.branchId;
  const checkBranchName = user?.customClaims?.homeBranchName || user?.customClaims?.branchName;
  const canSwitch = canSwitchAllBranches(role, checkBranchId, checkBranchName);
  const showAllOption = canSwitch && allowAllForAdmin && allowAllBranches;
  const [alertRev, setAlertRev] = useState(0);
  const branches = useMemo(() => {
    void alertRev;
    return getStoredBranches();
  }, [alertRev]);

  useEffect(() => {
    const bump = () => setAlertRev((n) => n + 1);
    const evs = [
      'glf-customers-updated',
      'glf-gold-loan-updated',
      'glf-business-loan-updated',
      'glf-credit-applicants-updated',
      'glf-branches-updated',
      'glf-branch-switched',
      'storage',
    ];
    evs.forEach((ev) => window.addEventListener(ev, bump));
    return () => evs.forEach((ev) => window.removeEventListener(ev, bump));
  }, []);

  const { byBranchId: pendingByBranchId, total: totalPendingCount } = useMemo(() => {
    void alertRev;
    return computeBranchPendingCounts(pendingSource, branches);
  }, [pendingSource, branches, alertRev]);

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
    showAllOption && (rawBranch === 'all' || !rawBranch)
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
          if (val === selectValue) return;
          if (val === 'all') {
            const res = switchActiveBranch('all', 'All Branches') as
              | { branchId: string; branchName: string; changed?: boolean }
              | null;
            setSelectedBranchId('all');
            if (res && res.changed !== false && !window.location.pathname.includes('/collections')) {
              addToast({
                type: 'info',
                title: 'All Branches View',
                message: 'Showing records across all branches.',
                duration: 2000,
              });
            }
            return;
          }
          const chosen = branches.find((b) => b.id === val);
          const res = switchActiveBranch(val, chosen?.name) as
            | { branchId: string; branchName: string; changed?: boolean }
            | null;
          if (res && res.changed !== false && !window.location.pathname.includes('/collections')) {
            addToast({
              type: 'info',
              title: 'Branch Switched',
              message: `Now viewing ${chosen ? `${chosen.name} (${chosen.code})` : val}`,
              duration: 2200,
            });
          }
        }}
        aria-label="Switch Active Branch"
        className="bg-transparent text-xs font-bold text-[#0B1F3A] focus:outline-none cursor-pointer pr-1"
      >
        {showAllOption && (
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
