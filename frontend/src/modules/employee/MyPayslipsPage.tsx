// ──────────────────────────────────────────────────
// Golden Leaf Finance — Employee Self-Service My Payslips Page
// Direct Payslip Inspection & Institutional PDF Download for All Non-Admin Staff Roles
// ──────────────────────────────────────────────────

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Home,
  IndianRupee,
  TrendingDown,
  FileText,
  Download,
  Eye,
  Calendar,
  Building2,
  DollarSign,
  CheckCircle2,
  TrendingUp,
  Shield,
  CreditCard,
  User,
  ArrowRight,
  Wallet,
  Lock,
  Clock,
  Printer,
  ChevronRight,
  X,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuthStore, useUIStore } from '../../store';
import {
  getStaffPayslips,
  getEmployeeSalary,
  getEmployeeSalaries,
  getRoleSalary,
  calculateSalaryBreakdown,
  buildPayslipPDF,
} from '../../services/roleSalaryService';
import type { PayslipDownloadData, EmployeeSalaryConfig, RoleSalaryConfig } from '../../types/roleSalary.types';
import { ROLE_LABELS, type UserRole } from '../../types/auth.types';

export const MyPayslipsPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const { addToast } = useUIStore();
  const navigate = useNavigate();

  const userRole = (user?.customClaims?.role || 'collection_agent') as UserRole;
  const isAdmin = userRole === 'admin';

  const [payslips, setPayslips] = useState<PayslipDownloadData[]>([]);
  const [selectedSlip, setSelectedSlip] = useState<PayslipDownloadData | null>(null);
  const [isDownloading, setIsDownloading] = useState<string | null>(null);
  const [salaryConfig, setSalaryConfig] = useState<EmployeeSalaryConfig | null>(null);

  useEffect(() => {
    if (!isAdmin && user) {
      const slips = getStaffPayslips(user);
      setPayslips(slips);

      const empId = user.employeeId || (user.uid && !user.uid.startsWith('usr-') ? user.uid : '');
      const allEmployees = getEmployeeSalaries();
      if (empId && allEmployees[empId]) {
        setSalaryConfig(allEmployees[empId]);
      } else {
        setSalaryConfig(null);
      }
    }
  }, [isAdmin, user, userRole]);

  const handleDownload = async (slip: PayslipDownloadData) => {
    try {
      setIsDownloading(slip.id);
      await buildPayslipPDF(slip, true);
      addToast({
        type: 'success',
        title: 'Payslip Downloaded',
        message: `Payslip for ${slip.period} downloaded successfully.`,
      });
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Download Failed',
        message: err?.message || 'Could not generate payslip PDF. Please retry.',
      });
    } finally {
      setIsDownloading(null);
    }
  };

  const resolvedEmployeeId =
    user?.employeeId || (user?.uid && !user.uid.startsWith('usr-') ? user.uid : 'Not Assigned');
  const resolvedBranchName = user?.customClaims?.branchName || 'Not Assigned';
  const resolvedPan =
    (user?.customClaims as any)?.pan || (salaryConfig as any)?.employeePan || 'Not Linked';

  // If Admin somehow navigates here, show executive notice
  if (isAdmin) {
    return (
      <div className="space-y-6 pb-16 font-body text-[#0B1F3A]">
        {/* Breadcrumb & Open-Canvas Executive Header */}
        <div className="space-y-3">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-500">
            <Link
              to="/dashboard"
              className="inline-flex items-center hover:text-[#0B1F3A] transition-colors"
              aria-label="Dashboard Home"
            >
              <Home size={12.5} />
            </Link>
            <ChevronRight size={12} className="text-slate-400" />
            <Link to="/dashboard" className="hover:text-[#0B1F3A] transition-colors">
              Dashboard
            </Link>
            <ChevronRight size={12} className="text-slate-400" />
            <span className="font-semibold text-[#0B1F3A]">My Payslips</span>
          </nav>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-[#0B1F3A] border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] shrink-0 shadow-xs mt-0.5">
                <Wallet size={20} />
              </div>
              <div className="min-w-0">
                <h1 className="font-display font-bold text-xl sm:text-2xl text-[#0B1F3A] tracking-tight leading-tight">
                  Payslips &amp; Compensation
                </h1>
                <p className="text-slate-500 text-xs sm:text-[13px] mt-0.5 leading-relaxed">
                  Enterprise remuneration overview
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-8 border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.04)] text-center max-w-2xl mx-auto">
          <div className="w-14 h-14 rounded-2xl bg-[#FAF8F3] border border-[#E6D5A7] flex items-center justify-center mx-auto mb-4 text-[#9A7209]">
            <Shield size={28} />
          </div>
          <h2 className="text-xl font-bold text-[#0B1F3A] mb-2 font-display">
            Super Administrator Account
          </h2>
          <p className="text-sm text-slate-500 leading-relaxed mb-6">
            Administrative accounts represent corporate ownership and governing authority.
            Payslips are issued exclusively to salaried operational roles. As Super Admin,
            you have full authority to fix and adjust the monthly compensation, allowances,
            and deductions for all staff roles and employees.
          </p>
          <button
            type="button"
            onClick={() => navigate('/admin/compensation')}
            className="h-10 px-5 rounded-xl bg-[#0B1F3A] hover:bg-[#15345E] text-white text-xs font-semibold inline-flex items-center gap-2 shadow-sm transition-all cursor-pointer"
          >
            <IndianRupee size={15} className="text-[#D4AF37]" />
            <span>Go to Fix Role &amp; Staff Pay</span>
            <ArrowRight size={14} />
          </button>
        </div>
      </div>
    );
  }

  const latestSlip = payslips[0];
  const breakdown = salaryConfig ? calculateSalaryBreakdown(salaryConfig) : null;

  return (
    <div className="space-y-6 pb-16 font-body text-[#0B1F3A]">
      {/* ─── Breadcrumb & Open-Canvas Executive Header ─── */}
      <div className="space-y-3">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-500">
          <Link
            to="/dashboard"
            className="inline-flex items-center hover:text-[#0B1F3A] transition-colors"
            aria-label="Dashboard Home"
          >
            <Home size={12.5} />
          </Link>
          <ChevronRight size={12} className="text-slate-400" />
          <Link to="/dashboard" className="hover:text-[#0B1F3A] transition-colors">
            Dashboard
          </Link>
          <ChevronRight size={12} className="text-slate-400" />
          <span className="font-semibold text-[#0B1F3A]">My Payslips</span>
        </nav>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-[#0B1F3A] border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] shrink-0 shadow-xs mt-0.5">
              <Wallet size={20} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="font-display font-bold text-xl sm:text-2xl text-[#0B1F3A] tracking-tight leading-tight">
                  My Payslips &amp; Compensation
                </h1>
                {salaryConfig ? (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200/80 text-emerald-700 text-[10.5px] font-semibold whitespace-nowrap">
                    Pay Structure Fixed
                  </span>
                ) : (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#FAF8F3] border border-[#E6D5A7] text-[#7A5A0B] text-[10.5px] font-semibold whitespace-nowrap">
                    Pending Fixation
                  </span>
                )}
              </div>
              <p className="text-slate-500 text-xs sm:text-[13px] mt-0.5 leading-relaxed">
                View and download verified monthly salary statements and institutional breakdown
              </p>
            </div>
          </div>

          <div className="h-10 px-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs inline-flex items-center gap-2 text-xs self-start lg:self-auto shrink-0">
            <User size={14} className="text-[#9A7209] shrink-0" />
            <span className="text-[10.5px] uppercase tracking-wider font-semibold text-slate-500">
              ID:
            </span>
            <span className="font-manrope font-bold text-[#0B1F3A] tabular-nums whitespace-nowrap">
              {resolvedEmployeeId}
            </span>
          </div>
        </div>
      </div>

      {/* ─── Standardized 4-Card Salary Overview KPI Ribbon ─── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Monthly Gross Pay */}
        <div className="bg-white rounded-2xl border border-slate-200/90 hover:border-slate-300 shadow-[0_1px_4px_rgba(11,31,58,0.04)] px-5 py-4 flex flex-col justify-between gap-3 transition-colors">
          <div className="h-8 flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold text-slate-500 uppercase tracking-[0.07em] truncate">
              Monthly Gross Pay
            </span>
            <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-[#0B1F3A] shrink-0">
              <IndianRupee size={16} />
            </div>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[26px] leading-none font-manrope font-extrabold tracking-tight text-[#0B1F3A] tabular-nums">
              ₹{(breakdown?.grossMonthly || 0).toLocaleString('en-IN')}
            </span>
            <span className="text-[10.5px] font-semibold text-slate-600 bg-slate-100 border border-slate-200/80 px-2 py-0.5 rounded-full whitespace-nowrap">
              Gross
            </span>
          </div>
          <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11px] font-medium text-slate-500 font-manrope tabular-nums">
            <span className="w-1.5 h-1.5 rounded-full bg-[#0B1F3A] shrink-0" />
            <span className="truncate">
              Base: ₹{(salaryConfig?.baseMonthly || 0).toLocaleString('en-IN')} • HRA: ₹
              {(salaryConfig?.hraMonthly || 0).toLocaleString('en-IN')}
            </span>
          </div>
        </div>

        {/* Card 2: Monthly Deductions */}
        <div className="bg-white rounded-2xl border border-slate-200/90 hover:border-slate-300 shadow-[0_1px_4px_rgba(11,31,58,0.04)] px-5 py-4 flex flex-col justify-between gap-3 transition-colors">
          <div className="h-8 flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold text-slate-500 uppercase tracking-[0.07em] truncate">
              Monthly Deductions
            </span>
            <div className="w-9 h-9 rounded-xl bg-rose-50 border border-rose-200/70 flex items-center justify-center text-rose-700 shrink-0">
              <TrendingDown size={16} />
            </div>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span
              className={`text-[26px] leading-none font-manrope font-extrabold tracking-tight tabular-nums ${
                (breakdown?.totalDeductions || 0) > 0 ? 'text-rose-700' : 'text-[#0B1F3A]'
              }`}
            >
              ₹{(breakdown?.totalDeductions || 0).toLocaleString('en-IN')}
            </span>
            <span className="text-[10.5px] font-semibold text-rose-700 bg-rose-50 border border-rose-200/80 px-2 py-0.5 rounded-full whitespace-nowrap">
              Statutory
            </span>
          </div>
          <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
            <span className="truncate">Statutory PF, ESI, PT &amp; TDS</span>
          </div>
        </div>

        {/* Card 3: Net Take-Home Pay (Executive Deep Navy Card) */}
        <div className="bg-[#0B1F3A] border border-[#16345C] rounded-2xl px-5 py-4 text-white shadow-[0_6px_20px_rgba(11,31,58,0.16)] flex flex-col justify-between gap-3">
          <div className="h-8 flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold text-slate-300 uppercase tracking-[0.07em] truncate">
              Net Take-Home Pay
            </span>
            <div className="w-9 h-9 rounded-xl bg-white/10 border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] shrink-0">
              <CheckCircle2 size={16} />
            </div>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[26px] leading-none font-manrope font-extrabold tracking-tight text-white tabular-nums">
              ₹{(breakdown?.netSalary || 0).toLocaleString('en-IN')}
            </span>
            <span
              className={`text-[10.5px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap border ${
                salaryConfig
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30'
                  : 'bg-[#D4AF37]/20 text-[#F5D061] border-[#D4AF37]/35'
              }`}
            >
              {salaryConfig ? 'Fixed' : 'Pending'}
            </span>
          </div>
          <div className="pt-2.5 border-t border-white/10 flex items-center gap-1.5 text-[11px] font-medium text-slate-300">
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                salaryConfig ? 'bg-emerald-400' : 'bg-[#D4AF37]'
              }`}
            />
            <span className="truncate">
              {salaryConfig ? 'Fixed by Corporate Administration' : 'Pending Corporate Fixation'}
            </span>
          </div>
        </div>

        {/* Card 4: Annual CTC */}
        <div className="bg-white rounded-2xl border border-slate-200/90 hover:border-slate-300 shadow-[0_1px_4px_rgba(11,31,58,0.04)] px-5 py-4 flex flex-col justify-between gap-3 transition-colors">
          <div className="h-8 flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold text-slate-500 uppercase tracking-[0.07em] truncate">
              Annual CTC
            </span>
            <div className="w-9 h-9 rounded-xl bg-[#FAF8F3] border border-[#E6D5A7] flex items-center justify-center text-[#9A7209] shrink-0">
              <Wallet size={16} />
            </div>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[26px] leading-none font-manrope font-extrabold tracking-tight text-[#0B1F3A] tabular-nums">
              ₹{(((breakdown?.annualCtc || 0) / 100000)).toFixed(2)} L
            </span>
            <span className="text-[10.5px] font-semibold text-[#7A5A0B] bg-[#FAF8F3] border border-[#E6D5A7] px-2 py-0.5 rounded-full whitespace-nowrap">
              Annualized
            </span>
          </div>
          <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
            <span className="w-1.5 h-1.5 rounded-full bg-[#C9A227] shrink-0" />
            <span className="truncate">Cost to Company (Annualized)</span>
          </div>
        </div>
      </div>

      {/* ─── Two-Tier Disbursement Profile & Statutory Identifiers Card ─── */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.04)] overflow-hidden">
        <div className="px-5 sm:px-6 py-3.5 border-b border-slate-200/70 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#FAF8F3] border border-[#E6D5A7] text-[#9A7209] flex items-center justify-center shrink-0">
              <CreditCard size={15} />
            </div>
            <h3 className="font-jakarta font-bold text-sm text-[#0B1F3A]">
              Disbursement Profile &amp; Statutory Identifiers
            </h3>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
              salaryConfig?.bankAccountNumber
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                : 'bg-[#FAF8F3] text-[#7A5A0B] border-[#E6D5A7]'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                salaryConfig?.bankAccountNumber ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
            />
            {salaryConfig?.bankAccountNumber ? 'Bank Linked' : 'Bank Setup Pending'}
          </span>
        </div>

        <div className="bg-[#FAF8F3]/55 divide-y divide-slate-200/80 text-xs">
          {/* Row 1 */}
          <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80">
            <div className="px-5 py-3.5 space-y-1">
              <span className="text-[10.5px] font-bold uppercase tracking-[0.07em] text-slate-500 block">
                Employee ID
              </span>
              <p className="font-manrope font-bold text-[#0B1F3A] text-sm tabular-nums">
                {resolvedEmployeeId}
              </p>
            </div>
            <div className="px-5 py-3.5 space-y-1">
              <span className="text-[10.5px] font-bold uppercase tracking-[0.07em] text-slate-500 block">
                Role / Designation
              </span>
              <p className="font-jakarta font-bold text-[#0B1F3A] text-sm leading-snug">
                {ROLE_LABELS[userRole] || userRole}
              </p>
            </div>
            <div className="px-5 py-3.5 space-y-1">
              <span className="text-[10.5px] font-bold uppercase tracking-[0.07em] text-slate-500 block">
                Branch Name
              </span>
              <p className="font-jakarta font-bold text-[#0B1F3A] text-sm leading-snug">
                {resolvedBranchName}
              </p>
            </div>
          </div>

          {/* Row 2 */}
          <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80">
            <div className="px-5 py-3.5 space-y-1">
              <span className="text-[10.5px] font-bold uppercase tracking-[0.07em] text-slate-500 block">
                Bank &amp; Account
              </span>
              {salaryConfig?.bankAccountNumber ? (
                <p className="font-manrope font-bold text-[#0B1F3A] text-sm tabular-nums">
                  {salaryConfig.bankName || 'Bank'} •••• {salaryConfig.bankAccountNumber.slice(-4)}
                </p>
              ) : (
                <p className="text-slate-400 font-semibold text-xs">Not Linked</p>
              )}
            </div>
            <div className="px-5 py-3.5 space-y-1">
              <span className="text-[10.5px] font-bold uppercase tracking-[0.07em] text-slate-500 block">
                IFSC Code
              </span>
              {salaryConfig?.bankIfsc ? (
                <p className="font-manrope font-bold text-[#0B1F3A] text-sm tabular-nums">
                  {salaryConfig.bankIfsc}
                </p>
              ) : (
                <p className="text-slate-400 font-semibold text-xs">Not Linked</p>
              )}
            </div>
            <div className="px-5 py-3.5 space-y-1">
              <span className="text-[10.5px] font-bold uppercase tracking-[0.07em] text-slate-500 block">
                PAN / UAN
              </span>
              {resolvedPan !== 'Not Linked' ? (
                <p className="font-manrope font-bold text-[#0B1F3A] text-sm tabular-nums">
                  {resolvedPan}
                </p>
              ) : (
                <p className="text-slate-400 font-semibold text-xs">Not Linked</p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ─── Monthly Salary Statements ─── */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.04)] overflow-hidden">
        <div className="bg-[#0B1F3A] px-5 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start sm:items-center gap-2.5">
            <FileText size={16} className="text-[#D4AF37] shrink-0 mt-0.5 sm:mt-0" />
            <div>
              <h3 className="font-display font-bold text-sm text-white uppercase tracking-wide">
                Monthly Salary Statements
              </h3>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Instant PDF generation with institutional verification seal and itemized breakdown
              </p>
            </div>
          </div>
          <span
            className={`text-xs font-manrope font-semibold px-3 py-1 rounded-full self-start sm:self-auto inline-flex items-center gap-1.5 border ${
              payslips.length > 0
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30'
                : 'bg-white/10 text-slate-200 border-white/15'
            }`}
          >
            <CheckCircle2 size={13} />
            <span>
              {payslips.length === 0 ? 'No Statements Issued' : `${payslips.length} Statements Ready`}
            </span>
          </span>
        </div>

        {payslips.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-2.5">
            <div className="w-12 h-12 rounded-2xl bg-[#FAF8F3] border border-[#E6D5A7] flex items-center justify-center text-[#9A7209] mx-auto">
              <FileText size={22} />
            </div>
            <p className="text-sm font-semibold text-[#0B1F3A] font-display">
              No Salary Statements Issued
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
              No monthly salary statements have been processed or issued yet. Once Corporate HR &amp; Finance finalize an active payroll cycle, your verified statements will appear here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto w-full [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#FAF8F3] border-b border-[#E6D5A7]/70 text-[10.5px] font-bold uppercase tracking-[0.07em] text-[#7A5A0B] select-none">
                  <th className="py-3 px-4 pl-6">Period</th>
                  <th className="py-3 px-4">Attendance</th>
                  <th className="py-3 px-4 text-right">Gross Earnings</th>
                  <th className="py-3 px-4 text-right">Deductions</th>
                  <th className="py-3 px-4 text-right">Net Credited</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 pr-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payslips.map((slip) => {
                  const totalDeductions =
                    slip.pfDeduction + slip.esiDeduction + slip.ptDeduction + slip.tdsDeduction;

                  return (
                    <tr key={slip.id} className="hover:bg-[#FAF8F3]/60 transition-colors">
                      <td className="py-3.5 px-4 pl-6">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-lg bg-[#FAF8F3] border border-[#E6D5A7] flex items-center justify-center text-[#9A7209] shrink-0">
                            <FileText size={15} />
                          </div>
                          <div>
                            <p className="font-jakarta font-bold text-[#0B1F3A] text-xs">
                              {new Date(slip.period + '-01').toLocaleDateString('en-IN', {
                                month: 'long',
                                year: 'numeric',
                              })}
                            </p>
                            <p className="text-[10.5px] text-slate-400 font-manrope tabular-nums">
                              Ref: {slip.id}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 font-manrope tabular-nums">
                          <span className="font-bold text-[#0B1F3A]">{slip.workingDays}</span>
                          <span className="text-slate-400">/ {slip.totalMonthDays} Days</span>
                          {slip.lopDays > 0 ? (
                            <span className="text-rose-600 font-bold text-[10.5px] ml-1">
                              ({slip.lopDays} LOP)
                            </span>
                          ) : (
                            <span className="text-emerald-600 font-bold text-[10.5px] ml-1">
                              (0 LOP)
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-right font-manrope font-bold text-[#0B1F3A] tabular-nums whitespace-nowrap">
                        ₹{slip.proRataGross.toLocaleString('en-IN')}
                      </td>

                      <td className="py-3.5 px-4 text-right font-manrope font-bold text-rose-700 tabular-nums whitespace-nowrap">
                        -₹{totalDeductions.toLocaleString('en-IN')}
                      </td>

                      <td className="py-3.5 px-4 text-right font-manrope font-extrabold text-emerald-700 text-sm tabular-nums whitespace-nowrap">
                        ₹{slip.netSalary.toLocaleString('en-IN')}
                      </td>

                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                          <CheckCircle2 size={11} /> Credited
                        </span>
                      </td>

                      <td className="py-3.5 px-4 pr-6 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedSlip(slip)}
                            className="h-8 px-3 rounded-lg border border-slate-200/90 bg-white text-[#0B1F3A] hover:bg-slate-50 font-semibold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                            title="View Breakdown"
                          >
                            <Eye size={13} className="text-slate-500" />
                            <span>View</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownload(slip)}
                            disabled={isDownloading === slip.id}
                            className="h-8 px-3 rounded-lg bg-[#0B1F3A] hover:bg-[#15345E] text-white font-semibold text-xs inline-flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                            title="Download PDF"
                          >
                            <Download size={13} className="text-[#D4AF37]" />
                            <span>{isDownloading === slip.id ? 'Generating...' : 'PDF'}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Payslip View Modal */}
      <AnimatePresence>
        {selectedSlip && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/60 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl shadow-2xl border border-slate-200/90 w-full max-w-2xl max-h-[92vh] overflow-y-auto"
            >
              {/* Institutional Header */}
              <div className="px-6 py-4 bg-[#0B1F3A] text-white flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-white/10 border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] font-bold font-display shadow-xs shrink-0">
                    GL
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-white font-display tracking-wide">
                      GOLDEN LEAF FINANCE LIMITED
                    </h3>
                    <p className="text-[11px] text-slate-300 mt-0.5">
                      Payslip for{' '}
                      {new Date(selectedSlip.period + '-01').toLocaleDateString('en-IN', {
                        month: 'long',
                        year: 'numeric',
                      })}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedSlip(null)}
                  className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="p-4 sm:p-6 space-y-4 sm:space-y-5">
                {/* Employee Info Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-4 rounded-xl bg-[#FAF8F3]/60 border border-[#E6D5A7]/70 text-xs">
                  <div>
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Employee</span>
                    <p className="font-jakarta font-bold text-[#0B1F3A] mt-0.5">{selectedSlip.employeeName}</p>
                    <p className="text-[10.5px] text-slate-500 font-manrope tabular-nums">{selectedSlip.employeeId}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Designation</span>
                    <p className="font-jakarta font-bold text-[#0B1F3A] mt-0.5">{selectedSlip.designation}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Branch</span>
                    <p className="font-jakarta font-bold text-[#0B1F3A] mt-0.5">{selectedSlip.branchName}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Bank Account</span>
                    <p className="font-manrope font-bold text-[#0B1F3A] mt-0.5">{selectedSlip.bankName}</p>
                    <p className="text-[10.5px] text-slate-500 font-manrope tabular-nums">
                      {selectedSlip.bankAccountNumber}
                    </p>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">IFSC</span>
                    <p className="font-manrope font-bold text-[#0B1F3A] tabular-nums mt-0.5">{selectedSlip.bankIfsc}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Attendance</span>
                    <p className="font-manrope font-bold text-[#0B1F3A] tabular-nums mt-0.5">
                      {selectedSlip.workingDays} / {selectedSlip.totalMonthDays} Days
                    </p>
                  </div>
                </div>

                {/* Earnings vs Deductions 2-Column Table */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Earnings Column */}
                  <div className="border border-slate-200/90 rounded-xl overflow-hidden">
                    <div className="bg-[#FAF8F3] px-4 py-2.5 border-b border-[#E6D5A7]/60 font-bold text-[11px] uppercase tracking-wider text-[#7A5A0B] flex justify-between">
                      <span>Earnings</span>
                      <span>Amount (₹)</span>
                    </div>
                    <div className="p-3.5 space-y-2 text-xs divide-y divide-slate-100">
                      <div className="flex justify-between pt-1">
                        <span className="text-slate-600">Basic Salary</span>
                        <span className="font-bold font-manrope tabular-nums">
                          ₹{selectedSlip.baseMonthly.toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="flex justify-between pt-1.5">
                        <span className="text-slate-600">House Rent Allowance (HRA)</span>
                        <span className="font-bold font-manrope tabular-nums">
                          ₹{selectedSlip.hraMonthly.toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="flex justify-between pt-1.5">
                        <span className="text-slate-600">Special Allowance</span>
                        <span className="font-bold font-manrope tabular-nums">
                          ₹{selectedSlip.specialAllowance.toLocaleString('en-IN')}
                        </span>
                      </div>
                      {(selectedSlip.variableIncentive || 0) > 0 && (
                        <div className="flex justify-between pt-1.5 text-emerald-700">
                          <span>Performance Incentive</span>
                          <span className="font-bold font-manrope tabular-nums">
                            +₹{(selectedSlip.variableIncentive || 0).toLocaleString('en-IN')}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between pt-2 border-t border-slate-200 font-bold text-[#0B1F3A]">
                        <span>Total Gross</span>
                        <span className="font-manrope tabular-nums text-[#0B1F3A]">
                          ₹{selectedSlip.proRataGross.toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Deductions Column */}
                  <div className="border border-slate-200/90 rounded-xl overflow-hidden">
                    <div className="bg-[#FAF8F3] px-4 py-2.5 border-b border-[#E6D5A7]/60 font-bold text-[11px] uppercase tracking-wider text-[#7A5A0B] flex justify-between">
                      <span>Deductions</span>
                      <span>Amount (₹)</span>
                    </div>
                    <div className="p-3.5 space-y-2 text-xs divide-y divide-slate-100">
                      <div className="flex justify-between pt-1">
                        <span className="text-slate-600">Provident Fund (PF)</span>
                        <span className="font-bold font-manrope tabular-nums">
                          ₹{selectedSlip.pfDeduction.toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="flex justify-between pt-1.5">
                        <span className="text-slate-600">Employees&apos; State Insurance (ESI)</span>
                        <span className="font-bold font-manrope tabular-nums">
                          ₹{selectedSlip.esiDeduction.toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="flex justify-between pt-1.5">
                        <span className="text-slate-600">Professional Tax (PT)</span>
                        <span className="font-bold font-manrope tabular-nums">
                          ₹{selectedSlip.ptDeduction.toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="flex justify-between pt-1.5">
                        <span className="text-slate-600">Income Tax (TDS)</span>
                        <span className="font-bold font-manrope tabular-nums">
                          ₹{selectedSlip.tdsDeduction.toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="flex justify-between pt-2 border-t border-slate-200 font-bold text-rose-700">
                        <span>Total Deductions</span>
                        <span className="font-manrope tabular-nums">
                          -₹
                          {(
                            selectedSlip.pfDeduction +
                            selectedSlip.esiDeduction +
                            selectedSlip.ptDeduction +
                            selectedSlip.tdsDeduction
                          ).toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Net Pay Highlight Banner */}
                <div className="p-4 rounded-xl bg-[#0B1F3A] text-white flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="text-[10.5px] font-bold text-slate-300 uppercase tracking-wider">
                      Net Take-Home Pay
                    </span>
                    <p className="text-2xl font-extrabold text-white font-manrope tabular-nums mt-0.5">
                      ₹{selectedSlip.netSalary.toLocaleString('en-IN')}
                    </p>
                  </div>
                  <span className="px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 font-semibold text-xs inline-flex items-center gap-1.5">
                    <CheckCircle2 size={14} /> Direct NEFT Transfer
                  </span>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="px-5 py-4 border-t border-slate-100 bg-slate-50/90 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setSelectedSlip(null)}
                  className="h-10 px-4 rounded-xl border border-slate-200/90 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 transition-colors text-center cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleDownload(selectedSlip);
                    setSelectedSlip(null);
                  }}
                  className="h-10 px-5 rounded-xl bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] text-xs font-semibold inline-flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
                >
                  <Download size={14} />
                  <span>Download Institutional PDF</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default MyPayslipsPage;
