// ──────────────────────────────────────────────────
// Golden Leaf Finance — Compensation & Salary Fixation Page
// Admin Console to Fix Baseline Pay per Role and Individual Overrides per Employee
// ──────────────────────────────────────────────────

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  IndianRupee,
  Users,
  Building2,
  Edit2,
  Plus,
  TrendingUp,
  Briefcase,
  Home,
  ChevronRight,
  X,
} from 'lucide-react';
import { useAuthStore, useUIStore } from '../../store';
import {
  getRoleSalaries,
  getRoleSalary,
  fixRoleSalary,
  getEmployeeSalaries,
  fixEmployeeSalary,
  calculateSalaryBreakdown,
} from '../../services/roleSalaryService';
import { getActiveStaffProfiles } from '../../services/staffService';
import { STAFF_ROLE_META } from '../../types/staff.types';
import type { UserRole } from '../../types/auth.types';
import type { RoleSalaryConfig, EmployeeSalaryConfig } from '../../types/roleSalary.types';
import type { CostCenter, EmploymentType } from '../../types/hrPayroll.types';
import {
  sanitizeSalaryInput,
  toSalaryStringFields,
  toSalaryNumericFields,
  type SalaryAmountFieldKey,
} from '../../utils/salaryInput';

const EARNING_INPUT_FIELDS: { key: SalaryAmountFieldKey; roleLabel: string; empLabel: string }[] = [
  { key: 'baseMonthly', roleLabel: 'Basic Salary (₹)', empLabel: 'Basic Pay (₹)' },
  { key: 'hraMonthly', roleLabel: 'HRA (₹)', empLabel: 'HRA (₹)' },
  { key: 'specialAllowance', roleLabel: 'Special Allowance (₹)', empLabel: 'Special Allowance (₹)' },
  { key: 'variablePayMonthly', roleLabel: 'Variable Pay / Incentive (₹)', empLabel: 'Variable Pay (₹)' },
];

const DEDUCTION_INPUT_FIELDS: { key: SalaryAmountFieldKey; roleLabel: string; empLabel: string }[] = [
  { key: 'pfEmployeeMonthly', roleLabel: 'PF Employee (₹)', empLabel: 'PF Deduction (₹)' },
  { key: 'esiEmployeeMonthly', roleLabel: 'ESI Employee (₹)', empLabel: 'ESI Deduction (₹)' },
  { key: 'ptMonthly', roleLabel: 'Professional Tax (PT ₹)', empLabel: 'Professional Tax (₹)' },
  { key: 'tdsMonthly', roleLabel: 'Estimated TDS (₹)', empLabel: 'TDS (₹)' },
];

const SalaryAmountInput: React.FC<{
  label: string;
  value: string;
  onChange: (next: string) => void;
  bold?: boolean;
}> = ({ label, value, onChange, bold = false }) => (
  <div>
    <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
      {label}
    </label>
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
        ₹
      </span>
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={value}
        placeholder="0"
        onFocus={(e) => {
          if (e.currentTarget.value === '0') {
            e.currentTarget.select();
          }
        }}
        onChange={(e) => onChange(sanitizeSalaryInput(e.target.value))}
        className={`h-10 w-full pl-7 pr-3 rounded-xl bg-slate-50/60 focus:bg-white border border-slate-200/90 focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 focus:outline-none font-manrope tabular-nums text-[13px] transition-all ${
          bold ? 'font-bold text-[#0B1F3A]' : 'font-semibold text-slate-800'
        }`}
      />
    </div>
  </div>
);

