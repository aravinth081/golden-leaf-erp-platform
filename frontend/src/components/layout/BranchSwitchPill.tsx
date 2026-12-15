// ──────────────────────────────────────────────────
// Golden Leaf Finance — Compact Branch Switch Pill
// Reusable active branch indicator & switcher for CM / BM / Admin pages
// ──────────────────────────────────────────────────

import React from 'react';
import { Building2 } from 'lucide-react';
import { useAuthStore, useUIStore } from '../../store';
import { getStoredBranches } from '../../services/branchService';
import { matchBranchId } from '../../services/creditManagerService';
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
  const branches = React.useMemo(() => getStoredBranches(), [selectedBranchId]);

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
      className={`inline-flex items-center gap-1.5 h-9 pl-3 pr-2 rounded-xl bg-white border border-slate-200/90 hover:border-[#D4AF37]/60 shadow-2xs transition-colors ${className}`}
    >
      <Building2 size={13.5} className="text-[#D4AF37] shrink-0" />
      <select
        value={selectValue}
        onChange={(e) => {
          const val = e.target.value;
          if (val === 'all') {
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
        {allowAllForAdmin && isAdmin && <option value="all">All Branches</option>}
        {branches.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name} ({b.code})
          </option>
        ))}
      </select>
    </div>
  );
};

export default BranchSwitchPill;
