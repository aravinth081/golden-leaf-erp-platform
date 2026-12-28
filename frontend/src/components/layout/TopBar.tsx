// ──────────────────────────────────────────────────
// Golden Leaf Finance — Premium Top Bar & User Menu
// Header with search, notifications, branch context & executive user profile menu
// ──────────────────────────────────────────────────

import React, { useState, useRef, useEffect } from 'react';
import {
  Search, Menu, LogOut, ChevronDown, ChevronRight,
  Shield, User, Key, CheckCircle2, FileText, DollarSign,
  Building2, Clock, UserCog, Calendar, Bell
} from 'lucide-react';
import { useNavigate, Link } from 'react-router-dom';
const goldenLeafLogoUrl = '/logo-icon.png';
import { useAuthStore, useUIStore } from '../../store';
import { Avatar } from '../ui/Avatar';
import { canSwitchAllBranches, ROLE_LABELS } from '../../types';
import { getStoredBranches, type DetailedBranch } from '../../services/branchService';
import { matchBranchId } from '../../services/creditManagerService';
import { checkUserAccessEligibility } from '../../services/employeeOffboardingSecurityService';
import {
  getNotificationsForRole,
  LOAN_WORKFLOW_NOTIFICATIONS_EVENT,
  markAllWorkflowNotificationsRead,
  markWorkflowNotificationRead,
  type LoanWorkflowNotification,
} from '../../services/loanWorkflowNotifications';