export const CompensationManagementPage: React.FC = () => {
  const currentUser = useAuthStore((s) => s.user);
  const { addToast } = useUIStore();
  const isAdmin = currentUser?.customClaims?.role === 'admin';

  // Active Tab: 'roles' (Fix Role Pay) | 'employees' (Fix Employee Pay)
  const [activeTab, setActiveTab] = useState<'roles' | 'employees'>('roles');

  // Role Salaries State
  const [roleSalaries, setRoleSalaries] = useState<Record<UserRole, RoleSalaryConfig>>({} as any);

  // Employee Salaries State
  const [employeeSalaries, setEmployeeSalaries] = useState<Record<string, EmployeeSalaryConfig>>({});

  // Modals
  const [editingRole, setEditingRole] = useState<RoleSalaryConfig | null>(null);
  const [editingEmployee, setEditingEmployee] = useState<EmployeeSalaryConfig | null>(null);

  // Form State for Role Fixation
  const [roleForm, setRoleForm] = useState({
    ...toSalaryStringFields({
      baseMonthly: 0,
      hraMonthly: 0,
      specialAllowance: 0,
      variablePayMonthly: 0,
      pfEmployeeMonthly: 0,
      esiEmployeeMonthly: 0,
      ptMonthly: 200,
      tdsMonthly: 0,
    }),
    costCenter: 'Operations' as CostCenter,
    employmentType: 'full_time' as EmploymentType,
  });

  // Form State for Employee Fixation
  const [employeeForm, setEmployeeForm] = useState({
    employeeId: '',
    employeeName: '',
    role: 'collection_agent' as UserRole,
    branchId: 'BR-01',
    ...toSalaryStringFields({
      baseMonthly: 0,
      hraMonthly: 0,
      specialAllowance: 0,
      variablePayMonthly: 0,
      pfEmployeeMonthly: 0,
      esiEmployeeMonthly: 0,
      ptMonthly: 200,
      tdsMonthly: 0,
    }),
    costCenter: 'Operations' as CostCenter,
    employmentType: 'full_time' as EmploymentType,
    bankAccountNumber: '10984523098',
    bankIfsc: 'HDFC0001723',
    bankName: 'HDFC Bank',
  });

  const loadData = () => {
    const roles = getRoleSalaries();
    setRoleSalaries(roles);

    const empSalaries = getEmployeeSalaries();
    setEmployeeSalaries(empSalaries);
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setEditingRole(null);
        setEditingEmployee(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Open Edit Role Pay Modal
  const handleOpenEditRole = (cfg: RoleSalaryConfig) => {
    setEditingRole(cfg);
    setRoleForm({
      ...toSalaryStringFields(cfg),
      costCenter: cfg.costCenter,
      employmentType: cfg.employmentType,
    });
  };

  // Submit Role Pay Fixation
  const handleSaveRoleSalary = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !editingRole) return;

    try {
      fixRoleSalary(
        editingRole.role,
        {
          ...roleForm,
          ...toSalaryNumericFields(roleForm),
        },
        currentUser
      );
      loadData();
      setEditingRole(null);
      addToast({
        type: 'success',
        title: 'Role Compensation Fixed',
        message: `Standard compensation structure updated for ${editingRole.roleTitle}.`,
      });
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Action Failed',
        message: err.message || 'Could not update role compensation.',
      });
    }
  };

  // Open Edit Employee Pay Modal
  const handleOpenEditEmployee = (empCfg: EmployeeSalaryConfig) => {
    setEditingEmployee(empCfg);
    setEmployeeForm({
      employeeId: empCfg.employeeId,
      employeeName: empCfg.employeeName,
      role: empCfg.role,
      branchId: empCfg.branchId || 'BR-01',
      ...toSalaryStringFields(empCfg),
      costCenter: empCfg.costCenter,
      employmentType: empCfg.employmentType,
      bankAccountNumber: empCfg.bankAccountNumber || '10984523098',
      bankIfsc: empCfg.bankIfsc || 'HDFC0001723',
      bankName: empCfg.bankName || 'HDFC Bank',
    });
  };

  // 1-Click Apply Role Template to Employee
  const handleApplyRoleTemplate = () => {
    const roleCfg = getRoleSalary(employeeForm.role);
    setEmployeeForm((prev) => ({
      ...prev,
      ...toSalaryStringFields(roleCfg),
      costCenter: roleCfg.costCenter,
      employmentType: roleCfg.employmentType,
    }));
    addToast({
      type: 'info',
      title: 'Baseline Applied',
      message: `Standard ${roleCfg.roleTitle} salary baseline loaded into form.`,
    });
  };

  const openAddEmployeeCompensation = () => {
    const activeStaff = getActiveStaffProfiles();
    const first = activeStaff[0];
    const role: UserRole = first ? (STAFF_ROLE_META[first.role]?.internalRole as UserRole) : 'collection_agent';
    const roleCfg = roleSalaries[role] || getRoleSalary(role);

    setEditingEmployee({} as any);
    setEmployeeForm({
      employeeId: first ? first.employeeId : '',
      employeeName: first ? first.fullName : '',
      role,
      branchId: first?.branchId || 'BR-01',
      ...toSalaryStringFields({
        baseMonthly: roleCfg?.baseMonthly ?? 0,
        hraMonthly: roleCfg?.hraMonthly ?? 0,
        specialAllowance: roleCfg?.specialAllowance ?? 0,
        variablePayMonthly: roleCfg?.variablePayMonthly ?? 0,
        pfEmployeeMonthly: roleCfg?.pfEmployeeMonthly ?? 0,
        esiEmployeeMonthly: roleCfg?.esiEmployeeMonthly ?? 0,
        ptMonthly: roleCfg?.ptMonthly ?? 200,
        tdsMonthly: roleCfg?.tdsMonthly ?? 0,
      }),
      costCenter: roleCfg?.costCenter || 'Operations',
      employmentType: 'full_time',
      bankAccountNumber: '',
      bankIfsc: '',
      bankName: '',
    });
  };

  // Submit Employee Pay Fixation
  const handleSaveEmployeeSalary = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;

    if (!employeeForm.employeeId.trim()) {
      addToast({ type: 'error', title: 'Validation Error', message: 'Employee ID is required.' });
      return;
    }

    try {
      fixEmployeeSalary(
        employeeForm.employeeId,
        {
          ...employeeForm,
          ...toSalaryNumericFields(employeeForm),
        },
        currentUser
      );
      loadData();
      setEditingEmployee(null);
      addToast({
        type: 'success',
        title: 'Employee Pay Fixed',
        message: `Custom compensation saved for ${employeeForm.employeeName} (${employeeForm.employeeId}).`,
      });
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Action Failed',
        message: err.message || 'Could not update employee compensation.',
      });
    }
  };

  // Live Calculations for Role Form
  const roleBreakdown = calculateSalaryBreakdown(toSalaryNumericFields(roleForm));

  // Live Calculations for Employee Form
  const employeeBreakdown = calculateSalaryBreakdown(toSalaryNumericFields(employeeForm));

  if (!isAdmin) {
    return (
      <div className="p-8 text-center flex flex-col items-center justify-center min-h-[50vh]">
        <h3 className="text-base font-bold text-slate-800">403 Forbidden: Admin Only</h3>
        <p className="text-xs text-slate-500 mt-1">
          Only Super Administrators can fix role and employee compensation packages.
        </p>
      </div>
    );
  }

  const roleList = Object.values(roleSalaries).filter((r) => r.role !== 'admin');
  const employeeOverrides = Object.values(employeeSalaries);
  const customOverridesCount = employeeOverrides.length;
  const avgMonthlyNet =
    roleList.length > 0
      ? Math.round(
          roleList.reduce((sum, r) => sum + calculateSalaryBreakdown(r).netSalary, 0) /
            roleList.length
        )
      : 0;
  const highestAnnualCtc =
    roleList.length > 0
      ? Math.max(...roleList.map((r) => calculateSalaryBreakdown(r).annualCtc))
      : 0;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="p-3 sm:p-5 lg:p-6 flex flex-col gap-5 max-w-full font-sans text-[#0B1F3A] pb-16"
    >
      {/* ── Executive Breadcrumb & Header ── */}
      <div className="space-y-3">
        <nav className="flex items-center gap-1.5 flex-wrap" aria-label="Breadcrumb">
          <Link
            to="/dashboard"
            className="text-slate-400 hover:text-[#9A7209] transition-colors p-1 rounded-md hover:bg-slate-100"
            title="Dashboard"
          >
            <Home size={13} />
          </Link>
          <ChevronRight size={12} className="text-slate-300" />
          <Link
            to="/dashboard"
            className="text-xs font-semibold text-slate-500 hover:text-[#0B1F3A] transition-colors px-1.5 py-0.5 rounded hover:bg-slate-100"
          >
            Admin
          </Link>
          <ChevronRight size={12} className="text-slate-300" />
          <span className="text-xs font-bold text-[#0B1F3A] px-2 py-0.5 bg-slate-100/80 rounded-md">
            Compensation &amp; Salary Fixation
          </span>
        </nav>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-[#0B1F3A] border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] shadow-sm shrink-0">
              <IndianRupee size={20} />
            </div>
            <div>
              <h1 className="text-2xl font-display font-bold text-[#0B1F3A] tracking-tight leading-tight">
                Compensation &amp; Salary Fixation
              </h1>
              <p className="text-xs sm:text-[13px] text-slate-500 mt-0.5">
                Admin Control Center &bull; Fix default salary baselines per role and customize compensation per employee
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={openAddEmployeeCompensation}
            className="h-10 px-4 rounded-xl bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] text-xs font-bold shadow-sm inline-flex items-center gap-2 cursor-pointer whitespace-nowrap transition-all active:scale-95 w-fit"
          >
            <Plus size={15} strokeWidth={2.5} />
            <span>Fix Individual Employee Pay</span>
          </button>
        </div>
      </div>

      {/* ── 4-Card Summary KPI Strip ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs hover:shadow-sm transition-shadow">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-[0.06em]">
              Operating Roles
            </span>
            <div className="w-9 h-9 rounded-xl bg-[#FAF8F3] border border-[#E6D5A7] flex items-center justify-center text-[#9A7209] shrink-0">
              <Briefcase size={17} />
            </div>
          </div>
          <div className="mt-3 font-manrope font-extrabold text-[28px] leading-none text-[#0B1F3A] tabular-nums">
            {roleList.length}
          </div>
          <p className="text-xs text-slate-500 mt-2">Configured role salary bands</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs hover:shadow-sm transition-shadow">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-[0.06em]">
              Custom Overrides
            </span>
            <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200/90 flex items-center justify-center text-[#0B1F3A] shrink-0">
              <Users size={17} />
            </div>
          </div>
          <div className="mt-3 font-manrope font-extrabold text-[28px] leading-none text-[#0B1F3A] tabular-nums">
            {customOverridesCount}
          </div>
          <p className="text-xs text-slate-500 mt-2">Individual employee packages</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs hover:shadow-sm transition-shadow">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-[0.06em]">
              Avg Monthly Net
            </span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200/80 flex items-center justify-center text-emerald-700 shrink-0">
              <IndianRupee size={17} />
            </div>
          </div>
          <div className="mt-3 font-manrope font-extrabold text-[28px] leading-none text-[#0B1F3A] tabular-nums">
            ₹{avgMonthlyNet.toLocaleString('en-IN')}
          </div>
          <p className="text-xs text-slate-500 mt-2">Across active operating roles</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs hover:shadow-sm transition-shadow">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-[0.06em]">
              Highest Annual CTC
            </span>
            <div className="w-9 h-9 rounded-xl bg-[#FAF8F3] border border-[#E6D5A7] flex items-center justify-center text-[#9A7209] shrink-0">
              <TrendingUp size={17} />
            </div>
          </div>
          <div className="mt-3 font-manrope font-extrabold text-[28px] leading-none text-[#7A5A0B] tabular-nums">
            ₹{highestAnnualCtc.toLocaleString('en-IN')}
          </div>
          <p className="text-xs text-slate-500 mt-2">Top leadership role package</p>
        </div>
      </div>

      {/* ── Segmented Tabs Switcher ── */}
      <div className="bg-white p-1.5 rounded-2xl border border-slate-200/90 shadow-xs inline-flex items-center gap-1.5 w-fit max-w-full overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => setActiveTab('roles')}
          className={`h-9 px-4 rounded-xl text-xs font-semibold transition-all cursor-pointer inline-flex items-center gap-2 whitespace-nowrap shrink-0 ${
            activeTab === 'roles'
              ? 'bg-[#0B1F3A] text-white shadow-xs'
              : 'text-slate-600 hover:text-[#0B1F3A] hover:bg-slate-50'
          }`}
        >
          <Building2 size={14} className={activeTab === 'roles' ? 'text-[#D4AF37]' : 'text-slate-400'} />
          <span>Fix Pay by Role (Institutional Baseline)</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-manrope font-semibold tabular-nums ${
              activeTab === 'roles'
                ? 'bg-white/15 text-[#F5D061]'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            {roleList.length}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('employees')}
          className={`h-9 px-4 rounded-xl text-xs font-semibold transition-all cursor-pointer inline-flex items-center gap-2 whitespace-nowrap shrink-0 ${
            activeTab === 'employees'
              ? 'bg-[#0B1F3A] text-white shadow-xs'
              : 'text-slate-600 hover:text-[#0B1F3A] hover:bg-slate-50'
          }`}
        >
          <Users size={14} className={activeTab === 'employees' ? 'text-[#D4AF37]' : 'text-slate-400'} />
          <span>Fix Pay by Employee (Custom Overrides)</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-manrope font-semibold tabular-nums ${
              activeTab === 'employees'
                ? 'bg-white/15 text-[#F5D061]'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            {customOverridesCount}
          </span>
        </button>
      </div>

      {/* ──────────────────────────────────────────────────────────── */}
      {/* TAB 1: ROLE PAY STRUCTURE (BASELINE FIXATION)                */}
      {/* ──────────────────────────────────────────────────────────── */}
      {activeTab === 'roles' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
            <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] border-b-2 border-[#D4AF37]/75 px-5 sm:px-6 py-4 flex items-center justify-between text-white">
              <div className="flex items-center gap-2.5">
                <h3 className="text-sm font-display font-bold text-white tracking-wide uppercase">
                  Institutional Role Salary Packages
                </h3>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-xs text-slate-200 font-manrope font-semibold tabular-nums">
                {roleList.length} Operating {roleList.length === 1 ? 'Role' : 'Roles'}
              </span>
            </div>

            <div className="overflow-x-auto w-full custom-scrollbar">
              <table className="w-full text-left text-xs border-collapse min-w-[1040px]">
                <thead>
                  <tr className="bg-[#FAF8F3] border-b border-[#E6D5A7]/60 text-[#7A5A0B] font-semibold text-[11px] uppercase tracking-[0.06em]">
                    <th className="py-3.5 px-5 text-left whitespace-nowrap">Role Title</th>
                    <th className="py-3.5 px-4 text-right whitespace-nowrap">Basic Pay</th>
                    <th className="py-3.5 px-4 text-right whitespace-nowrap">HRA</th>
                    <th className="py-3.5 px-4 text-right whitespace-nowrap">Special Allowance</th>
                    <th className="py-3.5 px-4 text-right whitespace-nowrap">Gross Pay (Monthly)</th>
                    <th className="py-3.5 px-4 text-right whitespace-nowrap">Deductions</th>
                    <th className="py-3.5 px-4 text-right whitespace-nowrap text-emerald-800">Net Take-Home</th>
                    <th className="py-3.5 px-4 text-right whitespace-nowrap">Annual CTC</th>
                    <th className="py-3.5 px-5 text-right whitespace-nowrap">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {roleList.map((cfg) => {
                    const b = calculateSalaryBreakdown(cfg);
                    return (
                      <tr key={cfg.role} className="hover:bg-[#FAF8F3]/60 transition-colors">
                        <td className="py-3.5 px-5">
                          <div className="font-display font-bold text-[#0B1F3A] text-[13px]">{cfg.roleTitle}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">{cfg.description}</div>
                        </td>
                        <td className="py-3.5 px-4 font-manrope tabular-nums text-right whitespace-nowrap font-semibold text-[#0B1F3A]">
                          ₹{cfg.baseMonthly.toLocaleString('en-IN')}
                        </td>
                        <td className="py-3.5 px-4 font-manrope tabular-nums text-right whitespace-nowrap text-slate-600">
                          ₹{cfg.hraMonthly.toLocaleString('en-IN')}
                        </td>
                        <td className="py-3.5 px-4 font-manrope tabular-nums text-right whitespace-nowrap text-slate-600">
                          ₹{cfg.specialAllowance.toLocaleString('en-IN')}
                        </td>
                        <td className="py-3.5 px-4 font-manrope tabular-nums text-right whitespace-nowrap font-bold text-[#0B1F3A]">
                          ₹{b.grossMonthly.toLocaleString('en-IN')}
                        </td>
                        <td className="py-3.5 px-4 font-manrope tabular-nums text-right whitespace-nowrap text-rose-700 font-semibold text-[11.5px]">
                          -₹{b.totalDeductions.toLocaleString('en-IN')}
                        </td>
                        <td className="py-3.5 px-4 font-manrope tabular-nums text-right whitespace-nowrap font-extrabold text-emerald-700 text-[13.5px]">
                          ₹{b.netSalary.toLocaleString('en-IN')}
                        </td>
                        <td className="py-3.5 px-4 font-manrope tabular-nums text-right whitespace-nowrap font-bold text-[#7A5A0B]">
                          ₹{b.annualCtc.toLocaleString('en-IN')}
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleOpenEditRole(cfg)}
                            className="h-8 px-3 rounded-lg bg-[#0B1F3A] hover:bg-[#132F58] text-white font-semibold text-xs border border-[#D4AF37]/40 shadow-2xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                          >
                            <Edit2 size={12} className="text-[#D4AF37] shrink-0" />
                            <span>Fix Pay</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {roleList.length > 0 && (
              <div className="px-5 sm:px-6 py-3 bg-[#FAF8F3]/60 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span className="font-manrope tabular-nums">
                  Showing <strong className="text-[#0B1F3A]">{roleList.length}</strong> institutional baseline role packages
                </span>
                <span className="font-manrope tabular-nums">
                  Avg Monthly Net:{' '}
                  <strong className="text-emerald-700">₹{avgMonthlyNet.toLocaleString('en-IN')}</strong>
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ──────────────────────────────────────────────────────────── */}
      {/* TAB 2: EMPLOYEE CUSTOM OVERRIDES                             */}
      {/* ──────────────────────────────────────────────────────────── */}
      {activeTab === 'employees' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
            <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] border-b-2 border-[#D4AF37]/75 px-5 sm:px-6 py-4 flex items-center justify-between text-white">
              <div className="flex items-center gap-2.5">
                <h3 className="text-sm font-display font-bold text-white tracking-wide uppercase">
                  Customized Employee Salary Packages
                </h3>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-xs text-slate-200 font-manrope font-semibold tabular-nums">
                {customOverridesCount} Custom {customOverridesCount === 1 ? 'Package' : 'Packages'}
              </span>
            </div>

            <div className="overflow-x-auto w-full custom-scrollbar">
              {customOverridesCount === 0 ? (
                <div className="p-12 text-center flex flex-col items-center justify-center">
                  <div className="w-12 h-12 rounded-2xl bg-[#FAF8F3] border border-[#E6D5A7] flex items-center justify-center text-[#9A7209] mb-3">
                    <Users size={22} />
                  </div>
                  <h4 className="text-sm font-display font-bold text-[#0B1F3A]">No custom employee overrides</h4>
                  <p className="text-xs text-slate-500 max-w-sm mt-1 mb-4">
                    All employees currently inherit their role-level fixed baseline pay. Click &ldquo;Fix Individual Employee Pay&rdquo;
                    to set custom compensation for an employee.
                  </p>
                  <button
                    type="button"
                    onClick={openAddEmployeeCompensation}
                    className="h-9 px-4 rounded-xl bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] text-xs font-bold transition-all shadow-sm inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Plus size={14} strokeWidth={2.5} />
                    <span>Fix Individual Employee Pay</span>
                  </button>
                </div>
              ) : (
                <table className="w-full text-left text-xs border-collapse min-w-[920px]">
                  <thead>
                    <tr className="bg-[#FAF8F3] border-b border-[#E6D5A7]/60 text-[#7A5A0B] font-semibold text-[11px] uppercase tracking-[0.06em]">
                      <th className="py-3.5 px-5 text-left whitespace-nowrap">Employee ID</th>
                      <th className="py-3.5 px-4 text-left whitespace-nowrap">Employee Name</th>
                      <th className="py-3.5 px-4 text-left whitespace-nowrap">Role</th>
                      <th className="py-3.5 px-4 text-right whitespace-nowrap">Monthly Gross</th>
                      <th className="py-3.5 px-4 text-right whitespace-nowrap">Deductions</th>
                      <th className="py-3.5 px-4 text-right whitespace-nowrap text-emerald-800">Net Take-Home</th>
                      <th className="py-3.5 px-4 text-right whitespace-nowrap">Annual CTC</th>
                      <th className="py-3.5 px-5 text-right whitespace-nowrap">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {employeeOverrides.map((sal) => {
                      const b = calculateSalaryBreakdown(sal);
                      return (
                        <tr key={sal.employeeId} className="hover:bg-[#FAF8F3]/60 transition-colors">
                          <td className="py-3.5 px-5 whitespace-nowrap">
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200/90 text-[#0B1F3A] text-[11px] font-manrope font-semibold tabular-nums whitespace-nowrap">
                              {sal.employeeId}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 font-display font-bold text-[#0B1F3A] text-[13px]">
                            {sal.employeeName}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#FAF8F3] text-[#7A5A0B] border border-[#E6D5A7] whitespace-nowrap">
                              {getRoleSalary(sal.role).roleTitle}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 font-manrope tabular-nums text-right whitespace-nowrap font-bold text-[#0B1F3A]">
                            ₹{b.grossMonthly.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3.5 px-4 font-manrope tabular-nums text-right whitespace-nowrap text-rose-700 font-semibold">
                            -₹{b.totalDeductions.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3.5 px-4 font-manrope tabular-nums text-right whitespace-nowrap font-extrabold text-emerald-700 text-[13.5px]">
                            ₹{b.netSalary.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3.5 px-4 font-manrope tabular-nums text-right whitespace-nowrap font-bold text-[#7A5A0B]">
                            ₹{b.annualCtc.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3.5 px-5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleOpenEditEmployee(sal)}
                              className="h-8 px-3 rounded-lg bg-[#0B1F3A] hover:bg-[#132F58] text-white font-semibold text-xs border border-[#D4AF37]/40 shadow-2xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                            >
                              <Edit2 size={12} className="text-[#D4AF37] shrink-0" />
                              <span>Edit Package</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            {customOverridesCount > 0 && (
              <div className="px-5 sm:px-6 py-3 bg-[#FAF8F3]/60 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span className="font-manrope tabular-nums">
                  Showing <strong className="text-[#0B1F3A]">{customOverridesCount}</strong> customized employee{' '}
                  {customOverridesCount === 1 ? 'package' : 'packages'}
                </span>
                <span>Overrides individual role baselines during payroll runs</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ──────────────────────────────────────────────────────────── */}
      {/* MODAL 1: EDIT ROLE PAY (ADMIN FIXATION)                      */}
      {/* ──────────────────────────────────────────────────────────── */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {editingRole && (
            <div
              onClick={() => setEditingRole(null)}
              className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm cursor-pointer"
            >
              <motion.div
                onClick={(e) => e.stopPropagation()}
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="bg-white rounded-3xl border border-slate-200/90 shadow-2xl w-full max-w-xl overflow-hidden cursor-default font-sans"
              >
                <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] border-b-2 border-[#D4AF37]/75 px-6 py-4 text-white flex items-center justify-between shrink-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <IndianRupee size={18} className="text-[#D4AF37] shrink-0" />
                    <h3 className="font-display font-bold text-sm text-white truncate">
                      Fix Salary for {editingRole.roleTitle}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingRole(null)}
                    className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    aria-label="Close modal"
                  >
                    <X size={18} />
                  </button>
                </div>

                <form onSubmit={handleSaveRoleSalary} className="p-6 space-y-4 max-h-[75vh] overflow-y-auto custom-scrollbar">
                  {/* Live Preview Card */}
                  <div className="p-4 rounded-2xl bg-[#FAF8F3] border border-[#E6D5A7] grid grid-cols-3 gap-2 divide-x divide-[#E6D5A7]/70 text-center">
                    <div className="px-2">
                      <div className="text-[10.5px] text-slate-500 font-semibold uppercase tracking-wider">Monthly Gross</div>
                      <div className="text-base font-manrope font-extrabold text-[#0B1F3A] mt-0.5 tabular-nums">
                        ₹{roleBreakdown.grossMonthly.toLocaleString('en-IN')}
                      </div>
                    </div>
                    <div className="px-2">
                      <div className="text-[10.5px] text-slate-500 font-semibold uppercase tracking-wider">Net Take-Home</div>
                      <div className="text-base font-manrope font-extrabold text-emerald-700 mt-0.5 tabular-nums">
                        ₹{roleBreakdown.netSalary.toLocaleString('en-IN')}
                      </div>
                    </div>
                    <div className="px-2">
                      <div className="text-[10.5px] text-slate-500 font-semibold uppercase tracking-wider">Annual CTC</div>
                      <div className="text-base font-manrope font-extrabold text-[#7A5A0B] mt-0.5 tabular-nums">
                        ₹{roleBreakdown.annualCtc.toLocaleString('en-IN')}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3.5 text-xs">
                    {EARNING_INPUT_FIELDS.map(({ key, roleLabel }) => (
                      <SalaryAmountInput
                        key={key}
                        label={roleLabel}
                        value={roleForm[key]}
                        bold
                        onChange={(next) => setRoleForm((p) => ({ ...p, [key]: next }))}
                      />
                    ))}
                  </div>

                  <div className="border-t border-slate-100 pt-3.5">
                    <h4 className="text-[11px] font-bold text-[#0B1F3A] uppercase tracking-wider mb-2.5">
                      Monthly Deductions
                    </h4>
                    <div className="grid grid-cols-2 gap-3.5 text-xs">
                      {DEDUCTION_INPUT_FIELDS.map(({ key, roleLabel }) => (
                        <SalaryAmountInput
                          key={key}
                          label={roleLabel}
                          value={roleForm[key]}
                          onChange={(next) => setRoleForm((p) => ({ ...p, [key]: next }))}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-2.5">
                    <button
                      type="button"
                      onClick={() => setEditingRole(null)}
                      className="h-10 px-4 rounded-xl bg-white hover:bg-slate-50 border border-slate-200/90 text-xs font-semibold text-[#0B1F3A] cursor-pointer transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="h-10 px-5 rounded-xl bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] text-xs font-bold shadow-sm cursor-pointer transition-all"
                    >
                      Save &amp; Fix Role Pay
                    </button>
                  </div>
                </form>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* ──────────────────────────────────────────────────────────── */}
      {/* MODAL 2: EDIT EMPLOYEE CUSTOM PAY                            */}
      {/* ──────────────────────────────────────────────────────────── */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {editingEmployee && (
            <div
              onClick={() => setEditingEmployee(null)}
              className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm cursor-pointer"
            >
              <motion.div
                onClick={(e) => e.stopPropagation()}
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="bg-white rounded-3xl border border-slate-200/90 shadow-2xl w-full max-w-2xl overflow-hidden cursor-default font-sans"
              >
                <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] border-b-2 border-[#D4AF37]/75 px-6 py-4 text-white flex items-center justify-between shrink-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <IndianRupee size={18} className="text-[#D4AF37] shrink-0" />
                    <h3 className="font-display font-bold text-sm text-white truncate">
                      Fix Pay for {employeeForm.employeeName || 'Employee'} ({employeeForm.employeeId || 'New'})
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingEmployee(null)}
                    className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    aria-label="Close modal"
                  >
                    <X size={18} />
                  </button>
                </div>

                <form onSubmit={handleSaveEmployeeSalary} className="p-6 space-y-4 max-h-[75vh] overflow-y-auto custom-scrollbar">
                  {/* 1-Click Role Template Button */}
                  <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-[#FAF8F3]/80 border border-[#E6D5A7]/80">
                    <span className="text-xs text-slate-600">
                      Apply standard fixed baseline for <strong className="text-[#0B1F3A]">{getRoleSalary(employeeForm.role).roleTitle}</strong>:
                    </span>
                    <button
                      type="button"
                      onClick={handleApplyRoleTemplate}
                      className="h-8 px-3 rounded-lg bg-white hover:bg-[#F4ECD6] text-[#7A5A0B] border border-[#E6D5A7] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Apply Role Template
                    </button>
                  </div>

                  {/* Live Preview Card */}
                  <div className="p-4 rounded-2xl bg-[#FAF8F3] border border-[#E6D5A7] grid grid-cols-3 gap-2 divide-x divide-[#E6D5A7]/70 text-center">
                    <div className="px-2">
                      <div className="text-[10.5px] text-slate-500 font-semibold uppercase tracking-wider">Monthly Gross</div>
                      <div className="text-base font-manrope font-extrabold text-[#0B1F3A] mt-0.5 tabular-nums">
                        ₹{employeeBreakdown.grossMonthly.toLocaleString('en-IN')}
                      </div>
                    </div>
                    <div className="px-2">
                      <div className="text-[10.5px] text-slate-500 font-semibold uppercase tracking-wider">Net Take-Home</div>
                      <div className="text-base font-manrope font-extrabold text-emerald-700 mt-0.5 tabular-nums">
                        ₹{employeeBreakdown.netSalary.toLocaleString('en-IN')}
                      </div>
                    </div>
                    <div className="px-2">
                      <div className="text-[10.5px] text-slate-500 font-semibold uppercase tracking-wider">Annual CTC</div>
                      <div className="text-base font-manrope font-extrabold text-[#7A5A0B] mt-0.5 tabular-nums">
                        ₹{employeeBreakdown.annualCtc.toLocaleString('en-IN')}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 text-xs">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                        Employee ID <span className="text-slate-400 font-normal normal-case tracking-normal">(Pick or Type)</span>
                      </label>
                      <input
                        type="text"
                        list="active-staff-compensation-list"
                        value={employeeForm.employeeId}
                        onChange={(e) => {
                          const val = e.target.value.toUpperCase();
                          const found = getActiveStaffProfiles().find(
                            (p) => p.employeeId.toUpperCase() === val
                          );
                          if (found) {
                            const internalRole = (STAFF_ROLE_META[found.role]?.internalRole || 'collection_agent') as UserRole;
                            const rCfg = roleSalaries[internalRole] || getRoleSalary(internalRole);
                            setEmployeeForm((p) => ({
                              ...p,
                              employeeId: found.employeeId,
                              employeeName: found.fullName,
                              role: internalRole,
                              branchId: found.branchId || p.branchId,
                              baseMonthly: rCfg?.baseMonthly !== undefined ? String(rCfg.baseMonthly) : p.baseMonthly,
                              hraMonthly: rCfg?.hraMonthly !== undefined ? String(rCfg.hraMonthly) : p.hraMonthly,
                              specialAllowance: rCfg?.specialAllowance !== undefined ? String(rCfg.specialAllowance) : p.specialAllowance,
                            }));
                          } else {
                            setEmployeeForm((p) => ({ ...p, employeeId: val }));
                          }
                        }}
                        placeholder="e.g. GLF-EMP-001"
                        className="w-full h-10 px-3.5 rounded-xl bg-slate-50/60 focus:bg-white border border-slate-200/90 focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 focus:outline-none font-manrope font-semibold tabular-nums text-[13px] text-[#0B1F3A] transition-all"
                      />
                      <datalist id="active-staff-compensation-list">
                        {getActiveStaffProfiles().map((p) => (
                          <option key={p.id} value={p.employeeId}>
                            {p.fullName} &bull; {STAFF_ROLE_META[p.role]?.label || p.role}
                          </option>
                        ))}
                      </datalist>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                        Employee Name
                      </label>
                      <input
                        type="text"
                        value={employeeForm.employeeName}
                        onChange={(e) => setEmployeeForm((p) => ({ ...p, employeeName: e.target.value }))}
                        placeholder="e.g. Full Legal Name"
                        className="w-full h-10 px-3.5 rounded-xl bg-slate-50/60 focus:bg-white border border-slate-200/90 focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 focus:outline-none font-semibold text-[13px] text-[#0B1F3A] transition-all"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                        Role
                      </label>
                      <select
                        value={employeeForm.role}
                        onChange={(e) => setEmployeeForm((p) => ({ ...p, role: e.target.value as UserRole }))}
                        className="w-full h-10 px-3.5 rounded-xl bg-slate-50/60 focus:bg-white border border-slate-200/90 focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 focus:outline-none font-semibold text-[13px] text-[#0B1F3A] cursor-pointer transition-all"
                      >
                        <option value="hr_payroll_manager">HR &amp; Payroll Manager</option>
                        <option value="branch_manager">Branch Manager</option>
                        <option value="credit_manager">Credit Manager</option>
                        <option value="collection_agent">Customer Relationship Officer (CRO)</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 text-xs">
                    {EARNING_INPUT_FIELDS.map(({ key, empLabel }) => (
                      <SalaryAmountInput
                        key={key}
                        label={empLabel}
                        value={employeeForm[key]}
                        bold
                        onChange={(next) => setEmployeeForm((p) => ({ ...p, [key]: next }))}
                      />
                    ))}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 text-xs">
                    {DEDUCTION_INPUT_FIELDS.map(({ key, empLabel }) => (
                      <SalaryAmountInput
                        key={key}
                        label={empLabel}
                        value={employeeForm[key]}
                        onChange={(next) => setEmployeeForm((p) => ({ ...p, [key]: next }))}
                      />
                    ))}
                  </div>

                  <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-2.5">
                    <button
                      type="button"
                      onClick={() => setEditingEmployee(null)}
                      className="h-10 px-4 rounded-xl bg-white hover:bg-slate-50 border border-slate-200/90 text-xs font-semibold text-[#0B1F3A] cursor-pointer transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="h-10 px-5 rounded-xl bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] text-xs font-bold shadow-sm cursor-pointer transition-all"
                    >
                      Save &amp; Fix Employee Pay
                    </button>
                  </div>
                </form>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </motion.div>
  );
};

export default CompensationManagementPage;

