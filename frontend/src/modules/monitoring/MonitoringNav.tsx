// ──────────────────────────────────────────────────
// GOLDEN LEAF FINANCE — MONITORING NAVIGATION HEADER
// Shared top bar for Admin Monitoring suite:
// • Page Title & Description (Section 44)
// • Submenu Tabs: Customer | Loan | Collection | Attendance
// • Global Branch Context Selector (Section 33-36)
// ──────────────────────────────────────────────────

import React, { useState, useEffect } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { Filter, ChevronDown, X, Users, Briefcase, IndianRupee, Clock } from 'lucide-react';
import { PageHeader } from '../../components/ui';
import { useAuthStore, useUIStore } from '../../store';
import { getStoredBranches, type DetailedBranch } from '../../services/branchService';
import { matchBranchId } from '../../services/creditManagerService';

interface MonitoringNavProps {
  currentTab: 'customers' | 'loans' | 'collections' | 'attendance';
}

export const MonitoringNav: React.FC<MonitoringNavProps> = ({ currentTab }) => {
  const navigate = useNavigate();
  const switchActiveBranch = useAuthStore((s) => s.switchActiveBranch);
  const selectedBranchId = useUIStore((s) => s.selectedBranchId);
  const setSelectedBranchId = useUIStore((s) => s.setSelectedBranchId);
  const [branches, setBranches] = useState<DetailedBranch[]>([]);

  useEffect(() => {
    setBranches(getStoredBranches());
  }, []);

  const activeBranch =
    selectedBranchId && selectedBranchId !== 'all'
      ? branches.find(
          (b) =>
            matchBranchId(selectedBranchId, b.id) ||
            (b.code ? matchBranchId(selectedBranchId, b.code) : false) ||
            matchBranchId(selectedBranchId, b.name)
        )
      : undefined;
  const isBranchFiltered = Boolean(activeBranch);

  const tabLabels: Record<string, string> = {
    customers: 'Customer Monitoring',
    loans: 'Loan Monitoring',
    collections: 'Collection Monitoring',
    attendance: 'Attendance Monitoring',
  };

  const navItems = [
    { key: 'customers', label: 'Customer Monitoring', path: '/admin/customers', icon: Users, shortcut: '1' },
    { key: 'loans', label: 'Loan Monitoring', path: '/admin/loans', icon: Briefcase, shortcut: '2' },
    { key: 'collections', label: 'Collection Monitoring', path: '/admin/collections', icon: IndianRupee, shortcut: '3' },
    { key: 'attendance', label: 'Attendance Monitoring', path: '/admin/attendance', icon: Clock, shortcut: '4' },
  ];

  // ── Keyboard Navigation (Left / Right / 1-4 / Alt+Left / Alt+Right) ──
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't intercept if user is typing in form controls
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const currentIndex = navItems.findIndex((item) => item.key === currentTab);
      if (currentIndex === -1) return;

      // Number keys 1, 2, 3, 4 jump directly
      if (e.key === '1') {
        e.preventDefault();
        navigate(navItems[0].path);
      } else if (e.key === '2') {
        e.preventDefault();
        navigate(navItems[1].path);
      } else if (e.key === '3') {
        e.preventDefault();
        navigate(navItems[2].path);
      } else if (e.key === '4') {
        e.preventDefault();
        navigate(navItems[3].path);
      }

      // Alt + Left / Right Arrow navigation across panels (preserves plain arrows for table horizontal scrolling)
      if (e.altKey && e.key === 'ArrowRight') {
        // Only if modal is not open (no backdrop dialog)
        if (!document.querySelector('[role="dialog"]')) {
          e.preventDefault();
          const nextIndex = (currentIndex + 1) % navItems.length;
          navigate(navItems[nextIndex].path);
        }
      } else if (e.altKey && e.key === 'ArrowLeft') {
        if (!document.querySelector('[role="dialog"]')) {
          e.preventDefault();
          const prevIndex = (currentIndex - 1 + navItems.length) % navItems.length;
          navigate(navItems[prevIndex].path);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentTab, navigate]);

  return (
    <div className="flex flex-col gap-4 font-sans">
      {/* ── Page Header (Section 44) ── */}
      <PageHeader
        title="Monitoring"
        subtitle="Monitor customers, loans, collections and attendance."
        breadcrumbs={[
          { label: 'Admin', href: '/dashboard' },
          { label: 'Monitoring' },
          { label: tabLabels[currentTab] },
        ]}
      />

      {/* ── Cohesive Monitoring Navigation & Branch Context Bar ── */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
        {/* Top Row: Submenu Tabs */}
        <div className="p-2 border-b border-slate-100 flex items-center gap-1.5 overflow-x-auto custom-scrollbar">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentTab === item.key;
            return (
              <NavLink
                key={item.key}
                to={item.path}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-xs transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-[#0B1F3A] text-white border border-[#D4AF37]/50 shadow-2xs'
                    : 'text-slate-600 hover:text-[#0B1F3A] hover:bg-slate-50'
                }`}
                title={`Switch to ${item.label} (Shortcut: ${item.shortcut})`}
              >
                <Icon size={14} className={isActive ? 'text-[#D4AF37]' : 'text-slate-400'} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </div>

        {/* Bottom Row: Branch Context Selector Bar */}
        <div className="px-4 py-2.5 bg-[#FAF8F3]/75 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="flex items-center gap-2">
              <Filter size={14} className="text-[#9A7209]" />
              <span className="text-[11px] font-bold text-[#0B1F3A] uppercase tracking-wider font-sans whitespace-nowrap">
                Branch Context
              </span>
            </div>

            <div className="relative min-w-[240px] sm:min-w-[280px]">
              <select
                value={activeBranch?.id || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val) {
                    switchActiveBranch('all', 'All Branches');
                    setSelectedBranchId('all');
                  } else {
                    const chosen = branches.find((b) => b.id === val);
                    switchActiveBranch(val, chosen?.name);
                    setSelectedBranchId(val);
                  }
                }}
                className="w-full appearance-none pl-3.5 pr-9 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200/90 focus:border-[#D4AF37] text-xs font-semibold text-[#0B1F3A] transition-all cursor-pointer focus:outline-none"
              >
                <option value="">All Branches (Complete Organization View)</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
              <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            </div>
          </div>

          {isBranchFiltered && activeBranch && (
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-semibold self-start sm:self-auto whitespace-nowrap">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              <span>
                Filtered: <strong>{activeBranch.name}</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  switchActiveBranch('all', 'All Branches');
                  setSelectedBranchId('all');
                }}
                className="ml-0.5 p-0.5 rounded-full hover:bg-amber-200/60 text-amber-800 transition-colors cursor-pointer"
                title="View All Branches"
              >
                <X size={12} />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