// Isolated self-updating clock component for 2xl screens to avoid whole-TopBar re-renders
const TopBarFinancialClock: React.FC = React.memo(() => {
  const [currentTime, setCurrentTime] = useState<string>(() => {
    const now = new Date();
    const timeStr = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
    const dateStr = now.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
    return `${timeStr} • ${dateStr}`;
  });

  useEffect(() => {
    const timer = setInterval(() => {
      const now = new Date();
      const timeStr = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
      const dateStr = now.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
      setCurrentTime(`${timeStr} • ${dateStr}`);
    }, 15000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="hidden 2xl:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100/90 text-slate-700 text-xs font-semibold font-manrope tabular-nums border border-slate-200/90 shadow-2xs">
      <Clock size={13} className="text-slate-400" />
      <span>{currentTime}</span>
    </div>
  );
});

export const TopBar: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const switchActiveBranch = useAuthStore((s) => s.switchActiveBranch);
  const isSidebarCollapsed = useUIStore((s) => s.isSidebarCollapsed);
  const setSidebarCollapsed = useUIStore((s) => s.setSidebarCollapsed);
  const isSidebarOpen = useUIStore((s) => s.isSidebarOpen);
  const setSidebarOpen = useUIStore((s) => s.setSidebarOpen);
  const isMobile = useUIStore((s) => s.isMobile);
  const selectedBranchId = useUIStore((s) => s.selectedBranchId);
  const setSelectedBranchId = useUIStore((s) => s.setSelectedBranchId);
  const addToast = useUIStore((s) => s.addToast);
  const navigate = useNavigate();
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showBranchMenu, setShowBranchMenu] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [workflowNotifications, setWorkflowNotifications] = useState<LoanWorkflowNotification[]>([]);
  const [branches, setBranches] = useState<DetailedBranch[]>(() => {
    try {
      return getStoredBranches();
    } catch {
      return [];
    }
  });
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const branchMenuRef = useRef<HTMLDivElement>(null);
  const notifMenuRef = useRef<HTMLDivElement>(null);

  const userRole = user?.customClaims?.role;

  useEffect(() => {
    const syncNotifs = () => {
      setWorkflowNotifications(
        getNotificationsForRole(user?.customClaims?.role, selectedBranchId || user?.customClaims?.branchId)
      );
    };
    syncNotifs();
    window.addEventListener(LOAN_WORKFLOW_NOTIFICATIONS_EVENT, syncNotifs);
    window.addEventListener('storage', syncNotifs);
    return () => {
      window.removeEventListener(LOAN_WORKFLOW_NOTIFICATIONS_EVENT, syncNotifs);
      window.removeEventListener('storage', syncNotifs);
    };
  }, [user?.customClaims?.role, user?.customClaims?.branchId, selectedBranchId]);
  const homeBranchId = user?.customClaims?.homeBranchId || user?.customClaims?.branchId;
  const homeBranchName = user?.customClaims?.homeBranchName || user?.customClaims?.branchName;
  const hasBranchSwitchAccess = canSwitchAllBranches(userRole, homeBranchId, homeBranchName);
  const activeClaimBranchId = hasBranchSwitchAccess
    ? selectedBranchId || user?.customClaims?.branchId
    : homeBranchId || user?.customClaims?.branchId;
  const isAllBranchesActive =
    hasBranchSwitchAccess &&
    (activeClaimBranchId === 'all' ||
      selectedBranchId === 'all' ||
      (!activeClaimBranchId && (userRole === 'admin' || userRole === 'area_manager')));
  const activeMatchedBranch = !isAllBranchesActive
    ? branches.find(
        (b) =>
          activeClaimBranchId &&
          (matchBranchId(activeClaimBranchId, b.id) ||
            matchBranchId(activeClaimBranchId, b.code) ||
            matchBranchId(activeClaimBranchId, b.name))
      )
    : undefined;

  useEffect(() => {
    const syncBranches = () => {
      try {
        setBranches(getStoredBranches());
      } catch {
        // Ignore storage read errors
      }
    };
    window.addEventListener('glf-branches-updated', syncBranches);
    window.addEventListener('storage', syncBranches);
    return () => {
      window.removeEventListener('glf-branches-updated', syncBranches);
      window.removeEventListener('storage', syncBranches);
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target as Node)) {
        setShowProfileMenu(false);
      }
      if (branchMenuRef.current && !branchMenuRef.current.contains(event.target as Node)) {
        setShowBranchMenu(false);
      }
      if (notifMenuRef.current && !notifMenuRef.current.contains(event.target as Node)) {
        setShowNotifications(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowProfileMenu(false);
        setShowBranchMenu(false);
        setShowNotifications(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleBranchSwitch = (branch: DetailedBranch) => {
    const isAlreadyActive =
      !isAllBranchesActive &&
      (activeMatchedBranch?.id === branch.id ||
        (activeClaimBranchId ? matchBranchId(activeClaimBranchId, branch.id) : false));
    setShowBranchMenu(false);
    setShowProfileMenu(false);
    if (isAlreadyActive) {
      return;
    }
    const res = switchActiveBranch(branch.id, branch.name) as
      | { branchId: string; branchName: string; changed?: boolean }
      | null;
    if (res && res.changed !== false && !window.location.pathname.includes('/collections')) {
      addToast({
        type: 'info',
        title: 'Branch Switched',
        message: `All screens updated to ${branch.name} (${branch.code}).`,
        duration: 2500,
      });
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const roleName = user?.customClaims?.role
    ? ROLE_LABELS[user.customClaims.role]
    : 'Credit Manager';

  const displayName = (() => {
    const raw = user?.displayName?.trim();
    if (!raw) {
      return roleName;
    }
    if (raw.toLowerCase() === 'agent' || raw.toLowerCase() === 'collection agent') {
      return 'Customer Relationship Officer (CRO)';
    }
    return raw.replace(/collection\s*agent/gi, 'Customer Relationship Officer (CRO)').replace(/\bagent\b/gi, 'CRO');
  })();

  const isNameSameAsRole =
    displayName.toLowerCase().replace(/[^a-z]/g, '') ===
    roleName.toLowerCase().replace(/[^a-z]/g, '');

  const branchLabel =
    activeMatchedBranch?.name ||
    user?.customClaims?.branchName ||
    user?.customClaims?.homeBranchName ||
    (user?.customClaims?.branchId
      ? `Branch ${user.customClaims.branchId}`
      : user?.customClaims?.role === 'admin' || user?.customClaims?.role === 'hr_payroll_manager'
      ? 'Corporate HQ'
      : 'Assigned Branch');

  const topBarSubtitle = isNameSameAsRole ? branchLabel : roleName;

  return (
    <header className="print:hidden sticky top-0 z-50 bg-white/95 backdrop-blur-md border-b border-[#E2E8F0] shadow-[0_1px_4px_rgba(11,31,58,0.03)] font-sans">
      <div className="flex items-center justify-between gap-2 h-16 px-2.5 sm:px-6 lg:px-8 xl:px-10">
        {/* Left section: Hamburger toggle & Mobile Logo & Global Search */}
        <div className="flex items-center gap-1.5 sm:gap-3 flex-1 min-w-0 max-w-xl">
          <button
            type="button"
            data-sidebar-toggle="true"
            onClick={() => {
              if (isMobile) {
                setSidebarOpen(!isSidebarOpen);
              } else {
                setSidebarCollapsed(!isSidebarCollapsed);
              }
            }}
            className="p-2 rounded-xl text-slate-500 hover:text-[#0B1F3A] hover:bg-slate-100 transition-colors cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center"
            aria-label="Toggle Sidebar"
          >
            <Menu size={20} />
          </button>

          {/* Mobile Logo Brand Header */}
          <div className="flex items-center gap-2 lg:hidden pl-0.5 min-w-0 shrink-0">
            <div className="w-[34px] h-[34px] sm:w-[36px] sm:h-[36px] p-[1.5px] rounded-[10px] bg-gradient-to-b from-[#F5D061] via-[#D4AF37] to-[#8C6808] flex-shrink-0 shadow-sm flex items-center justify-center">
              <div className="w-full h-full bg-white rounded-[8px] overflow-hidden flex items-center justify-center">
                <img
                  src={goldenLeafLogoUrl}
                  alt="Golden Leaf"
                  draggable={false}
                  className="w-full h-full object-cover select-none pointer-events-none"
                  onError={(e) => {
                    const target = e.currentTarget;
                    if (!target.src.includes('logo-icon.png')) {
                      target.src = '/logo-icon.png';
                    }
                  }}
                />
              </div>
            </div>
            <div className="hidden min-[380px]:flex flex-col leading-none">
              <span className="font-display font-bold text-xs tracking-[0.06em] text-[#0B1F3A]">GOLDEN LEAF</span>
              <span className="font-body font-bold text-[8px] tracking-[0.22em] text-[#D4AF37]">FINANCE</span>
            </div>
          </div>

          {/* Search bar */}
          {!isMobile && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const query = (form.elements.namedItem('search') as HTMLInputElement)?.value;
                if (query?.trim()) {
                  navigate(`/customers?search=${encodeURIComponent(query.trim())}`);
                }
              }}
              className="w-full max-w-md hidden md:block"
            >
              <div className="relative group">
                <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#0B1F3A] transition-colors" />
                <input
                  name="search"
                  type="text"
                  aria-label="Search platform records"
                  placeholder="Search customers, loans, branches..."
                  className="w-full pl-10 pr-12 py-2 rounded-xl bg-slate-50 border border-slate-200 text-[#0B1F3A] placeholder:text-slate-400 text-xs font-medium focus:outline-none focus:border-[#0B1F3A] focus:ring-2 focus:ring-[#0B1F3A]/15 focus:bg-white transition-all min-h-[40px] shadow-xs"
                />
                <kbd className="absolute right-3 top-1/2 -translate-y-1/2 hidden lg:inline-flex items-center px-1.5 py-0.5 rounded border border-slate-200 bg-white text-[10px] text-slate-400 font-sans shadow-2xs">
                  ⌘K
                </kbd>
              </div>
            </form>
          )}
        </div>

        {/* Right section: System Status & User Profile Trigger */}
        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          {/* Operational Branch Context Switcher / Badge */}
          {hasBranchSwitchAccess && branches.length > 0 ? (
            <div className="relative" ref={branchMenuRef}>
              <button
                type="button"
                onClick={() => {
                  setBranches(getStoredBranches());
                  setShowBranchMenu((prev) => !prev);
                }}
                aria-expanded={showBranchMenu}
                aria-haspopup="listbox"
                title="Switch Active Operating Branch"
                className={`flex items-center gap-1.5 px-2 sm:px-3 py-1.5 min-h-[38px] sm:min-h-[34px] rounded-full border text-[11px] font-bold transition-all cursor-pointer shadow-2xs ${
                  showBranchMenu
                    ? 'bg-[#0B1F3A] text-white border-[#D4AF37] ring-2 ring-[#D4AF37]/30'
                    : 'bg-slate-50 hover:bg-amber-50/70 border-slate-200 hover:border-[#D4AF37]/60 text-[#0B1F3A]'
                }`}
              >
                <Building2 size={13} className="text-[#D4AF37] shrink-0" />
                <span className="truncate max-w-[92px] min-[375px]:max-w-[120px] sm:max-w-[185px]">
                  {isAllBranchesActive
                    ? 'All Branches'
                    : activeMatchedBranch
                    ? `${activeMatchedBranch.name}${activeMatchedBranch.code ? ` (${activeMatchedBranch.code})` : ''}`
                    : branchLabel}
                </span>
                <ChevronDown
                  size={13}
                  className={`shrink-0 transition-transform ${showBranchMenu ? 'rotate-180 text-[#D4AF37]' : 'text-slate-400'}`}
                />
              </button>

              {showBranchMenu && (
                <div
                  role="listbox"
                  aria-label="Switch Operating Branch"
                  className="absolute right-0 mt-2 w-[min(288px,calc(100vw-24px))] sm:w-80 bg-white rounded-2xl border border-slate-200 shadow-2xl p-2 z-50"
                >
                  <div className="px-2.5 py-2 border-b border-slate-100 flex items-center justify-between">
                    <div>
                      <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                        All-Branch Switch Access
                      </p>
                      <p className="text-xs font-bold text-[#0B1F3A]">
                        Select Branch to View &amp; Manage
                      </p>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[10px] font-extrabold text-amber-800">
                      {branches.length} Branches
                    </span>
                  </div>

                  <div className="max-h-72 overflow-y-auto custom-scrollbar overscroll-contain py-1 space-y-1">
                    <button
                      type="button"
                      role="option"
                      aria-selected={isAllBranchesActive}
                      onClick={() => {
                        setShowBranchMenu(false);
                        setShowProfileMenu(false);
                        if (isAllBranchesActive) {
                          return;
                        }
                        const res = switchActiveBranch('all', 'All Branches') as
                          | { branchId: string; branchName: string; changed?: boolean }
                          | null;
                        setSelectedBranchId('all');
                        if (res && res.changed !== false && !window.location.pathname.includes('/collections')) {
                          addToast({
                            type: 'info',
                            title: 'All Branches View',
                            message: 'Showing consolidated data across all branches.',
                            duration: 2500,
                          });
                        }
                      }}
                      className={`w-full text-left px-3 py-2.5 rounded-xl flex items-center justify-between gap-2 transition-colors cursor-pointer border ${
                        isAllBranchesActive
                          ? 'bg-amber-50/70 text-[#0B1F3A] border-[#D4AF37]'
                          : 'bg-white hover:bg-slate-50 text-[#0B1F3A] border-transparent'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Building2 size={14} className={isAllBranchesActive ? 'text-[#B8860B]' : 'text-slate-400'} />
                        <div className="min-w-0">
                          <p className="text-xs font-bold truncate">All Branches</p>
                          <p className="text-[10px] truncate text-slate-500">
                            Consolidated view across all {branches.length} branches
                          </p>
                        </div>
                      </div>
                      {isAllBranchesActive && <CheckCircle2 size={15} className="text-[#B8860B] shrink-0" />}
                    </button>
                    {branches.map((branch) => {
                      const isActive =
                        !isAllBranchesActive &&
                        (activeMatchedBranch?.id === branch.id ||
                          (activeClaimBranchId ? matchBranchId(activeClaimBranchId, branch.id) : false));
                      const isHome = homeBranchId ? matchBranchId(homeBranchId, branch.id) : false;

                      return (
                        <button
                          key={branch.id}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          onClick={() => handleBranchSwitch(branch)}
                          className={`w-full text-left px-3 py-2 rounded-xl flex items-center justify-between gap-2 transition-colors cursor-pointer border ${
                            isActive
                              ? 'bg-amber-50/70 text-[#0B1F3A] border-[#D4AF37]'
                              : 'bg-white hover:bg-slate-50 text-[#0B1F3A] border-transparent'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-bold truncate">{branch.name}</span>
                              {isHome && (
                                <span
                                  className={`px-1.5 py-0.2 rounded text-[9px] font-bold uppercase ${
                                    isActive
                                      ? 'bg-[#D4AF37]/25 text-[#8C6808]'
                                      : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  Home
                                </span>
                              )}
                            </div>
                            <div className="text-[10.5px] truncate text-slate-500">
                              {branch.code} &bull; {branch.city || branch.state || 'Branch Office'}
                            </div>
                          </div>
                          {isActive && (
                            <CheckCircle2 size={15} className="text-[#B8860B] shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="hidden xl:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-50 border border-slate-200 text-[11px] font-semibold text-[#0B1F3A]">
              <Building2 size={13} className="text-[#D4AF37]" />
              <span className="truncate max-w-[190px]">{branchLabel}</span>
            </div>
          )}

          {/* Live Financial Clock (IST) */}
          <TopBarFinancialClock />

          {/* Duty / Attendance Status Badge (Staff Only — Admin & Relieved/Disabled accounts excluded) */}
          {user?.customClaims?.role !== 'admin' && checkUserAccessEligibility(user).allowed && (
            <Link
              to="/attendance"
              title="View Timesheet & Shift Log"
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-[11px] font-bold text-emerald-800 transition-colors cursor-pointer"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>Shift Active</span>
            </Link>
          )}

          {/* Workflow Notification Bell */}
          <div className="relative" ref={notifMenuRef}>
            <button
              type="button"
              onClick={() => setShowNotifications((prev) => !prev)}
              aria-label="Workflow notifications"
              className="relative p-2 rounded-xl text-slate-600 hover:text-[#0B1F3A] hover:bg-slate-100 border border-slate-200/80 transition-colors cursor-pointer min-h-[38px] min-w-[38px] flex items-center justify-center"
            >
              <Bell size={16} />
              {workflowNotifications.filter((n) => !n.isRead).length > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center">
                  {workflowNotifications.filter((n) => !n.isRead).length}
                </span>
              )}
            </button>
            {showNotifications && (
              <div className="absolute right-0 mt-2 w-[min(320px,calc(100vw-24px))] bg-white rounded-2xl border border-slate-200 shadow-2xl p-2 z-50 text-xs">
                <div className="px-2.5 py-2 border-b border-slate-100 flex items-center justify-between">
                  <span className="font-extrabold text-[#0B1F3A] uppercase tracking-wider text-[10.5px]">
                    Workflow Alerts ({workflowNotifications.length})
                  </span>
                  {workflowNotifications.some((n) => !n.isRead) && (
                    <button
                      type="button"
                      onClick={() => markAllWorkflowNotificationsRead(userRole, selectedBranchId || user?.customClaims?.branchId)}
                      className="text-[10.5px] font-bold text-blue-700 hover:underline cursor-pointer"
                    >
                      Mark all read
                    </button>
                  )}
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                  {workflowNotifications.length === 0 ? (
                    <div className="p-4 text-center text-slate-400">No workflow notifications yet.</div>
                  ) : (
                    workflowNotifications.slice(0, 15).map((notif) => (
                      <button
                        key={notif.id}
                        type="button"
                        onClick={() => {
                          markWorkflowNotificationRead(notif.id);
                          setShowNotifications(false);
                        }}
                        className={`w-full text-left p-2.5 hover:bg-slate-50 transition-colors cursor-pointer ${
                          notif.isRead ? 'opacity-70' : 'bg-amber-50/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[#0B1F3A]">{notif.title}</span>
                          <span className="text-[10px] text-slate-400">{notif.statusLabel}</span>
                        </div>
                        <p className="text-[11px] text-slate-600 mt-0.5">{notif.message}</p>
                        <span className="text-[10px] text-slate-400 mt-0.5 block">{notif.createdAtLabel}</span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Executive User Profile Trigger */}
          <div className="relative" ref={profileMenuRef}>
            <button
              type="button"
              onClick={() => setShowProfileMenu(!showProfileMenu)}
              aria-expanded={showProfileMenu}
              aria-haspopup="true"
              aria-label="User profile and settings menu"
              className="flex items-center gap-2 sm:gap-2.5 p-1 sm:pl-2 sm:pr-3.5 sm:py-1.5 rounded-full bg-white hover:bg-slate-50/80 border border-slate-200/90 hover:border-[#D4AF37]/60 transition-all duration-200 min-h-[38px] sm:min-h-[44px] cursor-pointer shadow-xs hover:shadow-sm group"
            >
              {/* Avatar with Gold Border Ring */}
              <div className="relative shrink-0">
                <div className="w-8 h-8 rounded-full p-[1.5px] bg-gradient-to-br from-[#F5D061] via-[#D4AF37] to-[#8C6808] shadow-xs">
                  <div className="w-full h-full rounded-full overflow-hidden bg-[#0B1F3A] flex items-center justify-center">
                    <Avatar
                      name={displayName}
                      src={user?.photoURL}
                      size="sm"
                    />
                  </div>
                </div>
                <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />
              </div>

              {/* User Label Info */}
              <div className="hidden sm:flex flex-col text-left justify-center min-w-0 max-w-[170px]">
                <span className="text-xs font-bold text-[#0B1F3A] group-hover:text-blue-900 transition-colors leading-tight truncate" title={displayName}>
                  {displayName}
                </span>
                <span className="text-[10.5px] font-semibold text-slate-500 leading-none mt-0.5 truncate flex items-center gap-1" title={topBarSubtitle}>
                  {isNameSameAsRole && <Building2 size={10} className="text-[#D4AF37] shrink-0" />}
                  <span className="truncate">{topBarSubtitle}</span>
                </span>
              </div>

              <ChevronDown
                size={14}
                className={`hidden sm:block text-slate-400 group-hover:text-[#0B1F3A] transition-transform duration-200 ${
                  showProfileMenu ? 'rotate-180' : ''
                }`}
              />
            </button>

            {/* Profile Dropdown Menu */}
            {showProfileMenu && (
              <div className="absolute right-0 top-[2.85rem] sm:top-[3.35rem] w-[250px] sm:w-[280px] max-w-[calc(100vw-20px)] bg-white rounded-2xl shadow-[0_10px_35px_rgba(11,31,58,0.14)] border border-slate-200/90 z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150 p-2 sm:p-2.5">
                {/* Header User Card inside Dropdown */}
                <div className="p-2 sm:p-2.5 rounded-xl bg-slate-50/90 border border-slate-200/70">
                  <div className="flex items-center gap-2.5 sm:gap-3">
                    <div className="relative shrink-0">
                      <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full p-[1.5px] bg-gradient-to-br from-[#F5D061] via-[#D4AF37] to-[#8C6808] shadow-xs">
                        <div className="w-full h-full rounded-full overflow-hidden bg-[#0B1F3A] flex items-center justify-center">
                          <Avatar
                            name={displayName}
                            src={user?.photoURL}
                            size="sm"
                          />
                        </div>
                      </div>
                      <span className="absolute bottom-0 right-0 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-white shadow-2xs" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="text-[11.5px] sm:text-xs font-bold text-[#0B1F3A] truncate font-sans leading-tight" title={displayName}>
                          {displayName}
                        </p>
                        <span className="px-1.5 py-0.2 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[8.5px] font-extrabold flex items-center gap-0.5 shrink-0">
                          <CheckCircle2 size={8.5} /> Verified
                        </span>
                      </div>
                      <p className="text-[10px] sm:text-[11px] text-slate-500 truncate font-sans mt-0.5" title={user?.email || 'staff@goldenleaf.finance'}>
                        {user?.email || 'staff@goldenleaf.finance'}
                      </p>
                      <div className="mt-0.5 flex items-center gap-1 text-[10px] sm:text-[10.5px] font-medium text-slate-600 truncate" title={branchLabel}>
                        <Building2 size={10} className="text-[#D4AF37] shrink-0" />
                        <span className="truncate">
                          {branchLabel}
                          {!isNameSameAsRole ? ` • ${roleName}` : ''}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Quick Operational Links */}
                <div className="mt-1.5 pt-1.5 sm:mt-2 sm:pt-2 border-t border-slate-100 space-y-0.5">
                  {user?.customClaims?.role !== 'admin' && (
                    <Link
                      to="/attendance"
                      onClick={() => setShowProfileMenu(false)}
                      className="flex items-center gap-2 px-2.5 py-1.5 sm:px-3 sm:py-2 text-[11px] sm:text-xs font-semibold rounded-lg sm:rounded-xl text-slate-700 hover:text-[#0B1F3A] hover:bg-slate-100 transition-colors"
                    >
                      <Clock size={13} className="text-slate-500 shrink-0" />
                      <span className="truncate">My Duty Timesheet & GPS</span>
                    </Link>
                  )}

                  {user?.customClaims?.role === 'admin' ? (
                    <>
                      <Link
                        to="/admin/staff-profiles"
                        onClick={() => setShowProfileMenu(false)}
                        className="flex items-center gap-2 px-2.5 py-1.5 sm:px-3 sm:py-2 text-[11px] sm:text-xs font-semibold rounded-lg sm:rounded-xl text-slate-700 hover:text-[#0B1F3A] hover:bg-slate-100 transition-colors"
                      >
                        <UserCog size={13} className="text-[#0B1F3A] shrink-0" />
                        <span className="truncate">Staff Profile Management</span>
                      </Link>
                      <Link
                        to="/admin/compensation"
                        onClick={() => setShowProfileMenu(false)}
                        className="flex items-center gap-2 px-2.5 py-1.5 sm:px-3 sm:py-2 text-[11px] sm:text-xs font-semibold rounded-lg sm:rounded-xl text-slate-700 hover:text-[#0B1F3A] hover:bg-slate-100 transition-colors"
                      >
                        <DollarSign size={13} className="text-[#D4AF37] shrink-0" />
                        <span className="truncate">Fix Role & Staff Pay</span>
                      </Link>
                    </>
                  ) : (
                    <Link
                      to="/my-payslips"
                      onClick={() => setShowProfileMenu(false)}
                      className="flex items-center gap-2 px-2.5 py-1.5 sm:px-3 sm:py-2 text-[11px] sm:text-xs font-semibold rounded-lg sm:rounded-xl text-slate-700 hover:text-[#0B1F3A] hover:bg-slate-100 transition-colors"
                    >
                      <FileText size={13} className="text-[#D4AF37] shrink-0" />
                      <span className="truncate">My Payslips & Downloads</span>
                    </Link>
                  )}
                </div>

                {/* Direct Sign Out Button */}
                <div className="mt-1.5 pt-1.5 sm:mt-2 sm:pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full flex items-center justify-center gap-2 px-3 py-1.5 sm:py-2 text-[11px] sm:text-xs font-bold rounded-lg sm:rounded-xl bg-slate-50 hover:bg-rose-50 text-slate-600 hover:text-rose-600 border border-slate-200/70 hover:border-rose-200 transition-all duration-200 cursor-pointer group active:scale-[0.99]"
                  >
                    <LogOut size={12} className="text-slate-400 group-hover:text-rose-500 group-hover:-translate-x-0.5 transition-all" />
                    <span>Sign out</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};

export default TopBar;
