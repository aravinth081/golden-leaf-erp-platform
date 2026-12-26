// ──────────────────────────────────────────────────
// Golden Leaf Finance — HR & Payroll Finance Enterprise Suite
// Corporate Module for HR & Payroll Finance Manager and Admin
// Complete RBAC, Maker-Checker Segregation, Effective-Dating,
// F&F Offboarding Revocation Guard, Statutory Filings & Audit Logs
// ──────────────────────────────────────────────────

import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  UserCheck, CalendarRange, CalendarCheck2, Banknote,
  ClipboardCheck, CheckCircle2, AlertTriangle,
  Lock, Download, Plus,
  TrendingUp, Clock, CalendarClock, IndianRupee, Check, X,
  Receipt, FileCheck2, ScrollText, Landmark, RotateCcw,
  Calculator
} from 'lucide-react';
import { PageHeader } from '../../components/ui';
import { useAuthStore, useUIStore } from '../../store';
import { parseEditableNumber, toNumericValue } from '../../utils/numericInput';
import {
  getSalaryRevisions,
  getActiveSalary,
  createSalaryRevision,
  getPayrollRuns,
  getPayrollSlips,
  initiateDraftPayrollRun,
  approvePayrollRun,
  generateBankTransferFile,
  lockPayrollPeriod,
  getStatutoryFilings,
  getExpenses,
  submitExpenseClaim,
  financeFinalApproveExpense,
  getFnFSettlements,
  createFnFSettlement,
  updateOffboardingChecklist,
  disburseFnFSettlement,
  getHiringProjections,
  getEsopGrants,
  getPayrollJournalEntries,
  getHRAuditLogs,
  getBankChangeRequests,
  requestBankDetailChange,
  approveBankDetailChange,
  getEmployeeDocVault,
  getAllEmployeeDocVaults,
  saveEmployeeDocVault,
  getEnrolledEmployees,
  clearHRMockData,
  purgeLegacyMockData,
} from '../../services/hrPayrollService';
import { fetchStaffUsersFromSupabase } from '../../services/staffService';
import { verifyOnboardingKycAndBgv } from '../../services/onboardingOfferService';
import {
  getAttendancePolicy,
  getPayrollAttendanceSummariesForPeriod,
  reviewAndFinalizeMonthlyAttendance,
} from '../../services/hrAttendanceService';
import { MakerCheckerViolationError } from '../../services/makerCheckerService';
import {
  canActorViewAdminProfiles,
  isProtectedAdminEmployeeId,
} from '../../utils/adminVisibility';
import type {
  SalaryRevision,
  PayrollRun,
  PayrollSlip,
  StatutoryFiling,
  ExpenseClaim,
  FnFSettlement,
  HiringProjection,
  EsopGrant,
  PayrollJournalEntry,
  HRAuditLogEntry,
  BankDetailChangeRequest,
  DocumentVault,
  CostCenter,
  EmploymentType,
  BgvStatus,
} from '../../types/hrPayroll.types';

type HRTabId = 'runs' | 'ctc' | 'kyc' | 'compliance' | 'exit' | 'expenses' | 'sandbox' | 'ledger';

const PAYROLL_MONTH_SHORT = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'] as const;
const PAYROLL_MONTH_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;

function formatPayrollPeriodMeta(period: string): { year: string; monthShort: string; monthLong: string } {
  const match = /^(\d{4})-(\d{2})$/.exec(period.trim());
  if (!match) {
    return { year: 'CYCLE', monthShort: period.slice(0, 4).toUpperCase(), monthLong: period };
  }
  const year = match[1];
  const monthIdx = Number(match[2]) - 1;
  if (monthIdx < 0 || monthIdx > 11) {
    return { year, monthShort: match[2], monthLong: period };
  }
  return {
    year,
    monthShort: PAYROLL_MONTH_SHORT[monthIdx],
    monthLong: `${PAYROLL_MONTH_LONG[monthIdx]} ${year}`,
  };
}

export const HRPayrollDashboardPage: React.FC = () => {
  const { user } = useAuthStore();
  const { addToast } = useUIStore();
  const [searchParams] = useSearchParams();
  const userId = user?.uid || 'user-unknown';
  const actorRole = user?.customClaims?.role || (user as any)?.role || null;

  // Active Top-Level Navigation Tab (supports ?tab= deep links from HR & Payroll Finance menu)
  const [activeTab, setActiveTab] = useState<HRTabId>(() => {
    const q = searchParams.get('tab') as HRTabId | null;
    return q && ['runs', 'ctc', 'kyc', 'compliance', 'exit', 'expenses', 'sandbox', 'ledger'].includes(q)
      ? q
      : 'runs';
  });

  useEffect(() => {
    const q = searchParams.get('tab') as HRTabId | null;
    if (q && ['runs', 'ctc', 'kyc', 'compliance', 'exit', 'expenses', 'sandbox', 'ledger'].includes(q)) {
      setActiveTab(q);
    } else if (!q) {
      setActiveTab('runs');
    }
  }, [searchParams]);

  // Core Data States
  const [runs, setRuns] = useState<PayrollRun[]>([]);
  const [slips, setSlips] = useState<PayrollSlip[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [salaries, setSalaries] = useState<SalaryRevision[]>([]);
  const [filings, setFilings] = useState<StatutoryFiling[]>([]);
  const [expenses, setExpenses] = useState<ExpenseClaim[]>([]);
  const [fnfList, setFnfList] = useState<FnFSettlement[]>([]);
  const [projections, setProjections] = useState<HiringProjection[]>([]);
  const [esops, setEsops] = useState<EsopGrant[]>([]);
  const [journalEntries, setJournalEntries] = useState<PayrollJournalEntry[]>([]);
  const [auditLogs, setAuditLogs] = useState<HRAuditLogEntry[]>([]);
  const [bankRequests, setBankRequests] = useState<BankDetailChangeRequest[]>([]);

  // Modals
  const [showDraftModal, setShowDraftModal] = useState(false);
  const [showSalaryModal, setShowSalaryModal] = useState(false);
  const [showBankChangeModal, setShowBankChangeModal] = useState(false);
  const [showFnFModal, setShowFnFModal] = useState(false);
  const [showVaultModal, setShowVaultModal] = useState(false);
  const [showExpenseModal, setShowExpenseModal] = useState(false);

  // Form states
  const [draftPeriod, setDraftPeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const [enrolledEmployees, setEnrolledEmployees] = useState<
    Array<{ id: string; name: string; branchId: string; designation: string }>
  >([]);
  const [docVaults, setDocVaults] = useState<Record<string, DocumentVault>>({});

  const [salaryForm, setSalaryForm] = useState({
    employeeId: '',
    designation: '',
    costCenter: 'Operations' as CostCenter,
    employmentType: 'full_time' as EmploymentType,
    ctcAnnual: '' as number | '',
    baseMonthly: '' as number | '',
    hraMonthly: '' as number | '',
    specialAllowance: '' as number | '',
    variablePayMonthly: '' as number | '',
    revisionReason: '',
  });

  const [vaultForm, setVaultForm] = useState<{
    employeeId: string;
    panNumber: string;
    panVerified: boolean;
    aadhaarNumber: string;
    aadhaarVerified: boolean;
    bgvStatus: BgvStatus;
    employmentType: EmploymentType;
    costCenter: CostCenter;
    offerLetterUrl: string;
    accountNumber: string;
    ifscCode: string;
    bankName: string;
    accountHolderName: string;
  }>({
    employeeId: '',
    panNumber: '',
    panVerified: false,
    aadhaarNumber: '',
    aadhaarVerified: false,
    bgvStatus: 'pending',
    employmentType: 'full_time',
    costCenter: 'Operations',
    offerLetterUrl: '',
    accountNumber: '',
    ifscCode: '',
    bankName: '',
    accountHolderName: '',
  });

  const [bankForm, setBankForm] = useState({
    employeeId: '',
    employeeName: '',
    accountNumber: '',
    ifscCode: '',
    bankName: '',
    accountHolderName: '',
    proposedAccountNumber: '',
    proposedIfsc: '',
    proposedBankName: '',
    proposedHolderName: '',
  });

  const [fnfForm, setFnfForm] = useState({
    employeeId: '',
    employeeName: '',
    resignationDate: new Date().toISOString().split('T')[0],
    lastWorkingDay: new Date().toISOString().split('T')[0],
    gratuityAmount: '' as number | '',
    leaveEncashmentAmount: '' as number | '',
    noticePeriodRecovery: '' as number | '',
    unpaidSalary: '' as number | '',
  });

  const [expenseForm, setExpenseForm] = useState({
    employeeId: '',
    employeeName: '',
    branchId: 'BR-01',
    category: 'travel' as ExpenseClaim['category'],
    amount: '' as number | '',
    description: '',
    date: new Date().toISOString().split('T')[0],
    hasGstItc: true,
    gstin: '33AAAAA0000A1Z5',
  });

  // Startup Hiring Sandbox Runway Simulator State (Page 2 Specification)
  const [simHires, setSimHires] = useState(5);
  const [simSalary, setSimSalary] = useState(50000);
  const [simDepartment, setSimDepartment] = useState<CostCenter>('Tech');
  const [simRunwayCash, setSimRunwayCash] = useState(8000000);
  const [simCurrentBurn, setSimCurrentBurn] = useState(400000);

  // Load all data
  const refreshData = () => {
    purgeLegacyMockData();
    const loadedRuns = getPayrollRuns();
    setRuns(loadedRuns);
    if (loadedRuns.length > 0) {
      const activeRunId = selectedRunId && loadedRuns.some((r) => r.id === selectedRunId)
        ? selectedRunId
        : loadedRuns[0].id;
      if (selectedRunId !== activeRunId) {
        setSelectedRunId(activeRunId);
      }
      setSlips(getPayrollSlips(activeRunId, actorRole));
    } else {
      if (selectedRunId !== '') {
        setSelectedRunId('');
      }
      setSlips([]);
    }
    setSalaries(getSalaryRevisions(undefined, actorRole));
    setFilings(getStatutoryFilings());
    setExpenses(getExpenses(undefined, actorRole));
    setFnfList(getFnFSettlements(actorRole));
    setProjections(getHiringProjections());
    setEsops(getEsopGrants());
    setJournalEntries(getPayrollJournalEntries());
    setAuditLogs(getHRAuditLogs());
    setBankRequests(getBankChangeRequests(actorRole));
    setEnrolledEmployees(getEnrolledEmployees(actorRole));
    setDocVaults(getAllEmployeeDocVaults(actorRole));
  };

  useEffect(() => {
    if (selectedRunId) {
      setSlips(getPayrollSlips(selectedRunId, actorRole));
    }
  }, [selectedRunId, actorRole]);

  useEffect(() => {
    refreshData();
    void fetchStaffUsersFromSupabase(actorRole).then(() => refreshData()).catch(() => {});
    const onLiveHrUpdate = () => refreshData();
    const events = [
      'glf_hr_cloud_synced',
      'glf-employees-updated',
      'glf-staff-updated',
      'glf-storage-sync',
      'storage',
    ];
    for (const evt of events) {
      window.addEventListener(evt, onLiveHrUpdate);
    }
    return () => {
      for (const evt of events) {
        window.removeEventListener(evt, onLiveHrUpdate);
      }
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (showExpenseModal) setShowExpenseModal(false);
      else if (showVaultModal) setShowVaultModal(false);
      else if (showFnFModal) setShowFnFModal(false);
      else if (showBankChangeModal) setShowBankChangeModal(false);
      else if (showSalaryModal) setShowSalaryModal(false);
      else if (showDraftModal) setShowDraftModal(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    showDraftModal,
    showSalaryModal,
    showBankChangeModal,
    showFnFModal,
    showVaultModal,
    showExpenseModal,
  ]);

  const hrKpis = useMemo(() => {
    const enrolledCount = enrolledEmployees.length;
    const kycVerifiedCount = enrolledEmployees.filter(
      (e) => (docVaults[e.id]?.bgvStatus || 'pending') === 'verified'
    ).length;
    const activeCtcCount = salaries.filter((s) => s.effectiveTo === null).length;
    const pendingBankCount = bankRequests.filter((r) => r.status === 'pending').length;
    const pendingExpenseCount = expenses.filter((e) => e.status !== 'finance_approved').length;
    const pendingFnFCount = fnfList.filter((f) => f.settlementStatus !== 'completed').length;
    return {
      enrolledCount,
      kycVerifiedCount,
      activeCtcCount,
      pendingBankCount,
      pendingExpenseCount,
      pendingFnFCount,
      totalPendingApprovals: pendingBankCount + pendingExpenseCount + pendingFnFCount,
    };
  }, [enrolledEmployees, docVaults, salaries, bankRequests, expenses, fnfList]);

  // Handle draft payroll initiation
  const handleInitiateDraft = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    try {
      const activeEnrolled = getEnrolledEmployees(actorRole);
      if (activeEnrolled.length === 0) {
        addToast({
          type: 'error',
          title: 'No Enrolled Employees',
          message:
            'Cannot initiate payroll: No enrolled employees found in Employee Master. Please add employees in Employee Management first.',
        });
        return;
      }

      const attendanceSummaries = getPayrollAttendanceSummariesForPeriod(draftPeriod, actorRole);
      const summaryByEmpId = new Map(attendanceSummaries.map((s) => [s.employeeId.toLowerCase(), s]));

      const payrollEmployees = activeEnrolled.map((emp) => {
        const activeSal = getActiveSalary(emp.id, actorRole);
        const vault = docVaults[emp.id] || getEmployeeDocVault(emp.id, actorRole);
        const base = activeSal?.baseMonthly || 30000;
        const hra = activeSal?.hraMonthly || Math.round(base * 0.4);
        const allowance = activeSal?.specialAllowance || 5000;
        const variable = activeSal?.variablePayMonthly || 0;
        const att = summaryByEmpId.get(emp.id.toLowerCase());
        const policy = getAttendancePolicy(emp.branchId);
        const grossMonthly = base + hra + allowance + variable;
        const hourlyRate = grossMonthly / 240;
        const overtimePay = att?.approvedOvertimeHours
          ? Math.round(att.approvedOvertimeHours * hourlyRate * (policy.overtimeMultiplier || 1.5))
          : 0;

        return {
          id: emp.id,
          name: emp.name,
          branchId: emp.branchId,
          role: emp.role,
          designation: activeSal?.designation || emp.designation,
          costCenter: activeSal?.costCenter || vault?.costCenter || 'Operations',
          employmentType: activeSal?.employmentType || vault?.employmentType || 'full_time',
          baseMonthly: base,
          hraMonthly: hra,
          specialAllowance: allowance,
          variableIncentive: variable,
          lopDays: att?.lopDays ?? 0,
          paidLeaveDays: att?.paidLeaveDays ?? 0,
          unpaidLeaveDays: att?.unpaidLeaveDays ?? 0,
          halfDays: att?.halfDays ?? 0,
          approvedOvertimeHours: att?.approvedOvertimeHours ?? 0,
          overtimePay,
          payableDays: att?.payableDays,
        };
      });

      const { run } = initiateDraftPayrollRun(draftPeriod, payrollEmployees, user);
      addToast({
        type: 'success',
        title: 'Draft Payroll Initiated',
        message: `Draft cycle ${run.period} created for ${run.totalEmployees} employees (Gross ₹${run.grossPayout.toLocaleString('en-IN')}).`,
      });
      setShowDraftModal(false);
      setSelectedRunId(run.id);
      refreshData();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Initiation Failed', message: err.message });
    }
  };

  // Handle KYC Document Vault & BGV save
  const handleSaveDocVault = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !vaultForm.employeeId) return;

    if (!canActorViewAdminProfiles(actorRole) && isProtectedAdminEmployeeId(vaultForm.employeeId)) {
      addToast({
        type: 'error',
        title: 'Access Restricted',
        message: 'Admin profile details and KYC vaults can only be viewed or modified by an Admin.',
      });
      return;
    }

    // Validate PAN & Aadhaar formats
    if (vaultForm.panNumber && vaultForm.panNumber.length !== 10) {
      addToast({
        type: 'error',
        title: 'Invalid PAN Number',
        message: 'PAN Number must be exactly 10 alphanumeric characters (e.g. ABCDE1234F).',
      });
      return;
    }
    if (vaultForm.aadhaarNumber && vaultForm.aadhaarNumber.length !== 12) {
      addToast({
        type: 'error',
        title: 'Invalid Aadhaar Number',
        message: 'Aadhaar Number must be exactly 12 numeric digits.',
      });
      return;
    }

    try {
      saveEmployeeDocVault(
        vaultForm.employeeId,
        {
          employeeId: vaultForm.employeeId,
          panNumber: vaultForm.panNumber,
          panVerified: vaultForm.panVerified,
          aadhaarNumber: vaultForm.aadhaarNumber,
          aadhaarVerified: vaultForm.aadhaarVerified,
          offerLetterUrl: vaultForm.offerLetterUrl || undefined,
          issuedDate: new Date().toISOString().split('T')[0],
          bgvStatus: vaultForm.bgvStatus,
          employmentType: vaultForm.employmentType,
          costCenter: vaultForm.costCenter,
          bankDetails: {
            accountNumber: vaultForm.accountNumber || '9182374981723',
            ifscCode: vaultForm.ifscCode || 'HDFC0001234',
            bankName: vaultForm.bankName || 'HDFC Bank',
            accountHolderName: vaultForm.accountHolderName || 'Employee',
            status: 'approved',
            approvedBy: user.uid,
            approvedAt: new Date().toISOString(),
          },
        },
        user
      );
      void verifyOnboardingKycAndBgv(
        vaultForm.employeeId,
        {
          panNumber: vaultForm.panNumber,
          panVerified: vaultForm.panVerified,
          aadhaarNumber: vaultForm.aadhaarNumber,
          aadhaarVerified: vaultForm.aadhaarVerified,
          bgvStatus: vaultForm.bgvStatus,
        },
        user
      ).catch(() => {});
      addToast({
        type: 'success',
        title: 'KYC Vault & BGV Status Updated',
        message: `Digital vault for ${vaultForm.employeeId} saved with BGV status: ${vaultForm.bgvStatus.toUpperCase()} and Cost Center: ${vaultForm.costCenter}.`,
      });
      setShowVaultModal(false);
      refreshData();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Save Failed', message: err.message });
    }
  };

  // Handle new expense submission
  const handleSubmitExpense = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    try {
      submitExpenseClaim(
        {
          employeeId: expenseForm.employeeId,
          employeeName: expenseForm.employeeName,
          branchId: expenseForm.branchId,
          category: expenseForm.category,
          amount: toNumericValue(expenseForm.amount),
          description: expenseForm.description,
          date: expenseForm.date,
          hasGstItc: expenseForm.hasGstItc,
          gstin: expenseForm.gstin,
        },
        user
      );
      addToast({
        type: 'success',
        title: 'Expense Claim Queued',
        message: 'Expense submitted with GL categorization and GST input tax credit calculation.',
      });
      setShowExpenseModal(false);
      refreshData();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Submission Blocked', message: err.message });
    }
  };

  // Handle audit-ready compliance register export
  const handleExportComplianceRegister = () => {
    try {
      const rows = [
        '--- GOLDEN LEAF FINANCE STATUTORY COMPLIANCE REGISTER & TAX AUDIT ---',
        `Generated: ${new Date().toISOString()} (UTC)`,
        `Authority: HR & Payroll Finance Manager (${userId})`,
        '',
        '1. STATUTORY FILINGS SCHEDULE & CHALLANS:',
        ...filings.map(
          (f) =>
            `- [${f.status.toUpperCase()}] ${f.type} (Period: ${f.period}) | Due Date: ${f.dueDate} | Amount: Rs. ${f.totalAmount}`
        ),
        '',
        '2. TDS & SECTION 194J/194C WITHHOLDING AUDIT BREAKDOWN:',
        ...slips.map(
          (s) =>
            `- Employee: ${s.employeeName} (${s.employeeId}) | Type: ${s.employmentType || 'full_time'} | Gross: Rs. ${s.proRataGross} | TDS: Rs. ${s.tdsDeduction} | PF: Rs. ${s.pfDeduction} | PT: Rs. ${s.ptDeduction}`
        ),
        '',
        '--- END OF COMPLIANCE REGISTER ---',
      ].join('\n');

      const blob = new Blob([rows], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `GLF_STATUTORY_COMPLIANCE_REGISTER_${draftPeriod}.txt`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      addToast({
        type: 'success',
        title: 'Compliance Register Exported',
        message: 'Audit-ready statutory register with TDS/194J/PF/ESI data exported.',
      });
    } catch (err: any) {
      addToast({ type: 'error', title: 'Export Failed', message: err.message });
    }
  };

  // Handle payroll approval with Maker-Checker verification
  const handleApproveRun = (runId: string) => {
    if (!user) return;
    try {
      approvePayrollRun(runId, user);
      addToast({
        type: 'success',
        title: 'Payroll Approved',
        message: 'Draft payroll approved and posted to General Ledger accounts.',
      });
      refreshData();
    } catch (err: any) {
      if (err instanceof MakerCheckerViolationError || err.statusCode === 403) {
        addToast({
          type: 'error',
          title: 'Maker-Checker Blocked (403)',
          message: err.message,
        });
      } else {
        addToast({ type: 'error', title: 'Approval Blocked', message: err.message });
      }
    }
  };

  // Handle period lock
  const handleLockPeriod = (period: string) => {
    if (!user) return;
    try {
      lockPayrollPeriod(period, user);
      reviewAndFinalizeMonthlyAttendance({ period, action: 'LOCK', reason: `Auto-locked upon payroll lock for ${period}` }, user);
      addToast({
        type: 'warning',
        title: 'Period Hard-Locked',
        message: `Payroll cycle ${period} has been sealed. Edits to attendance and salary for this cycle are now locked.`,
      });
      refreshData();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Lock Error', message: err.message });
    }
  };

  // Handle NEFT bank export
  const handleExportBankTransfer = (runId: string) => {
    try {
      const fileData = generateBankTransferFile(runId);
      const blob = new Blob([fileData], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `GLF_NEFT_TRANSFER_${selectedRun?.period || 'BATCH'}.txt`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      addToast({
        type: 'success',
        title: 'NEFT Transfer File Generated',
        message: 'RBI-compliant batch transfer file exported successfully.',
      });
    } catch (err: any) {
      addToast({ type: 'error', title: 'Export Failed', message: err.message });
    }
  };

  // Handle Effective-Dated Salary Revision
  const handleCreateSalaryRevision = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    try {
      createSalaryRevision(
        {
          ...salaryForm,
          ctcAnnual: toNumericValue(salaryForm.ctcAnnual),
          baseMonthly: toNumericValue(salaryForm.baseMonthly),
          hraMonthly: toNumericValue(salaryForm.hraMonthly),
          specialAllowance: toNumericValue(salaryForm.specialAllowance),
          variablePayMonthly: toNumericValue(salaryForm.variablePayMonthly),
        },
        user
      );
      addToast({
        type: 'success',
        title: 'Salary Revision Enacted',
        message: `New effective-dated revision recorded for ${salaryForm.employeeId}. Previous records preserved in history.`,
      });
      setShowSalaryModal(false);
      refreshData();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Revision Blocked', message: err.message });
    }
  };

  // Handle Bank Detail Change Request (Maker)
  const handleRequestBankChange = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    try {
      requestBankDetailChange(
        {
          employeeId: bankForm.employeeId,
          employeeName: bankForm.employeeName,
          currentBank: {
            accountNumber: bankForm.accountNumber,
            ifscCode: bankForm.ifscCode,
            bankName: bankForm.bankName,
            accountHolderName: bankForm.accountHolderName,
          },
          proposedBank: {
            accountNumber: bankForm.proposedAccountNumber,
            ifscCode: bankForm.proposedIfsc,
            bankName: bankForm.proposedBankName,
            accountHolderName: bankForm.proposedHolderName,
          },
        },
        user
      );
      addToast({
        type: 'info',
        title: 'Bank Change Queued for Checker',
        message: 'Proposed account details flagged for secondary checker approval.',
      });
      setShowBankChangeModal(false);
      refreshData();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Request Failed', message: err.message });
    }
  };

  // Handle Bank Detail Approval (Checker)
  const handleApproveBankChange = (requestId: string) => {
    if (!user) return;
    try {
      approveBankDetailChange(requestId, user);
      addToast({
        type: 'success',
        title: 'Bank Change Verified & Approved',
        message: 'Employee payout account updated in Document Vault.',
      });
      refreshData();
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Checker Blocked (403)',
        message: err.message,
      });
    }
  };

  // Handle Final Expense Approval
  const handleFinanceApproveExpense = (expenseId: string) => {
    if (!user) return;
    try {
      financeFinalApproveExpense(expenseId, 'GL-6100-STAFF-REIMBURSEMENT', user);
      addToast({
        type: 'success',
        title: 'Expense Final Approved',
        message: 'Reimbursement passed finance audit with GL categorization.',
      });
      refreshData();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Approval Blocked', message: err.message });
    }
  };

  // Handle F&F Creation
  const handleCreateFnF = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    createFnFSettlement(
      {
        ...fnfForm,
        gratuityAmount: toNumericValue(fnfForm.gratuityAmount),
        leaveEncashmentAmount: toNumericValue(fnfForm.leaveEncashmentAmount),
        noticePeriodRecovery: toNumericValue(fnfForm.noticePeriodRecovery),
        unpaidSalary: toNumericValue(fnfForm.unpaidSalary),
      },
      user
    );
    addToast({
      type: 'info',
      title: 'F&F Settlement Created',
      message: 'Settlement created with pending IT/Admin offboarding checklist.',
    });
    setShowFnFModal(false);
    refreshData();
  };

  // Handle F&F Checklist Update (Admin only)
  const handleToggleChecklist = (
    fnfId: string,
    current: FnFSettlement['offboardingChecklist'],
    field: 'laptopRevoked' | 'dbCredentialsRevoked' | 'financialAccessRevoked'
  ) => {
    if (!user) return;
    try {
      const updated = {
        laptopRevoked: field === 'laptopRevoked' ? !current.laptopRevoked : current.laptopRevoked,
        dbCredentialsRevoked:
          field === 'dbCredentialsRevoked' ? !current.dbCredentialsRevoked : current.dbCredentialsRevoked,
        financialAccessRevoked:
          field === 'financialAccessRevoked'
            ? !current.financialAccessRevoked
            : current.financialAccessRevoked,
      };
      updateOffboardingChecklist(fnfId, updated, user);
      addToast({
        type: 'info',
        title: 'Offboarding Checklist Updated',
        message: 'Revocation state updated for security compliance.',
      });
      refreshData();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Admin Required (403)', message: err.message });
    }
  };

  // Handle F&F Disbursal
  const handleDisburseFnF = (fnfId: string) => {
    if (!user) return;
    try {
      disburseFnFSettlement(fnfId, user);
      addToast({
        type: 'success',
        title: 'F&F Settlement Disbursed',
        message: 'Final dues cleared following complete asset revocation.',
      });
      refreshData();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Payout Blocked (403)', message: err.message });
    }
  };

  const selectedRun = runs.find((r) => r.id === selectedRunId) || runs[0];

  return (
    <div className="p-3 sm:p-5 lg:p-6 max-w-[1440px] mx-auto space-y-5 pb-16 font-sans text-[#0B1F3A]">
      {/* Executive Suite Header */}
      <PageHeader
        title="HR & Payroll Finance Module"
        subtitle="Corporate-wide HR Master, Maker-Checker Payroll Engine, Statutory Compliance & Period Locks"
        badge="Company-Wide Authority"
        breadcrumbs={[
          { label: 'Admin', href: '/dashboard' },
          { label: 'HR & Payroll Finance' },
        ]}
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setShowDraftModal(true)}
              className="h-9 px-4 rounded-xl bg-[#0B1F3A] hover:bg-[#163864] text-white font-bold text-xs shadow-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus size={15} className="text-[#D4AF37]" />
              <span>Initiate Draft Payroll</span>
            </button>
            <button
              type="button"
              onClick={() => setShowSalaryModal(true)}
              className="h-9 px-3.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 hover:border-slate-300 text-[#0B1F3A] font-bold text-xs shadow-2xs inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <IndianRupee size={14} className="text-[#D4AF37]" />
              <span>Salary Revision</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (window.confirm('Reset all HR/Payroll data to start fresh with clean empty records?')) {
                  clearHRMockData();
                  setSelectedRunId('');
                  setSlips([]);
                  setRuns([]);
                  refreshData();
                  addToast({
                    type: 'info',
                    title: 'HR Storage Cleared',
                    message: 'All local HR and payroll records have been cleanly reset.',
                  });
                }
              }}
              className="h-9 px-3 rounded-xl bg-slate-50 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 border border-slate-200 text-slate-600 font-semibold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              title="Clear all local HR/Payroll records"
            >
              <RotateCcw size={13} />
              <span>Reset Data</span>
            </button>
          </div>
        }
      />

      {/* Executive 5-Card KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
        <div className="bg-white rounded-2xl border border-slate-200/85 px-4 py-4 shadow-[0_1px_3px_rgba(11,31,58,0.04)] hover:border-slate-300 hover:shadow-[0_6px_18px_-6px_rgba(11,31,58,0.08)] transition-all flex flex-col justify-between min-h-[128px]">
          <div className="min-h-[36px] flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold uppercase tracking-[0.07em] text-slate-500 truncate">
              Enrolled Staff Roster
            </span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50/90 text-emerald-700 border border-emerald-200/75 flex items-center justify-center shrink-0">
              <UserCheck size={16} strokeWidth={2} />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline gap-1.5 min-w-0">
            <span className="text-[26px] leading-none font-extrabold text-[#0B1F3A] font-manrope tabular-nums tracking-tight">
              {hrKpis.enrolledCount}
            </span>
            <span className="text-xs font-semibold text-slate-400">Staff</span>
          </div>
          <div className="mt-3.5 pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11px] text-slate-500 font-medium font-manrope tabular-nums">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
            <span className="truncate">
              {hrKpis.kycVerifiedCount} BGV verified in vault
            </span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/85 px-4 py-4 shadow-[0_1px_3px_rgba(11,31,58,0.04)] hover:border-slate-300 hover:shadow-[0_6px_18px_-6px_rgba(11,31,58,0.08)] transition-all flex flex-col justify-between min-h-[128px]">
          <div className="min-h-[36px] flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold uppercase tracking-[0.07em] text-slate-500 truncate">
              Payroll Cycles
            </span>
            <div className="w-9 h-9 rounded-xl bg-slate-100/90 text-[#0B1F3A] border border-slate-200/90 flex items-center justify-center shrink-0">
              <CalendarRange size={16} strokeWidth={2} />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline gap-1.5 min-w-0">
            <span className="text-[26px] leading-none font-extrabold text-[#0B1F3A] font-manrope tabular-nums tracking-tight">
              {runs.length}
            </span>
            <span className="text-xs font-semibold text-slate-400">
              {runs.length === 1 ? 'Cycle' : 'Cycles'}
            </span>
          </div>
          <div className="mt-3.5 pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11px] text-slate-500 font-medium font-manrope tabular-nums">
            <span className="w-1.5 h-1.5 rounded-full bg-[#0B1F3A] shrink-0" />
            <span className="truncate">
              {selectedRun
                ? `Latest Net: ₹${selectedRun.netPayout.toLocaleString('en-IN')}`
                : 'Ready to initiate draft cycle'}
            </span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/85 px-4 py-4 shadow-[0_1px_3px_rgba(11,31,58,0.04)] hover:border-slate-300 hover:shadow-[0_6px_18px_-6px_rgba(11,31,58,0.08)] transition-all flex flex-col justify-between min-h-[128px]">
          <div className="min-h-[36px] flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold uppercase tracking-[0.07em] text-slate-500 truncate">
              Active CTC Plans
            </span>
            <div className="w-9 h-9 rounded-xl bg-[#FAF6EA] text-[#8A6A16] border border-[#E6D5A7]/90 flex items-center justify-center shrink-0">
              <Banknote size={16} strokeWidth={2} />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline gap-1.5 min-w-0">
            <span className="text-[26px] leading-none font-extrabold text-[#0B1F3A] font-manrope tabular-nums tracking-tight">
              {hrKpis.activeCtcCount}
            </span>
            <span className="text-xs font-semibold text-slate-400">Active</span>
          </div>
          <div className="mt-3.5 pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11px] text-slate-500 font-medium font-manrope tabular-nums">
            <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37] shrink-0" />
            <span className="truncate">
              {salaries.length} effective-dated {salaries.length === 1 ? 'record' : 'records'}
            </span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/85 px-4 py-4 shadow-[0_1px_3px_rgba(11,31,58,0.04)] hover:border-slate-300 hover:shadow-[0_6px_18px_-6px_rgba(11,31,58,0.08)] transition-all flex flex-col justify-between min-h-[128px]">
          <div className="min-h-[36px] flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold uppercase tracking-[0.07em] text-slate-500 truncate">
              Pending Approvals
            </span>
            <div className="w-9 h-9 rounded-xl bg-amber-50/90 text-amber-700 border border-amber-200/80 flex items-center justify-center shrink-0">
              <ClipboardCheck size={16} strokeWidth={2} />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline gap-1.5 min-w-0">
            <span className="text-[26px] leading-none font-extrabold text-[#0B1F3A] font-manrope tabular-nums tracking-tight">
              {hrKpis.totalPendingApprovals}
            </span>
            <span className="text-xs font-semibold text-slate-400">Queued</span>
          </div>
          <div className="mt-3.5 pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11px] text-slate-500 font-medium font-manrope tabular-nums">
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                hrKpis.totalPendingApprovals > 0 ? 'bg-amber-500' : 'bg-emerald-500'
              }`}
            />
            <span className="truncate">
              {hrKpis.pendingBankCount} bank · {hrKpis.pendingExpenseCount}{' '}
              {hrKpis.pendingExpenseCount === 1 ? 'claim' : 'claims'} · {hrKpis.pendingFnFCount} F&amp;F
            </span>
          </div>
        </div>

        <div
          onClick={() => setActiveTab('runs')}
          className="bg-gradient-to-br from-white via-[#FFFDF7] to-[#FAF6EA] rounded-2xl border border-[#E6D5A7] px-4 py-4 shadow-[0_2px_8px_rgba(140,104,8,0.08)] hover:border-[#D4AF37] hover:shadow-[0_8px_20px_-6px_rgba(140,104,8,0.16)] transition-all flex flex-col justify-between min-h-[128px] cursor-pointer"
        >
          <div className="min-h-[36px] flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold uppercase tracking-[0.07em] text-[#7A5A0B] font-manrope tabular-nums truncate">
              {selectedRun ? `Cycle ${selectedRun.period}` : 'Active Cycle'}
            </span>
            {selectedRun ? (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-bold uppercase tracking-wider shrink-0 border ${
                  selectedRun.status === 'locked'
                    ? 'bg-rose-50 text-rose-700 border-rose-200/90'
                    : selectedRun.status === 'approved'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200/90'
                    : 'bg-amber-50 text-amber-800 border-amber-200/90'
                }`}
              >
                {selectedRun.status === 'locked' ? (
                  <Lock size={10} />
                ) : (
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      selectedRun.status === 'approved' ? 'bg-emerald-500' : 'bg-amber-500'
                    }`}
                  />
                )}
                <span>{selectedRun.status}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-bold uppercase tracking-wider shrink-0 border bg-slate-100 text-slate-600 border-slate-200">
                Ready
              </span>
            )}
          </div>
          <div className="mt-2.5 flex items-baseline gap-1.5 min-w-0">
            <span className="text-[24px] leading-none font-extrabold text-[#0B1F3A] font-manrope tabular-nums tracking-tight truncate">
              {selectedRun ? `₹${selectedRun.netPayout.toLocaleString('en-IN')}` : ''}
            </span>
            <span className="text-xs font-semibold text-slate-500 shrink-0">
              {selectedRun ? 'Net' : 'No Run'}
            </span>
          </div>
          <div className="mt-3.5 pt-2.5 border-t border-[#EFE4C6]/80 flex items-center justify-between gap-2 text-[11px] text-slate-500 font-medium font-manrope tabular-nums">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37] shrink-0" />
              <span className="truncate">
                {selectedRun
                  ? `${selectedRun.totalEmployees} ${selectedRun.totalEmployees === 1 ? 'Employee' : 'Employees'} · ${selectedRun.payoutMode}`
                  : 'Initiate first cycle'}
              </span>
            </div>
            {selectedRun && (
              <span className="px-2 py-0.5 rounded-md bg-[#FAF6EA] border border-[#E6D5A7] text-[10px] font-bold text-[#7A5A0B] font-manrope tabular-nums shrink-0">
                {(() => {
                  const m = formatPayrollPeriodMeta(selectedRun.period);
                  return `${m.monthShort} ${m.year}`;
                })()}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Single-Row Segmented Navigation Container */}
      <div className="bg-white p-1 rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(11,31,58,0.04)] overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="flex items-center gap-0.5 min-w-max xl:min-w-0 xl:w-full">
          {(
            [
              { id: 'runs', label: 'Payroll Runs', icon: CalendarCheck2, count: runs.length },
              { id: 'ctc', label: 'CTC & Revisions', icon: Banknote, count: salaries.length },
              {
                id: 'kyc',
                label: 'KYC & Vault',
                icon: Landmark,
                count: hrKpis.pendingBankCount,
                isAlert: true,
              },
              { id: 'compliance', label: 'Statutory & Tax', icon: FileCheck2 },
              { id: 'exit', label: 'Attendance & F&F', icon: CalendarClock, count: fnfList.length },
              { id: 'expenses', label: 'Expenses & ITC', icon: Receipt, count: expenses.length },
              { id: 'sandbox', label: 'Hiring & ESOPs', icon: TrendingUp },
              { id: 'ledger', label: 'GL & Audit', icon: ScrollText, count: journalEntries.length },
            ] as Array<{
              id: HRTabId;
              label: string;
              icon: React.ElementType;
              count?: number;
              isAlert?: boolean;
            }>
          ).map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            const showBadge =
              typeof tab.count === 'number' && (tab.isAlert ? tab.count > 0 : tab.count > 0);
            return (
              <button
                type="button"
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`h-9 inline-flex items-center justify-center gap-1 px-2 xl:px-2.5 rounded-xl text-[11.5px] font-semibold whitespace-nowrap transition-all cursor-pointer xl:flex-1 ${
                  isActive
                    ? 'bg-[#0B1F3A] text-white shadow-xs'
                    : 'text-slate-600 hover:text-[#0B1F3A] hover:bg-slate-50'
                }`}
              >
                <Icon size={13} className={isActive ? 'text-[#D4AF37]' : 'text-slate-400'} />
                <span>{tab.label}</span>
                {showBadge && (
                  <span
                    className={`min-w-[16px] h-[16px] px-1 inline-flex items-center justify-center rounded-full text-[9.5px] font-manrope font-bold tabular-nums leading-none ${
                      isActive
                        ? 'bg-white/15 text-[#F5D061]'
                        : tab.isAlert
                        ? 'bg-amber-100 text-amber-800 border border-amber-200/80'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* ────────────────────────────────────────────────── */}
      {/* TAB 1: PAYROLL RUNS & DRAFT APPROVAL (MAKER-CHECKER) */}
      {/* ────────────────────────────────────────────────── */}
      {activeTab === 'runs' && (
        <div className="space-y-5">
          {runs.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.05)] overflow-hidden">
              <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] px-5 sm:px-6 py-3.5 border-b-2 border-[#D4AF37]/75 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <h2 className="text-xs font-bold text-white uppercase tracking-wider font-sans">
                    Payroll Runs &amp; Maker-Checker Engine
                  </h2>
                </div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 text-emerald-300 text-[11px] font-semibold border border-emerald-500/30">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  <span>Maker-Checker Active</span>
                </div>
              </div>

              <div className="p-10 sm:p-12 text-center flex flex-col items-center justify-center">
                <div className="w-14 h-14 rounded-2xl bg-[#FAF8F3] border border-[#E6D5A7]/80 flex items-center justify-center text-[#8A6A16] mb-3.5">
                  <CalendarRange size={26} />
                </div>
                <h3 className="text-base font-extrabold text-[#0B1F3A] font-display">
                  No Payroll Runs Initiated
                </h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto mt-1.5 leading-relaxed">
                  No active monthly payroll cycle has been created yet. Initiate a draft run to auto-calculate pro-rata gross salaries, statutory deductions, and General Ledger postings.
                </p>

                <div className="flex flex-wrap items-center justify-center gap-2 mt-4 mb-5">
                  <span className="px-2.5 py-1 rounded-full bg-[#FAF8F3] border border-[#E6D5A7]/70 text-[#7A5A0B] text-[11px] font-semibold">
                    Pro-Rata &amp; LOP Auto-Calc
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-[#FAF8F3] border border-[#E6D5A7]/70 text-[#7A5A0B] text-[11px] font-semibold">
                    PF / ESI / PT / TDS
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-[#FAF8F3] border border-[#E6D5A7]/70 text-[#7A5A0B] text-[11px] font-semibold">
                    Segregated Checker Approval
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setShowDraftModal(true)}
                  className="h-10 px-5 rounded-xl bg-[#0B1F3A] hover:bg-[#163864] text-white text-xs font-bold shadow-xs inline-flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <Plus size={15} className="text-[#D4AF37]" />
                  <span>Initiate Draft Payroll</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Compact Multi-Cycle Switcher (shown when multiple cycles exist) */}
              {runs.length > 1 && (
                <div className="bg-white px-4 py-2.5 rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(11,31,58,0.04)] flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.07em] text-slate-500">
                    <CalendarRange size={14} className="text-[#8A6A16]" />
                    <span>Select Payroll Cycle</span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    {runs.map((r) => {
                      const isSelected = r.id === selectedRunId;
                      const meta = formatPayrollPeriodMeta(r.period);
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setSelectedRunId(r.id)}
                          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold font-manrope tabular-nums border transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-[#0B1F3A] text-white border-[#0B1F3A] shadow-xs'
                              : 'bg-slate-50 text-[#0B1F3A] border-slate-200/90 hover:border-slate-300 hover:bg-slate-100/70'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              r.status === 'locked'
                                ? isSelected
                                  ? 'bg-rose-300'
                                  : 'bg-rose-500'
                                : r.status === 'approved'
                                ? isSelected
                                  ? 'bg-emerald-300'
                                  : 'bg-emerald-500'
                                : isSelected
                                ? 'bg-amber-300'
                                : 'bg-amber-500'
                            }`}
                          />
                          <span>
                            {meta.monthShort} {meta.year} · ₹{r.netPayout.toLocaleString('en-IN')}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Action Toolbar for Selected Run */}
              {selectedRun && (() => {
                const periodMeta = formatPayrollPeriodMeta(selectedRun.period);
                const fixedBurnAmount =
                  selectedRun.fixedBurn ||
                  (selectedRun.grossPayout - (selectedRun.variableIncentiveTotal || 0));

                return (
                  <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.04)] overflow-hidden">
                    <div className="px-5 sm:px-6 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-14 h-14 rounded-xl border border-[#E6D5A7] bg-[#FAF8F3] overflow-hidden flex flex-col shrink-0">
                          <div className="bg-[#0B1F3A] text-[#D4AF37] text-[10px] font-bold tracking-[0.14em] uppercase py-0.5 text-center font-manrope tabular-nums leading-tight">
                            {periodMeta.year}
                          </div>
                          <div className="flex-1 flex items-center justify-center text-sm font-extrabold text-[#0B1F3A] tracking-wider font-jakarta">
                            {periodMeta.monthShort}
                          </div>
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <h3 className="font-jakarta font-bold text-[#0B1F3A] text-base tracking-tight">
                              Payroll Run — {periodMeta.monthLong}
                            </h3>
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider border ${
                                selectedRun.status === 'approved'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200/90'
                                  : selectedRun.status === 'locked'
                                  ? 'bg-slate-100 text-slate-700 border-slate-300/90'
                                  : 'bg-amber-50 text-amber-800 border-amber-200/90'
                              }`}
                            >
                              {selectedRun.status === 'approved' ? (
                                <>
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Approved
                                </>
                              ) : selectedRun.status === 'locked' ? (
                                <>
                                  <Lock size={11} /> Locked
                                </>
                              ) : (
                                <>
                                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" /> Draft
                                </>
                              )}
                            </span>
                            <span className="text-[11px] font-semibold font-manrope tabular-nums text-slate-500 bg-slate-100/90 px-2 py-0.5 rounded-md border border-slate-200/70">
                              {selectedRun.period}
                            </span>
                          </div>

                          <p className="text-xs text-slate-500 mt-1 flex items-center gap-2 flex-wrap">
                            <span className="font-manrope tabular-nums font-medium text-slate-600">
                              {selectedRun.totalEmployees}{' '}
                              {selectedRun.totalEmployees === 1 ? 'Employee' : 'Employees'} · {selectedRun.payoutMode}
                            </span>
                            <span className="text-slate-300">•</span>
                            <span>One-click pro-rata for joiners/leavers &amp; LOP days integrated</span>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 flex-wrap shrink-0">
                        {selectedRun.status === 'draft' && (
                          <button
                            type="button"
                            onClick={() => handleApproveRun(selectedRun.id)}
                            className="h-10 inline-flex items-center gap-2 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-xs shadow-xs transition-colors cursor-pointer"
                            title="Segregated Checker action: Cannot approve if you initiated this draft run"
                          >
                            <CheckCircle2 size={15} />
                            <span>Approve &amp; Post (Checker Step)</span>
                          </button>
                        )}

                        {selectedRun.status === 'approved' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleExportBankTransfer(selectedRun.id)}
                              className="h-10 inline-flex items-center gap-2 px-4 rounded-xl bg-[#0B1F3A] hover:bg-[#163864] text-white font-semibold text-xs shadow-xs transition-colors cursor-pointer"
                            >
                              <Download size={14} className="text-[#D4AF37]" />
                              <span>Export NEFT File</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleLockPeriod(selectedRun.period)}
                              className="h-10 inline-flex items-center gap-2 px-4 rounded-xl bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 hover:border-rose-300 font-semibold text-xs transition-colors cursor-pointer"
                            >
                              <Lock size={14} />
                              <span>Hard-Lock Period</span>
                            </button>
                          </>
                        )}

                        {selectedRun.status === 'locked' && (
                          <span className="h-10 inline-flex items-center gap-2 px-4 rounded-xl bg-slate-100 text-slate-600 border border-slate-200 text-xs font-semibold">
                            <Lock size={14} /> Period Sealed &amp; Locked
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="border-t border-slate-200/80 bg-[#FAF8F3]/55 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 lg:divide-x lg:divide-slate-200/80">
                      <div className="px-5 py-3.5">
                        <div className="text-[10.5px] font-semibold uppercase tracking-[0.07em] text-slate-500">
                          Gross Payroll
                        </div>
                        <div className="text-base font-extrabold font-manrope tabular-nums mt-0.5 text-[#0B1F3A]">
                          ₹{selectedRun.grossPayout.toLocaleString('en-IN')}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">Total earnings</div>
                      </div>

                      <div className="px-5 py-3.5">
                        <div className="text-[10.5px] font-semibold uppercase tracking-[0.07em] text-slate-500">
                          Statutory Deductions
                        </div>
                        <div className="text-base font-extrabold font-manrope tabular-nums mt-0.5 text-rose-700">
                          ₹{selectedRun.totalDeductions.toLocaleString('en-IN')}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">TDS · PF · ESI · PT</div>
                      </div>

                      <div className="px-5 py-3.5">
                        <div className="text-[10.5px] font-semibold uppercase tracking-[0.07em] text-slate-500">
                          Net Disbursement
                        </div>
                        <div className="text-base font-extrabold font-manrope tabular-nums mt-0.5 text-emerald-700">
                          ₹{selectedRun.netPayout.toLocaleString('en-IN')}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">Bank transfer payable</div>
                      </div>

                      <div className="px-5 py-3.5">
                        <div className="text-[10.5px] font-semibold uppercase tracking-[0.07em] text-slate-500">
                          Fixed Burn
                        </div>
                        <div className="text-base font-extrabold font-manrope tabular-nums mt-0.5 text-[#0B1F3A]">
                          ₹{fixedBurnAmount.toLocaleString('en-IN')}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">Base &amp; allowances</div>
                      </div>

                      <div className="px-5 py-3.5">
                        <div className="text-[10.5px] font-semibold uppercase tracking-[0.07em] text-slate-500">
                          Variable Incentives
                        </div>
                        <div className="text-base font-extrabold font-manrope tabular-nums mt-0.5 text-[#7A5A0B]">
                          ₹{(selectedRun.variableIncentiveTotal || 0).toLocaleString('en-IN')}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">Performance &amp; bonus</div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Payslips Table */}
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.05)] overflow-hidden">
                <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] px-5 sm:px-6 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <h4 className="font-bold text-xs uppercase tracking-wider text-white font-manrope tabular-nums">
                      Payslips &amp; Pro-Rata Deductions ({slips.length})
                    </h4>
                  </div>
                  <div className="text-[11px] text-slate-300 font-manrope">
                    Formula: (Gross / 30) × (30 - LOP Days) + Arrears - Statutory Deductions
                  </div>
                </div>
                <div className="overflow-x-auto custom-scrollbar">
                  <table className="w-full text-left text-xs border-collapse min-w-[780px]">
                    <thead>
                      <tr className="bg-[#FAF8F3] text-[#7A5A0B] border-b border-[#E6D5A7]/60 text-[10.5px] uppercase tracking-[0.06em] font-semibold whitespace-nowrap">
                        <th className="py-3.5 px-5">Employee</th>
                        <th className="py-3.5 px-3">Cost Center</th>
                        <th className="py-3.5 px-3">Days / LOP</th>
                        <th className="py-3.5 px-3 text-right">Gross &amp; Additions</th>
                        <th className="py-3.5 px-3 text-right">Statutory Deductions</th>
                        <th className="py-3.5 px-3 text-right">Net Payout</th>
                        <th className="py-3.5 px-5 text-right">Bank &amp; IFSC</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {slips.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-10 text-center text-slate-400 text-xs">
                            No payslips generated for this cycle.
                          </td>
                        </tr>
                      ) : (
                        slips.map((s, idx) => {
                          const totalDed =
                            (s.pfDeduction || 0) +
                            (s.esiDeduction || 0) +
                            (s.ptDeduction || 0) +
                            (s.tdsDeduction || 0);
                          const dedParts: string[] = [];
                          if (s.pfDeduction > 0) dedParts.push(`PF ₹${s.pfDeduction.toLocaleString('en-IN')}`);
                          if (s.esiDeduction > 0) dedParts.push(`ESI ₹${s.esiDeduction.toLocaleString('en-IN')}`);
                          if (s.ptDeduction > 0) dedParts.push(`PT ₹${s.ptDeduction.toLocaleString('en-IN')}`);
                          if (s.tdsDeduction > 0) dedParts.push(`TDS ₹${s.tdsDeduction.toLocaleString('en-IN')}`);
                          const additionParts: string[] = [];
                          if (s.variableIncentive && s.variableIncentive > 0) {
                            additionParts.push(`Var +₹${s.variableIncentive.toLocaleString('en-IN')}`);
                          }
                          if (s.arrears > 0) {
                            additionParts.push(`Arr +₹${s.arrears.toLocaleString('en-IN')}`);
                          }

                          return (
                            <tr
                              key={s.id}
                              className={`transition-colors ${
                                idx % 2 === 1 ? 'bg-slate-50/35 hover:bg-[#FAF8F3]/60' : 'bg-white hover:bg-[#FAF8F3]/60'
                              }`}
                            >
                              <td className="py-3.5 px-5">
                                <div className="font-jakarta font-bold text-[13px] text-[#0B1F3A] whitespace-nowrap">
                                  {s.employeeName}
                                </div>
                                <div className="text-[11px] text-slate-500 font-manrope tabular-nums whitespace-nowrap mt-0.5">
                                  {s.designation} · {s.employeeId} · {s.branchId}
                                </div>
                              </td>
                              <td className="py-3.5 px-3 whitespace-nowrap">
                                <div className="flex flex-col gap-1 items-start">
                                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#FAF8F3] text-[#7A5A0B] border border-[#E6D5A7]">
                                    {s.costCenter || 'Operations'}
                                  </span>
                                  <span className="text-[10.5px] text-slate-500 font-medium">
                                    {s.employmentType === 'consultant'
                                      ? 'Consultant (1099)'
                                      : s.employmentType === 'intern'
                                      ? 'Intern'
                                      : 'Full-Time'}
                                  </span>
                                </div>
                              </td>
                              <td className="py-3.5 px-3 whitespace-nowrap font-manrope tabular-nums">
                                <div className="font-semibold text-[#0B1F3A]">{s.workingDays} / 30</div>
                                {s.lopDays > 0 ? (
                                  <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-50 text-rose-600 border border-rose-200">
                                    {s.lopDays} LOP
                                  </span>
                                ) : (
                                  <div className="text-[10.5px] text-emerald-700 font-medium mt-0.5">
                                    Full Attendance
                                  </div>
                                )}
                              </td>
                              <td className="py-3.5 px-3 text-right whitespace-nowrap font-manrope tabular-nums">
                                <div className="font-semibold text-[#0B1F3A]">
                                  ₹{(s.baseMonthly + s.hraMonthly).toLocaleString('en-IN')}
                                </div>
                                <div className="text-[10.5px] text-slate-400 mt-0.5">
                                  {additionParts.length > 0 ? (
                                    <span className="text-amber-800 font-semibold">{additionParts.join(' · ')}</span>
                                  ) : (
                                    'Base + HRA'
                                  )}
                                </div>
                              </td>
                              <td className="py-3.5 px-3 text-right whitespace-nowrap font-manrope tabular-nums">
                                <div className={`font-bold ${totalDed > 0 ? 'text-rose-700' : 'text-slate-500'}`}>
                                  {totalDed > 0 ? `− ₹${totalDed.toLocaleString('en-IN')}` : ''}
                                </div>
                                <div className="text-[10.5px] text-slate-500 mt-0.5">
                                  {s.employmentType === 'consultant' ? (
                                    <span className="text-amber-800 font-medium">
                                      194J TDS ₹{(s.tdsDeduction || 0).toLocaleString('en-IN')} (PF/ESI Exempt)
                                    </span>
                                  ) : dedParts.length > 0 ? (
                                    dedParts.join(' · ')
                                  ) : (
                                    'Nil deductions'
                                  )}
                                </div>
                              </td>
                              <td className="py-3.5 px-3 text-right whitespace-nowrap font-manrope tabular-nums">
                                <div className="font-extrabold text-emerald-700 text-sm">
                                  ₹{s.netSalary.toLocaleString('en-IN')}
                                </div>
                                <div className="text-[10.5px] text-slate-400 mt-0.5">Net payable</div>
                              </td>
                              <td className="py-3.5 px-5 text-right whitespace-nowrap font-manrope tabular-nums">
                                <div className="font-semibold text-[#0B1F3A] text-[11.5px]">
                                  {s.bankIfsc || '—'}
                                </div>
                                <div className="text-[10.5px] text-slate-400 mt-0.5">
                                  {s.bankAccountNumber ? `A/C •••• ${s.bankAccountNumber.slice(-4)}` : 'Not linked'}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ────────────────────────────────────────────────── */}
      {/* TAB 2: CTC & SALARY BUILDER (EFFECTIVE DATING)      */}
      {/* ────────────────────────────────────────────────── */}
      {activeTab === 'ctc' && (
        <div className="space-y-5">
          <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-[#0B1F3A] text-sm">
                CTC Structure Builder &amp; Salary Revisions
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Manage structured compensation packages and track effective-dated historical revisions.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowSalaryModal(true)}
              className="h-9 inline-flex items-center gap-1.5 px-4 rounded-xl bg-[#0B1F3A] hover:bg-[#163864] text-white font-bold text-xs shadow-xs cursor-pointer transition-colors"
            >
              <Plus size={15} className="text-[#D4AF37]" />
              <span>Enact Revision</span>
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.05)] overflow-hidden">
            <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] px-5 sm:px-6 py-3.5 border-b-2 border-[#D4AF37]/75 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <h4 className="font-bold text-xs uppercase tracking-wider text-white">
                  Effective-Dated Compensation Packages ({salaries.length})
                </h4>
              </div>
              <span className="text-[11px] text-slate-300 font-manrope tabular-nums">
                Immutable Revision Audit
              </span>
            </div>
            <div className="overflow-x-auto custom-scrollbar">
              <table className="w-full text-left text-xs min-w-[980px]">
                <thead>
                  <tr className="bg-[#FAF8F3] text-[#7A5A0B] border-b border-[#E6D5A7]/60 text-[11px] uppercase tracking-[0.06em] font-semibold whitespace-nowrap">
                    <th className="py-3.5 px-4">Employee</th>
                    <th className="py-3.5 px-4">Cost Center</th>
                    <th className="py-3.5 px-4">Type</th>
                    <th className="py-3.5 px-4">Designation</th>
                    <th className="py-3.5 px-4">Annual CTC</th>
                    <th className="py-3.5 px-4">Monthly Base</th>
                    <th className="py-3.5 px-4">HRA + Allowances</th>
                    <th className="py-3.5 px-4">Variable Pay</th>
                    <th className="py-3.5 px-4">Effective Dates</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4">Revision Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {salaries.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-10 text-center text-slate-400 text-xs">
                        No effective-dated salary records found. Click &quot;Enact Revision&quot; to configure employee compensation structures.
                      </td>
                    </tr>
                  ) : (
                    salaries.map((sal, idx) => {
                      const isActive = sal.effectiveTo === null;
                      return (
                        <tr
                          key={sal.id}
                          className={`transition-colors ${
                            idx % 2 === 1 ? 'bg-slate-50/35 hover:bg-[#FAF8F3]/60' : 'bg-white hover:bg-[#FAF8F3]/60'
                          }`}
                        >
                          <td className="py-3 px-4 font-bold text-[#0B1F3A] font-manrope tabular-nums">
                            {sal.employeeId}
                          </td>
                          <td className="py-3 px-4">
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#FAF8F3] text-[#7A5A0B] border border-[#E6D5A7]">
                              {sal.costCenter || 'Operations'}
                            </span>
                          </td>
                          <td className="py-3 px-4 uppercase text-[10px] font-semibold text-slate-600">
                            {sal.employmentType === 'consultant' ? 'Consultant' : sal.employmentType === 'intern' ? 'Intern' : 'Full-Time'}
                          </td>
                          <td className="py-3 px-4 text-slate-700">{sal.designation}</td>
                          <td className="py-3 px-4 font-bold text-[#0B1F3A] font-manrope tabular-nums">
                            ₹{sal.ctcAnnual.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 px-4 text-slate-700 font-manrope tabular-nums">
                            ₹{sal.baseMonthly.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 px-4 text-slate-600 font-manrope tabular-nums">
                            ₹{(sal.hraMonthly + sal.specialAllowance).toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 px-4 font-semibold text-amber-800 font-manrope tabular-nums">
                            ₹{(sal.variablePayMonthly || 0).toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 px-4 font-manrope tabular-nums text-[11px] text-slate-600">
                            {sal.effectiveFrom} → {sal.effectiveTo || 'Present (Active)'}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                isActive
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-300'
                                  : 'bg-slate-100 text-slate-500 border border-slate-200'
                              }`}
                            >
                              {isActive ? 'Active' : 'Archived'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-slate-500 italic">{sal.revisionReason}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────── */}
      {/* TAB 3: KYC VAULT & BANK MAKER-CHECKER              */}
      {/* ────────────────────────────────────────────────── */}
      {activeTab === 'kyc' && (
        <div className="space-y-5">
          {/* Digital Onboarding Document Vault & BGV Status Tracker */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-xs flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="font-bold text-[#0B1F3A] text-sm">
                Digital Onboarding Document Vault &amp; BGV Status Tracker
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Digital vault for PAN, Aadhaar, Bank Details, and Offer Letter. Background Verification (BGV) status tracking across all corporate branches.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (enrolledEmployees.length > 0) {
                  const first = enrolledEmployees[0];
                  const vault = docVaults[first.id] || getEmployeeDocVault(first.id, actorRole);
                  setVaultForm({
                    employeeId: first.id,
                    panNumber: (vault?.panNumber || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10),
                    panVerified: vault?.panVerified || false,
                    aadhaarNumber: (vault?.aadhaarNumber || '').replace(/\D/g, '').slice(0, 12),
                    aadhaarVerified: vault?.aadhaarVerified || false,
                    bgvStatus: vault?.bgvStatus || 'pending',
                    employmentType: vault?.employmentType || 'full_time',
                    costCenter: vault?.costCenter || 'Operations',
                    offerLetterUrl: vault?.offerLetterUrl || '',
                    accountNumber: vault?.bankDetails?.accountNumber || '',
                    ifscCode: vault?.bankDetails?.ifscCode || '',
                    bankName: vault?.bankDetails?.bankName || '',
                    accountHolderName: vault?.bankDetails?.accountHolderName || first.name,
                  });
                }
                setShowVaultModal(true);
              }}
              className="h-9 inline-flex items-center gap-1.5 px-4 rounded-xl bg-[#0B1F3A] hover:bg-[#163864] text-white font-bold text-xs shadow-xs cursor-pointer transition-colors"
            >
              <Plus size={15} className="text-[#D4AF37]" />
              <span>Onboard Employee / Update Vault</span>
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.05)] overflow-hidden">
            <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] px-5 sm:px-6 py-3.5 border-b-2 border-[#D4AF37]/75 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <h4 className="font-bold text-xs uppercase tracking-wider text-white font-manrope tabular-nums">
                  Corporate Employee Document Vaults &amp; KYC Registry ({enrolledEmployees.length})
                </h4>
              </div>
              <span className="text-[11px] text-slate-300">
                Mandatory for Finance Roles: BGV Verification &amp; Cost Center Tagging
              </span>
            </div>
            <div className="overflow-x-auto custom-scrollbar">
              <table className="w-full text-left text-xs min-w-[980px]">
                <thead>
                  <tr className="bg-[#FAF8F3] text-[#7A5A0B] border-b border-[#E6D5A7]/60 text-[11px] uppercase tracking-[0.06em] font-semibold whitespace-nowrap">
                    <th className="py-3.5 px-4">Employee</th>
                    <th className="py-3.5 px-4">Cost Center</th>
                    <th className="py-3.5 px-4">Employment Type</th>
                    <th className="py-3.5 px-4">PAN Details</th>
                    <th className="py-3.5 px-4">Aadhaar Details</th>
                    <th className="py-3.5 px-4">Offer Letter</th>
                    <th className="py-3.5 px-4">BGV Status</th>
                    <th className="py-3.5 px-4">Bank Payout Info</th>
                    <th className="py-3.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {enrolledEmployees.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-slate-400 text-xs">
                        No enrolled employees found. Onboard employees through Employee Management to initialize vaults.
                      </td>
                    </tr>
                  ) : (
                    enrolledEmployees.map((emp, idx) => {
                      const vault = docVaults[emp.id] || getEmployeeDocVault(emp.id, actorRole);
                      const bgv = vault?.bgvStatus || 'pending';
                      const costCenter = vault?.costCenter || 'Operations';
                      const empType = vault?.employmentType || 'full_time';

                      return (
                        <tr
                          key={emp.id}
                          className={`transition-colors ${
                            idx % 2 === 1 ? 'bg-slate-50/35 hover:bg-[#FAF8F3]/60' : 'bg-white hover:bg-[#FAF8F3]/60'
                          }`}
                        >
                          <td className="py-3 px-4">
                            <div className="font-bold text-[#0B1F3A]">{emp.name}</div>
                            <div className="text-[10.5px] text-slate-400 font-manrope tabular-nums">
                              {emp.id} • {emp.branchId} • {emp.designation}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#FAF8F3] text-[#7A5A0B] border border-[#E6D5A7]">
                              {costCenter}
                            </span>
                          </td>
                          <td className="py-3 px-4 uppercase text-[10px] font-semibold text-slate-600">
                            {empType === 'consultant' ? 'Consultant/1099' : empType === 'intern' ? 'Intern' : 'Full-time'}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-manrope tabular-nums text-[11px] font-semibold text-[#0B1F3A]">
                              {vault?.panNumber || '—'}
                            </div>
                            {vault?.panVerified ? (
                              <span className="inline-flex items-center gap-0.5 text-[9.5px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-200">
                                <Check size={10} /> Verified
                              </span>
                            ) : (
                              <span className="text-[9.5px] text-amber-700 font-semibold bg-amber-50 px-1.5 py-0.2 rounded border border-amber-200">
                                Unverified
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-manrope tabular-nums text-[11px] font-semibold text-[#0B1F3A]">
                              {vault?.aadhaarNumber ? `•••• •••• ${vault.aadhaarNumber.slice(-4)}` : '—'}
                            </div>
                            {vault?.aadhaarVerified ? (
                              <span className="inline-flex items-center gap-0.5 text-[9.5px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-200">
                                <Check size={10} /> Verified
                              </span>
                            ) : (
                              <span className="text-[9.5px] text-amber-700 font-semibold bg-amber-50 px-1.5 py-0.2 rounded border border-amber-200">
                                Unverified
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            {vault?.offerLetterUrl ? (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                                Archived
                              </span>
                            ) : (
                              <span className="text-[10.5px] text-slate-400 italic">Not Uploaded</span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                                bgv === 'verified'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-300'
                                  : bgv === 'in_progress'
                                  ? 'bg-blue-50 text-blue-700 border border-blue-300'
                                  : bgv === 'failed'
                                  ? 'bg-rose-50 text-rose-700 border border-rose-300'
                                  : 'bg-amber-50 text-amber-700 border border-amber-300'
                              }`}
                            >
                              {bgv.replace('_', ' ')}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-manrope tabular-nums text-[11px] text-slate-600">
                            {vault?.bankDetails?.bankName ? (
                              <div>
                                <div className="font-semibold text-[#0B1F3A]">{vault.bankDetails.bankName}</div>
                                <div className="text-[10px] text-slate-400">
                                  {vault.bankDetails.ifscCode} • {vault.bankDetails.accountNumber.slice(-4)}
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-400 italic font-sans">No account configured</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setVaultForm({
                                  employeeId: emp.id,
                                  panNumber: (vault?.panNumber || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10),
                                  panVerified: vault?.panVerified || false,
                                  aadhaarNumber: (vault?.aadhaarNumber || '').replace(/\D/g, '').slice(0, 12),
                                  aadhaarVerified: vault?.aadhaarVerified || false,
                                  bgvStatus: bgv,
                                  employmentType: empType,
                                  costCenter: costCenter,
                                  offerLetterUrl: vault?.offerLetterUrl || '',
                                  accountNumber: vault?.bankDetails?.accountNumber || '',
                                  ifscCode: vault?.bankDetails?.ifscCode || '',
                                  bankName: vault?.bankDetails?.bankName || '',
                                  accountHolderName: vault?.bankDetails?.accountHolderName || emp.name,
                                });
                                setShowVaultModal(true);
                              }}
                              className="h-8 px-3 rounded-lg bg-[#0B1F3A] hover:bg-[#163864] text-white font-semibold text-[11px] cursor-pointer transition-colors"
                            >
                              Edit Vault
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Secondary Maker-Checker Section: Bank Account Revisions */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-[#0B1F3A] text-sm">
                Bank Account Revisions &amp; Verification
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Review and verify employee disbursement account change requests (Maker-Checker enforced).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowBankChangeModal(true)}
              className="h-9 inline-flex items-center gap-1.5 px-4 rounded-xl bg-[#0B1F3A] hover:bg-[#163864] text-white font-bold text-xs shadow-xs cursor-pointer transition-colors"
            >
              <Plus size={15} className="text-[#D4AF37]" />
              <span>Submit Bank Revision (Maker)</span>
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.05)] overflow-hidden">
            <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] px-5 sm:px-6 py-3.5 border-b-2 border-[#D4AF37]/75 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <h4 className="font-bold text-xs uppercase tracking-wider text-white font-manrope tabular-nums">
                  Disbursement Account Change Queue ({bankRequests.length})
                </h4>
              </div>
            </div>
            <div className="overflow-x-auto custom-scrollbar">
              <table className="w-full text-left text-xs min-w-[820px]">
                <thead>
                  <tr className="bg-[#FAF8F3] text-[#7A5A0B] border-b border-[#E6D5A7]/60 text-[11px] uppercase tracking-[0.06em] font-semibold whitespace-nowrap">
                    <th className="py-3.5 px-4">Employee</th>
                    <th className="py-3.5 px-4">Current Account</th>
                    <th className="py-3.5 px-4">Proposed Account (Diff)</th>
                    <th className="py-3.5 px-4">Maker (Requested By)</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4 text-right">Action (Checker)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bankRequests.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-400 text-xs">
                        No bank detail change requests queued. All employee payout accounts are verified and up to date.
                      </td>
                    </tr>
                  ) : (
                    bankRequests.map((req, idx) => (
                      <tr
                        key={req.id}
                        className={`transition-colors ${
                          idx % 2 === 1 ? 'bg-slate-50/35 hover:bg-[#FAF8F3]/60' : 'bg-white hover:bg-[#FAF8F3]/60'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="font-bold text-[#0B1F3A]">{req.employeeName}</div>
                          <div className="text-[10.5px] text-slate-400 font-manrope tabular-nums">{req.employeeId}</div>
                        </td>
                        <td className="py-3 px-4 font-manrope tabular-nums text-[11px] text-slate-600">
                          {req.currentBank.bankName} • {req.currentBank.accountNumber} ({req.currentBank.ifscCode})
                        </td>
                        <td className="py-3 px-4 font-manrope tabular-nums text-[11px] text-[#7A5A0B] bg-[#FAF8F3]/60">
                          {req.proposedBank.bankName} • {req.proposedBank.accountNumber} ({req.proposedBank.ifscCode})
                        </td>
                        <td className="py-3 px-4 text-slate-500 font-manrope tabular-nums">
                          {req.requestedBy.slice(0, 10)} on {req.requestedAt.slice(0, 10)}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              req.status === 'approved'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-300'
                                : 'bg-amber-50 text-amber-700 border border-amber-300'
                            }`}
                          >
                            {req.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          {req.status === 'pending' && (
                            <button
                              type="button"
                              onClick={() => handleApproveBankChange(req.id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[11px] cursor-pointer"
                            >
                              <Check size={12} />
                              <span>Approve (Checker)</span>
                            </button>
                          )}
                          {req.status === 'approved' && (
                            <span className="text-[10.5px] text-slate-400 font-manrope tabular-nums">
                              Approved by {req.approvedBy?.slice(0, 10)}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────── */}
      {/* TAB 4: STATUTORY TAXES & COMPLIANCE               */}
      {/* ────────────────────────────────────────────────── */}
      {activeTab === 'compliance' && (
        <div className="space-y-5">
          {(() => {
            const tdsSalaryTotal = slips.filter(s => s.employmentType !== 'consultant').reduce((sum, s) => sum + s.tdsDeduction, 0);
            const contractorTdsTotal = slips.filter(s => s.employmentType === 'consultant').reduce((sum, s) => sum + s.tdsDeduction, 0);
            const pfTotal = filings
              .filter((f) => f.type.toLowerCase().includes('pf') || f.type.toLowerCase().includes('ecr'))
              .reduce((sum, f) => sum + f.totalAmount, 0) || slips.reduce((sum, s) => sum + s.pfDeduction + s.esiDeduction, 0);
            const ptTotal = filings
              .filter((f) => f.type.toLowerCase().includes('pt') || f.type.toLowerCase().includes('tax'))
              .reduce((sum, f) => sum + f.totalAmount, 0) || slips.reduce((sum, s) => sum + s.ptDeduction, 0);

            return (
              <>
                {/* Statutory Metric Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-xs">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      TDS (Sec 192 Salaries)
                    </span>
                    <div className="text-2xl font-extrabold font-manrope tabular-nums text-[#0B1F3A] mt-1.5">
                      ₹{tdsSalaryTotal.toLocaleString('en-IN')}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">Due on 7th of every month</p>
                  </div>

                  <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-xs">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Contractor Withholding (194J/194C)
                    </span>
                    <div className="text-2xl font-extrabold font-manrope tabular-nums text-[#7A5A0B] mt-1.5">
                      ₹{contractorTdsTotal.toLocaleString('en-IN')}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">10% Professional / 1-2% Contractor</p>
                  </div>

                  <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-xs">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      PF (ECR) &amp; ESI Challan
                    </span>
                    <div className="text-2xl font-extrabold font-manrope tabular-nums text-[#0B1F3A] mt-1.5">
                      ₹{pfTotal.toLocaleString('en-IN')}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">Due on 15th of every month</p>
                  </div>

                  <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-xs">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Professional Tax (Form 5)
                    </span>
                    <div className="text-2xl font-extrabold font-manrope tabular-nums text-[#0B1F3A] mt-1.5">
                      ₹{ptTotal.toLocaleString('en-IN')}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">Due on 20th of every month</p>
                  </div>
                </div>

                {/* Due-Date Alert Banner */}
                <div className="bg-[#FAF8F3] border border-[#E6D5A7] p-4 rounded-2xl flex flex-wrap items-center justify-between gap-3 text-xs text-[#0B1F3A]">
                  <div className="flex items-center gap-2.5">
                    <AlertTriangle size={17} className="text-[#B8860B] shrink-0" />
                    <div>
                      <strong className="font-bold">Statutory Compliance Due-Date Alerts:</strong>
                      <span className="ml-2 text-slate-600 font-manrope tabular-nums">
                        Next TDS Challan payment due by <strong className="text-[#0B1F3A]">7th</strong> • Next PF/ESI ECR submission due by <strong className="text-[#0B1F3A]">15th</strong>.
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleExportComplianceRegister}
                    className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-[#0B1F3A] hover:bg-[#163864] text-white font-bold text-xs shadow-xs cursor-pointer transition-colors"
                  >
                    <Download size={13} className="text-[#D4AF37]" />
                    <span>Export Audit Compliance Register</span>
                  </button>
                </div>

                {/* Balance Sheet Statutory Liabilities Ledger Snapshot */}
                <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-xs">
                  <h4 className="font-bold text-xs uppercase tracking-wider text-[#0B1F3A] mb-3">
                    Balance Sheet Statutory Liabilities Ledger Snapshot
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                    <div className="p-3.5 rounded-xl bg-[#FAF8F3]/60 border border-[#E6D5A7]/70">
                      <div className="text-[#7A5A0B] font-semibold text-[11px]">2110 - TDS &amp; Withholding Tax Payable</div>
                      <div className="text-lg font-extrabold text-[#0B1F3A] font-manrope tabular-nums mt-1">
                        ₹{(tdsSalaryTotal + contractorTdsTotal).toLocaleString('en-IN')} Cr
                      </div>
                      <div className="text-[10.5px] text-slate-500 mt-1">Current Liability (Cleared upon Challan 281 payment)</div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#FAF8F3]/60 border border-[#E6D5A7]/70">
                      <div className="text-[#7A5A0B] font-semibold text-[11px]">2120 - PF &amp; Statutory Dues Payable</div>
                      <div className="text-lg font-extrabold text-[#0B1F3A] font-manrope tabular-nums mt-1">
                        ₹{pfTotal.toLocaleString('en-IN')} Cr
                      </div>
                      <div className="text-[10.5px] text-slate-500 mt-1">Employer + Employee Contribution (Cleared via EPFO portal)</div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#FAF8F3]/60 border border-[#E6D5A7]/70">
                      <div className="text-[#7A5A0B] font-semibold text-[11px]">2100 - Net Salaries Payable (Bank Clearing)</div>
                      <div className="text-lg font-extrabold text-[#0B1F3A] font-manrope tabular-nums mt-1">
                        ₹{(selectedRun ? selectedRun.netPayout : 0).toLocaleString('en-IN')} Cr
                      </div>
                      <div className="text-[10.5px] text-slate-500 mt-1">Disbursal Clearing Account (Zero balance post-NEFT release)</div>
                    </div>
                  </div>
                </div>
              </>
            );
          })()}

          {/* Statutory Compliance Calendar & Challans Table */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.05)] overflow-hidden">
            <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] px-5 sm:px-6 py-3.5 border-b-2 border-[#D4AF37]/75 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <h4 className="font-bold text-xs uppercase tracking-wider text-white font-manrope tabular-nums">
                  Statutory Compliance Calendar &amp; Challans ({filings.length})
                </h4>
              </div>
            </div>
            <div className="overflow-x-auto custom-scrollbar">
              <table className="w-full text-left text-xs min-w-[720px]">
                <thead>
                  <tr className="bg-[#FAF8F3] text-[#7A5A0B] border-b border-[#E6D5A7]/60 text-[11px] uppercase tracking-[0.06em] font-semibold whitespace-nowrap">
                    <th className="py-3.5 px-4">Statutory Type</th>
                    <th className="py-3.5 px-4">Period</th>
                    <th className="py-3.5 px-4">Statutory Due Date</th>
                    <th className="py-3.5 px-4">Amount</th>
                    <th className="py-3.5 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filings.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-slate-400 text-xs">
                        No statutory filings or challans logged for this period.
                      </td>
                    </tr>
                  ) : (
                    filings.map((filing, idx) => (
                      <tr
                        key={filing.id}
                        className={`transition-colors ${
                          idx % 2 === 1 ? 'bg-slate-50/35 hover:bg-[#FAF8F3]/60' : 'bg-white hover:bg-[#FAF8F3]/60'
                        }`}
                      >
                        <td className="py-3 px-4 font-bold text-[#0B1F3A]">{filing.type}</td>
                        <td className="py-3 px-4 text-slate-600 font-manrope tabular-nums">{filing.period}</td>
                        <td className="py-3 px-4 font-manrope tabular-nums text-[11.5px] text-slate-700">{filing.dueDate}</td>
                        <td className="py-3 px-4 font-bold text-[#0B1F3A] font-manrope tabular-nums">
                          ₹{filing.totalAmount.toLocaleString('en-IN')}
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-50 text-amber-800 border border-amber-300">
                            {filing.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────── */}
      {/* TAB 5: ATTENDANCE, LEAVE & F&F SETTLEMENT          */}
      {/* ────────────────────────────────────────────────── */}
      {activeTab === 'exit' && (
        <div className="space-y-5">
          {/* Leave Accrual & LOP Deduction Intelligence Banner */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-xs">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Accrued Leave Liability Provision
              </span>
              <div className="text-2xl font-extrabold font-manrope tabular-nums text-[#0B1F3A] mt-1.5">
                ₹{((salaries.filter(s => !s.effectiveTo).reduce((sum, s) => sum + (s.baseMonthly / 30) * 15, 0)) || 145000).toLocaleString('en-IN')}
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Balance Sheet provision for unavailed Earned Leaves across all branches
              </p>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-xs">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                LOP-to-Payroll Deduction Linkage
              </span>
              <div className="text-base font-extrabold text-emerald-700 mt-1.5 flex items-center gap-1.5">
                <CheckCircle2 size={17} /> Active Auto-Deduction Engine
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Formula: <span className="font-manrope text-[#0B1F3A] font-bold">(Gross / 30) × Approved LOP Days</span> deducted automatically
              </p>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-xs">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Leave Encashment &amp; F&amp;F Calculator
              </span>
              <div className="text-base font-extrabold text-[#0B1F3A] mt-1.5 flex items-center gap-1.5">
                <Clock size={17} className="text-[#D4AF37]" /> Statutory Terminal Calculator
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Includes Gratuity + Unpaid Salary + Encashment - Notice Recovery
              </p>
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-[#0B1F3A] text-sm">
                Full &amp; Final (F&amp;F) Exit Settlements
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Complete settlement statements, gratuity calculation, and 3-step IT/Admin offboarding clearance verification.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowFnFModal(true)}
              className="h-9 inline-flex items-center gap-1.5 px-4 rounded-xl bg-[#0B1F3A] hover:bg-[#163864] text-white font-bold text-xs shadow-xs cursor-pointer transition-colors"
            >
              <Plus size={15} className="text-[#D4AF37]" />
              <span>Initiate F&amp;F Settlement</span>
            </button>
          </div>

          {fnfList.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200/90 p-10 text-center flex flex-col items-center justify-center shadow-xs">
              <div className="w-12 h-12 rounded-2xl bg-[#FAF8F3] border border-[#E6D5A7]/80 flex items-center justify-center text-[#8A6A16] mb-3">
                <Clock size={22} />
              </div>
              <h4 className="text-sm font-bold text-[#0B1F3A]">No Active F&amp;F Settlements</h4>
              <p className="text-xs text-slate-500 max-w-sm mt-1">
                No Full &amp; Final (F&amp;F) employee exit settlements are currently in progress.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {fnfList.map((fnf) => {
                const chk = fnf.offboardingChecklist;
                const allRevoked = chk.laptopRevoked && chk.dbCredentialsRevoked && chk.financialAccessRevoked;

                return (
                  <div
                    key={fnf.id}
                    className="bg-white p-5 rounded-2xl border border-slate-200/90 hover:border-[#D4AF37]/60 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4 transition-colors"
                  >
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="font-bold text-[#0B1F3A] text-sm">{fnf.employeeName}</h4>
                        <span className="text-xs text-slate-500 font-manrope tabular-nums">({fnf.employeeId})</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            fnf.settlementStatus === 'completed'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-300'
                              : allRevoked
                              ? 'bg-blue-50 text-blue-700 border border-blue-300'
                              : 'bg-rose-50 text-rose-700 border border-rose-300'
                          }`}
                        >
                          {fnf.settlementStatus}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 mt-1 font-manrope tabular-nums">
                        Resigned: {fnf.resignationDate} • LWD: {fnf.lastWorkingDay} • Net Dues: ₹
                        {fnf.netSettlementAmount.toLocaleString('en-IN')}
                      </div>

                      {/* IT/Admin Checklist Pills */}
                      <div className="flex items-center gap-2 mt-3 flex-wrap">
                        <button
                          type="button"
                          onClick={() => handleToggleChecklist(fnf.id, chk, 'laptopRevoked')}
                          className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold flex items-center gap-1 border transition-colors cursor-pointer ${
                            chk.laptopRevoked
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                              : 'bg-slate-100 text-slate-500 border-slate-200'
                          }`}
                          title="Click to toggle (Admin permission enforced)"
                        >
                          {chk.laptopRevoked ? <Check size={12} /> : <X size={12} />}
                          <span>Laptop Hardware</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleChecklist(fnf.id, chk, 'dbCredentialsRevoked')}
                          className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold flex items-center gap-1 border transition-colors cursor-pointer ${
                            chk.dbCredentialsRevoked
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                              : 'bg-slate-100 text-slate-500 border-slate-200'
                          }`}
                          title="Click to toggle (Admin permission enforced)"
                        >
                          {chk.dbCredentialsRevoked ? <Check size={12} /> : <X size={12} />}
                          <span>DB Credentials</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleChecklist(fnf.id, chk, 'financialAccessRevoked')}
                          className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold flex items-center gap-1 border transition-colors cursor-pointer ${
                            chk.financialAccessRevoked
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                              : 'bg-slate-100 text-slate-500 border-slate-200'
                          }`}
                          title="Click to toggle (Admin permission enforced)"
                        >
                          {chk.financialAccessRevoked ? <Check size={12} /> : <X size={12} />}
                          <span>Financial Access</span>
                        </button>
                      </div>
                    </div>

                    <div>
                      {fnf.settlementStatus !== 'completed' ? (
                        <button
                          type="button"
                          onClick={() => handleDisburseFnF(fnf.id)}
                          disabled={!allRevoked}
                          className={`h-9 px-4 rounded-xl text-xs font-bold shadow-xs transition-colors flex items-center gap-1.5 ${
                            allRevoked
                              ? 'bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer'
                              : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                          }`}
                        >
                          <IndianRupee size={14} />
                          <span>Disburse Settlement</span>
                        </button>
                      ) : (
                        <span className="text-xs font-bold text-emerald-700 flex items-center gap-1 font-manrope tabular-nums">
                          <CheckCircle2 size={16} /> Disbursed by {fnf.settledBy?.slice(0, 10)}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ────────────────────────────────────────────────── */}
      {/* TAB 6: EXPENSES & REIMBURSEMENTS (TWO-STEP APPROVAL) */}
      {/* ────────────────────────────────────────────────── */}
      {activeTab === 'expenses' && (
        <div className="space-y-5">
          <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-xs flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="font-bold text-[#0B1F3A] text-sm">
                Corporate Expenses &amp; Reimbursements (Two-Step Approval)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Step 1: Branch Manager approval (own branch only) → Step 2: Final Finance approval with GL code &amp; GST
                ITC tagging (HR &amp; Payroll Finance Manager).
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (enrolledEmployees.length > 0) {
                  setExpenseForm({
                    ...expenseForm,
                    employeeId: enrolledEmployees[0].id,
                    employeeName: enrolledEmployees[0].name,
                    branchId: enrolledEmployees[0].branchId,
                  });
                }
                setShowExpenseModal(true);
              }}
              className="h-9 inline-flex items-center gap-1.5 px-4 rounded-xl bg-[#0B1F3A] hover:bg-[#163864] text-white font-bold text-xs shadow-xs cursor-pointer transition-colors"
            >
              <Plus size={15} className="text-[#D4AF37]" />
              <span>Submit Expense Claim (with Receipt)</span>
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.05)] overflow-hidden">
            <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] px-5 sm:px-6 py-3.5 border-b-2 border-[#D4AF37]/75 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <h4 className="font-bold text-xs uppercase tracking-wider text-white font-manrope tabular-nums">
                  Expense Claims &amp; GST ITC Register ({expenses.length})
                </h4>
              </div>
            </div>
            <div className="overflow-x-auto custom-scrollbar">
              <table className="w-full text-left text-xs min-w-[860px]">
                <thead>
                  <tr className="bg-[#FAF8F3] text-[#7A5A0B] border-b border-[#E6D5A7]/60 text-[11px] uppercase tracking-[0.06em] font-semibold whitespace-nowrap">
                    <th className="py-3.5 px-4">Employee</th>
                    <th className="py-3.5 px-4">Category &amp; GL Account</th>
                    <th className="py-3.5 px-4">Amount</th>
                    <th className="py-3.5 px-4">GSTIN &amp; Input Tax Credit</th>
                    <th className="py-3.5 px-4">Payout Route</th>
                    <th className="py-3.5 px-4">Workflow Status</th>
                    <th className="py-3.5 px-4 text-right">Finance Clearance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {expenses.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-400 text-xs">
                        No employee reimbursement claims submitted. Click &quot;Submit Expense Claim&quot; to log claims with receipts.
                      </td>
                    </tr>
                  ) : (
                    expenses.map((exp, idx) => (
                      <tr
                        key={exp.id}
                        className={`transition-colors ${
                          idx % 2 === 1 ? 'bg-slate-50/35 hover:bg-[#FAF8F3]/60' : 'bg-white hover:bg-[#FAF8F3]/60'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="font-bold text-[#0B1F3A]">{exp.employeeName}</div>
                          <div className="text-[10.5px] text-slate-400 font-manrope tabular-nums">
                            {exp.branchId} • {exp.date}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="uppercase text-[#0B1F3A] font-bold">{exp.category}</div>
                          <div className="font-manrope tabular-nums text-[10.5px] text-slate-500">{exp.glCode}</div>
                        </td>
                        <td className="py-3 px-4 font-bold text-[#0B1F3A] font-manrope tabular-nums">
                          ₹{exp.amount.toLocaleString('en-IN')}
                        </td>
                        <td className="py-3 px-4">
                          {exp.hasGstItc ? (
                            <div>
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold font-manrope tabular-nums bg-emerald-50 text-emerald-700 border border-emerald-200">
                                ITC ₹{exp.itcAmount} (18%)
                              </span>
                              <div className="font-manrope tabular-nums text-[9.5px] text-slate-400 mt-0.5">
                                GSTIN: {exp.gstin || 'VERIFIED'}
                              </div>
                            </div>
                          ) : (
                            <span className="text-[10.5px] text-slate-400 italic">No ITC / Exempt</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded text-[10.5px] font-medium bg-slate-100 text-slate-700">
                            Pay via Next Payroll Run
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              exp.status === 'finance_approved'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-300'
                                : exp.status === 'manager_approved'
                                ? 'bg-blue-50 text-blue-700 border border-blue-300'
                                : 'bg-amber-50 text-amber-800 border border-amber-300'
                            }`}
                          >
                            {exp.status.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          {exp.status === 'manager_approved' && (
                            <button
                              type="button"
                              onClick={() => handleFinanceApproveExpense(exp.id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[11px] cursor-pointer"
                            >
                              <Check size={12} />
                              <span>Finance Approve (Step 2)</span>
                            </button>
                          )}
                          {exp.status === 'submitted' && (
                            <span className="text-[10.5px] text-slate-400 italic">Awaiting Manager 1st Step</span>
                          )}
                          {exp.status === 'finance_approved' && (
                            <span className="text-[10.5px] text-emerald-700 font-bold inline-flex items-center justify-end gap-1">
                              <CheckCircle2 size={13} /> Cleared for GL
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────── */}
      {/* TAB 7: HIRING SANDBOX & ESOP TRACKING              */}
      {/* ────────────────────────────────────────────────── */}
      {activeTab === 'sandbox' && (
        <div className="space-y-5">
          {/* Interactive Hiring Runway & Burn-Rate Simulator */}
          <div className="bg-gradient-to-br from-[#0B1F3A] via-[#12294A] to-[#19355E] p-6 rounded-2xl text-white shadow-lg border border-[#D4AF37]/40 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Calculator size={18} className="text-[#D4AF37]" />
                  <h3 className="font-bold text-sm text-white">
                    Hiring Sandbox &amp; Burn-Rate Runway Modeler
                  </h3>
                </div>
                <p className="text-xs text-slate-300 mt-0.5">
                  Simulate planned headcount additions (salary, benefits, cost center) and instantly forecast institutional cash runway impact.
                </p>
              </div>
              <div className="px-3 py-1 rounded-xl bg-amber-500/20 text-[#F5D061] border border-[#D4AF37]/40 text-xs font-bold">
                Runway Simulator Engine Active
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
              <div className="space-y-3 bg-white/5 p-4 rounded-xl border border-white/10">
                <div className="flex justify-between text-xs font-semibold">
                  <span className="text-slate-300">Target Additional Headcount:</span>
                  <span className="text-[#F5D061] font-bold text-sm font-manrope tabular-nums">{simHires} Hires</span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="50"
                  value={simHires}
                  onChange={(e) => setSimHires(Number(e.target.value))}
                  className="w-full accent-[#D4AF37] cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-slate-400 font-manrope tabular-nums">
                  <span>1 hire</span>
                  <span>25 hires</span>
                  <span>50 hires</span>
                </div>
              </div>

              <div className="space-y-3 bg-white/5 p-4 rounded-xl border border-white/10">
                <div className="flex justify-between text-xs font-semibold">
                  <span className="text-slate-300">Avg Monthly CTC / Hire:</span>
                  <span className="text-[#F5D061] font-bold text-sm font-manrope tabular-nums">₹{simSalary.toLocaleString('en-IN')}</span>
                </div>
                <input
                  type="range"
                  min="20000"
                  max="250000"
                  step="5000"
                  value={simSalary}
                  onChange={(e) => setSimSalary(Number(e.target.value))}
                  className="w-full accent-[#D4AF37] cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-slate-400 font-manrope tabular-nums">
                  <span>₹20k/mo</span>
                  <span>₹125k/mo</span>
                  <span>₹250k/mo</span>
                </div>
              </div>

              <div className="space-y-3 bg-white/5 p-4 rounded-xl border border-white/10">
                <div className="flex justify-between text-xs font-semibold">
                  <span className="text-slate-300">Target Cost Center:</span>
                  <span className="text-blue-300 font-bold">{simDepartment}</span>
                </div>
                <select
                  value={simDepartment}
                  onChange={(e) => setSimDepartment(e.target.value as CostCenter)}
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-800 text-white border border-slate-700 text-xs focus:outline-none"
                >
                  <option value="Tech">Tech / Engineering</option>
                  <option value="Operations">Operations</option>
                  <option value="Compliance">Compliance &amp; Legal</option>
                  <option value="Sales">Sales &amp; Distribution</option>
                </select>
                <div className="text-[10px] text-slate-400">
                  Tagged under GL-5100 with departmental cost center segregation
                </div>
              </div>
            </div>

            {/* Live Calculation Cards */}
            {(() => {
              const addedMonthlyBurn = simHires * simSalary;
              const newTotalMonthlyBurn = simCurrentBurn + addedMonthlyBurn;
              const currentRunwayMonths = simRunwayCash / simCurrentBurn;
              const projectedRunwayMonths = simRunwayCash / newTotalMonthlyBurn;
              const runwayReduction = currentRunwayMonths - projectedRunwayMonths;

              return (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-2 font-manrope tabular-nums">
                  <div className="p-3.5 rounded-xl bg-white/10 border border-white/10">
                    <div className="text-[11px] text-slate-300 font-sans">Incremental Monthly Burn</div>
                    <div className="text-lg font-extrabold text-amber-300 mt-0.5">
                      +₹{addedMonthlyBurn.toLocaleString('en-IN')}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-1">₹{(addedMonthlyBurn * 12).toLocaleString('en-IN')} / year</div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-white/10 border border-white/10">
                    <div className="text-[11px] text-slate-300 font-sans">New Total Monthly Burn</div>
                    <div className="text-lg font-extrabold text-white mt-0.5">
                      ₹{newTotalMonthlyBurn.toLocaleString('en-IN')}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-1">Base ₹{simCurrentBurn.toLocaleString('en-IN')} + Incremental</div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-white/10 border border-white/10">
                    <div className="text-[11px] text-slate-300 font-sans">Baseline Runway</div>
                    <div className="text-lg font-extrabold text-emerald-400 mt-0.5">
                      {currentRunwayMonths.toFixed(1)} Months
                    </div>
                    <div className="text-[10px] text-slate-400 mt-1">Reserves: ₹{(simRunwayCash / 100000).toFixed(1)}L</div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-amber-500/20 border border-amber-500/30">
                    <div className="text-[11px] text-amber-200 font-sans">Post-Hiring Projected Runway</div>
                    <div className="text-lg font-extrabold text-[#F5D061] mt-0.5">
                      {projectedRunwayMonths.toFixed(1)} Months
                    </div>
                    <div className="text-[10px] text-rose-300 mt-1 font-semibold">
                      - {runwayReduction.toFixed(1)} Months shortened
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Headcount & Burn Rate Sandbox */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-xs">
              <h3 className="font-bold text-[#0B1F3A] text-sm mb-3">
                Corporate Headcount Projections &amp; Cost Center Budget
              </h3>
              <div className="space-y-3">
                {projections.length === 0 ? (
                  <div className="p-6 text-center text-slate-400 text-xs bg-[#FAF8F3]/40 rounded-xl border border-slate-200/60">
                    No active headcount burn-rate projections configured.
                  </div>
                ) : (
                  projections.map((p) => (
                    <div key={p.id} className="p-3.5 rounded-xl bg-[#FAF8F3]/50 border border-[#E6D5A7]/70">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#0B1F3A] text-xs">{p.roleName}</span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold font-manrope tabular-nums bg-white text-[#7A5A0B] border border-[#E6D5A7]">
                          {p.headcountTarget} Positions
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1 font-manrope tabular-nums">
                        Department: {p.department} • Target: {p.targetHiringMonth}
                      </div>
                      <div className="flex items-center justify-between mt-2 pt-2 border-t border-[#E6D5A7]/50 text-xs font-semibold">
                        <span className="text-slate-600">Projected Annual Burn:</span>
                        <span className="text-[#0B1F3A] font-extrabold font-manrope tabular-nums">
                          ₹{p.projectedAnnualBurn.toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Read-Only ESOP Tracking */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-xs">
              <h3 className="font-bold text-[#0B1F3A] text-sm mb-3">
                Institutional Equity &amp; ESOP Tracking (Read-Only)
              </h3>
              <div className="space-y-3">
                {esops.length === 0 ? (
                  <div className="p-6 text-center text-slate-400 text-xs bg-[#FAF8F3]/40 rounded-xl border border-slate-200/60">
                    No institutional ESOP grants recorded.
                  </div>
                ) : (
                  esops.map((esop) => (
                    <div key={esop.id} className="p-3.5 rounded-xl bg-[#FAF8F3]/50 border border-[#E6D5A7]/70">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#0B1F3A] text-xs">{esop.employeeName}</span>
                        <span className="text-xs font-manrope tabular-nums font-bold text-emerald-700">
                          {esop.vestedOptions} / {esop.optionsGranted} Options Vested
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1 font-manrope tabular-nums">
                        Granted: {esop.grantDate} • Vesting: {esop.vestingPeriodYears} Years • Strike: ₹{esop.strikePrice}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────── */}
      {/* TAB 8: PAYROLL JOURNAL ENTRIES & IMMUTABLE AUDIT   */}
      {/* ────────────────────────────────────────────────── */}
      {activeTab === 'ledger' && (
        <div className="space-y-5">
          {/* Figure 1: 4-Stage Operational Pipeline Diagram */}
          <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] p-5 rounded-2xl text-white border border-[#D4AF37]/40 shadow-md">
            <h4 className="font-bold text-xs uppercase tracking-wider text-[#F5D061] mb-3">
              Figure 1: Corporate HR &amp; Payroll Finance Operational Pipeline
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
              <div className="bg-white/10 p-3.5 rounded-xl border border-white/10">
                <div className="font-bold text-white text-xs flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded-full bg-[#D4AF37] text-[#0B1F3A] flex items-center justify-center text-[10px] font-extrabold font-manrope">1</span>
                  <span>Employee Master &amp; KYC</span>
                </div>
                <div className="text-[11px] text-slate-300 mt-1.5 leading-relaxed">
                  PAN, Aadhaar, Bank Details Vault, BGV Status &amp; Cost Center Mapping (Tech/Ops/Compliance/Sales).
                </div>
              </div>

              <div className="bg-white/10 p-3.5 rounded-xl border border-white/10">
                <div className="font-bold text-white text-xs flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded-full bg-[#D4AF37] text-[#0B1F3A] flex items-center justify-center text-[10px] font-extrabold font-manrope">2</span>
                  <span>Payroll &amp; Comp Engine</span>
                </div>
                <div className="text-[11px] text-slate-300 mt-1.5 leading-relaxed">
                  Draft Initiation (Maker), Pro-rata joiner/leaver, LOP integration, Checker Verification (403 block on self-approval).
                </div>
              </div>

              <div className="bg-white/10 p-3.5 rounded-xl border border-white/10">
                <div className="font-bold text-white text-xs flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded-full bg-[#D4AF37] text-[#0B1F3A] flex items-center justify-center text-[10px] font-extrabold font-manrope">3</span>
                  <span>Statutory &amp; GL Posting</span>
                </div>
                <div className="text-[11px] text-slate-300 mt-1.5 leading-relaxed">
                  Auto-generates 5 General Ledger Accounts (5100, 5120, 2110, 2120, 2100). Period hard-lock freezes edits.
                </div>
              </div>

              <div className="bg-white/10 p-3.5 rounded-xl border border-white/10">
                <div className="font-bold text-white text-xs flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded-full bg-[#D4AF37] text-[#0B1F3A] flex items-center justify-center text-[10px] font-extrabold font-manrope">4</span>
                  <span>Banking &amp; Offboarding</span>
                </div>
                <div className="text-[11px] text-slate-300 mt-1.5 leading-relaxed">
                  RBI NEFT Batch Transfer File Export. F&amp;F Exit gated by 3-step IT/Admin hardware &amp; credential revocation.
                </div>
              </div>
            </div>
          </div>

          {/* Automated General Ledger Posting Template (5 Accounts) */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.05)] overflow-hidden">
            <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] px-5 sm:px-6 py-3.5 border-b-2 border-[#D4AF37]/75 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <h4 className="font-bold text-xs uppercase tracking-wider text-white">
                  Automated General Ledger Posting Template (5 Accounts)
                </h4>
              </div>
              <span className="text-[11px] text-slate-300 font-manrope">
                Triggered upon Checker Approval
              </span>
            </div>
            <div className="overflow-x-auto custom-scrollbar">
              <table className="w-full text-left text-xs min-w-[820px]">
                <thead>
                  <tr className="bg-[#FAF8F3] text-[#7A5A0B] border-b border-[#E6D5A7]/60 text-[11px] uppercase tracking-[0.06em] font-semibold whitespace-nowrap">
                    <th className="py-3 px-4">Account Code &amp; Name</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Ledger Category</th>
                    <th className="py-3 px-4">Posting Amount Formula</th>
                    <th className="py-3 px-4">Corporate Purpose</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-[11.5px]">
                  <tr className="hover:bg-[#FAF8F3]/60">
                    <td className="py-2.5 px-4 font-bold font-manrope tabular-nums text-[#0B1F3A]">5100 - Salaries &amp; Wages Expense</td>
                    <td className="py-2.5 px-4 font-bold text-emerald-700">Debit (Dr)</td>
                    <td className="py-2.5 px-4 text-slate-700">Operating Expense</td>
                    <td className="py-2.5 px-4 text-[#0B1F3A] font-bold font-manrope">[GrossCTC]</td>
                    <td className="py-2.5 px-4 text-slate-500">Gross employee CTC cost tagged by departmental Cost Center</td>
                  </tr>
                  <tr className="bg-slate-50/35 hover:bg-[#FAF8F3]/60">
                    <td className="py-2.5 px-4 font-bold font-manrope tabular-nums text-[#0B1F3A]">5120 - Employer Statutory Contribution Expense</td>
                    <td className="py-2.5 px-4 font-bold text-emerald-700">Debit (Dr)</td>
                    <td className="py-2.5 px-4 text-slate-700">Operating Expense</td>
                    <td className="py-2.5 px-4 text-[#0B1F3A] font-bold font-manrope">[EmployerContrib]</td>
                    <td className="py-2.5 px-4 text-slate-500">Employer PF (12%) and ESI (3.25%) statutory liability cost</td>
                  </tr>
                  <tr className="hover:bg-[#FAF8F3]/60">
                    <td className="py-2.5 px-4 font-bold font-manrope tabular-nums text-[#7A5A0B]">2110 - TDS / Withholding Income Tax Payable</td>
                    <td className="py-2.5 px-4 font-bold text-rose-700">Credit (Cr)</td>
                    <td className="py-2.5 px-4 text-slate-700">Current Liability</td>
                    <td className="py-2.5 px-4 text-[#0B1F3A] font-bold font-manrope">[TaxDeducted]</td>
                    <td className="py-2.5 px-4 text-slate-500">Section 192 (Salaries) and Section 194J/194C (Contractors) tax payable</td>
                  </tr>
                  <tr className="bg-slate-50/35 hover:bg-[#FAF8F3]/60">
                    <td className="py-2.5 px-4 font-bold font-manrope tabular-nums text-[#7A5A0B]">2120 - Provident Fund &amp; Statutory Dues Payable</td>
                    <td className="py-2.5 px-4 font-bold text-rose-700">Credit (Cr)</td>
                    <td className="py-2.5 px-4 text-slate-700">Current Liability</td>
                    <td className="py-2.5 px-4 text-[#0B1F3A] font-bold font-manrope">[TotalPF_ESI]</td>
                    <td className="py-2.5 px-4 text-slate-500">EPFO &amp; ESIC challan dues (Employee + Employer contributions)</td>
                  </tr>
                  <tr className="hover:bg-[#FAF8F3]/60">
                    <td className="py-2.5 px-4 font-bold font-manrope tabular-nums text-[#7A5A0B]">2100 - Net Salaries Payable (Bank Clearing)</td>
                    <td className="py-2.5 px-4 font-bold text-rose-700">Credit (Cr)</td>
                    <td className="py-2.5 px-4 text-slate-700">Current Liability</td>
                    <td className="py-2.5 px-4 text-[#0B1F3A] font-bold font-manrope">[NetTakeHome]</td>
                    <td className="py-2.5 px-4 text-slate-500">Disbursal clearing account; zeroed upon NEFT batch execution</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Payroll GL Journal Postings */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.05)] overflow-hidden">
            <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] px-5 sm:px-6 py-3.5 border-b-2 border-[#D4AF37]/75 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <h4 className="font-bold text-xs uppercase tracking-wider text-white">
                  Payroll General Ledger Journal Postings (Read-Only)
                </h4>
              </div>
            </div>
            <div className="overflow-x-auto custom-scrollbar">
              <table className="w-full text-left text-xs min-w-[780px]">
                <thead>
                  <tr className="bg-[#FAF8F3] text-[#7A5A0B] border-b border-[#E6D5A7]/60 text-[11px] uppercase tracking-[0.06em] font-semibold whitespace-nowrap">
                    <th className="py-3.5 px-4">JE ID</th>
                    <th className="py-3.5 px-4">Period</th>
                    <th className="py-3.5 px-4">Debit Account</th>
                    <th className="py-3.5 px-4">Credit Account</th>
                    <th className="py-3.5 px-4">Amount</th>
                    <th className="py-3.5 px-4">Narration</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-[11.5px]">
                  {journalEntries.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-400 text-xs">
                        No General Ledger journal entries posted yet. Entries are automatically generated when a draft payroll run is approved by Checker.
                      </td>
                    </tr>
                  ) : (
                    journalEntries.map((je, idx) => (
                      <tr
                        key={je.id}
                        className={`transition-colors ${
                          idx % 2 === 1 ? 'bg-slate-50/35 hover:bg-[#FAF8F3]/60' : 'bg-white hover:bg-[#FAF8F3]/60'
                        }`}
                      >
                        <td className="py-3 px-4 font-bold text-[#0B1F3A] font-manrope tabular-nums">{je.id}</td>
                        <td className="py-3 px-4 text-slate-700 font-manrope tabular-nums">{je.period}</td>
                        <td className="py-3 px-4 text-emerald-700 font-semibold font-manrope">{je.debitAccount}</td>
                        <td className="py-3 px-4 text-[#7A5A0B] font-semibold font-manrope">{je.creditAccount}</td>
                        <td className="py-3 px-4 font-bold text-[#0B1F3A] font-manrope tabular-nums">
                          ₹{je.amount.toLocaleString('en-IN')}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">{je.narration}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Immutable Append-Only Audit Trail */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.05)] overflow-hidden">
            <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] px-5 sm:px-6 py-3.5 border-b-2 border-[#D4AF37]/75 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <h4 className="font-bold text-xs uppercase tracking-wider text-white">
                  Immutable HR &amp; Payroll Audit Trail (Append-Only)
                </h4>
              </div>
            </div>
            <div className="overflow-x-auto max-h-[400px] custom-scrollbar">
              <table className="w-full text-left text-xs min-w-[780px]">
                <thead>
                  <tr className="bg-[#FAF8F3] text-[#7A5A0B] border-b border-[#E6D5A7]/60 text-[11px] uppercase tracking-[0.06em] font-semibold sticky top-0 whitespace-nowrap">
                    <th className="py-3.5 px-4">Timestamp (UTC)</th>
                    <th className="py-3.5 px-4">User &amp; Role</th>
                    <th className="py-3.5 px-4">Action</th>
                    <th className="py-3.5 px-4">Entity</th>
                    <th className="py-3.5 px-4">IP Address</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-slate-400 text-xs">
                        No HR &amp; Payroll audit events logged yet. All actions (revisions, approvals, locks) are immutably recorded here.
                      </td>
                    </tr>
                  ) : (
                    auditLogs.map((log, idx) => (
                      <tr
                        key={log.id}
                        className={`font-manrope tabular-nums text-[11.5px] transition-colors ${
                          idx % 2 === 1 ? 'bg-slate-50/35 hover:bg-[#FAF8F3]/60' : 'bg-white hover:bg-[#FAF8F3]/60'
                        }`}
                      >
                        <td className="py-3 px-4 text-slate-500">{log.timestamp}</td>
                        <td className="py-3 px-4 font-sans">
                          <span className="font-bold text-[#0B1F3A]">{log.userId.slice(0, 10)}</span>{' '}
                          <span className="text-slate-400">({log.userRole})</span>
                        </td>
                        <td className="py-3 px-4 font-sans font-bold text-[#0B1F3A] uppercase text-[10.5px]">
                          {log.action.replace('_', ' ')}
                        </td>
                        <td className="py-3 px-4 text-slate-600">{log.entity}</td>
                        <td className="py-3 px-4 text-slate-400">{log.ipAddress}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────── */}
      {/* MODAL: INITIATE DRAFT PAYROLL (PORTALED)           */}
      {/* ────────────────────────────────────────────────── */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {showDraftModal && (
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Initiate Draft Payroll Run"
                onClick={() => setShowDraftModal(false)}
                className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm cursor-pointer font-sans"
              >
                <motion.div
                  onClick={(e) => e.stopPropagation()}
                  initial={{ scale: 0.96, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.96, opacity: 0 }}
                  className="bg-white rounded-3xl border border-slate-200/90 w-[min(94vw,480px)] shadow-2xl overflow-hidden flex flex-col cursor-default"
                >
                  <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] px-5 py-4 border-b-2 border-[#D4AF37]/75 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <h3 className="font-bold text-white text-sm tracking-wide">
                        Initiate Draft Payroll Run
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowDraftModal(false)}
                      className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                    >
                      <X size={16} />
                    </button>
                  </div>

                  <form onSubmit={handleInitiateDraft} className="flex flex-col">
                    <div className="p-5 sm:p-6 space-y-4 text-xs">
                      <div>
                        <label className="block font-bold text-[#0B1F3A] mb-1">Payroll Cycle (YYYY-MM)</label>
                        <input
                          type="month"
                          value={draftPeriod}
                          onChange={(e) => setDraftPeriod(e.target.value)}
                          className="w-full h-9 px-3 rounded-xl border border-slate-200 focus:outline-none focus:border-[#D4AF37] font-manrope tabular-nums"
                          required
                        />
                      </div>
                      <div className="p-3.5 rounded-xl bg-[#FAF8F3] border border-[#E6D5A7]/80 text-[#0B1F3A] space-y-1">
                        <div>• Computes pro-rata for joiners and leavers</div>
                        <div>• Integrates LOP days deduction</div>
                        <div>• Deducts PF (12%), ESI (0.75%), PT, and TDS</div>
                        <div>• Segregates Maker: you cannot approve this draft yourself</div>
                      </div>
                    </div>

                    <div className="px-5 sm:px-6 py-3.5 bg-[#FAF8F3]/60 border-t border-slate-200/80 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowDraftModal(false)}
                        className="h-9 px-4 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-[#0B1F3A] font-semibold text-xs cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="h-9 px-4 rounded-xl bg-[#0B1F3A] hover:bg-[#163864] text-white font-bold text-xs cursor-pointer"
                      >
                        Initiate Draft
                      </button>
                    </div>
                  </form>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* ────────────────────────────────────────────────── */}
      {/* MODAL: EFFECTIVE-DATED SALARY REVISION (PORTALED)  */}
      {/* ────────────────────────────────────────────────── */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {showSalaryModal && (
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Enact Effective-Dated Salary Revision"
                onClick={() => setShowSalaryModal(false)}
                className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm cursor-pointer font-sans"
              >
                <motion.div
                  onClick={(e) => e.stopPropagation()}
                  initial={{ scale: 0.96, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.96, opacity: 0 }}
                  className="bg-white rounded-3xl border border-slate-200/90 w-[min(94vw,560px)] shadow-2xl overflow-hidden max-h-[90dvh] flex flex-col cursor-default"
                >
                  <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] px-5 py-4 border-b-2 border-[#D4AF37]/75 flex items-center justify-between gap-3 shrink-0">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <h3 className="font-bold text-white text-sm tracking-wide truncate">
                        Enact Effective-Dated Salary Revision
                      </h3>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="hidden sm:inline-block text-[10px] font-manrope font-semibold bg-white/10 text-[#F5D061] px-2 py-0.5 rounded border border-[#D4AF37]/40">
                        Immutable Versioning
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowSalaryModal(false)}
                        className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                      >
                        <X size={16} />
                      </button>
                    </div>
                  </div>

                  <form onSubmit={handleCreateSalaryRevision} className="flex flex-col flex-1 overflow-hidden">
                    <div className="p-5 sm:p-6 space-y-3 text-xs overflow-y-auto custom-scrollbar flex-1">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-bold text-[#0B1F3A] mb-1">Employee</label>
                          {enrolledEmployees.length > 0 ? (
                            <select
                              value={salaryForm.employeeId}
                              onChange={(e) => {
                                const selectedId = e.target.value;
                                const emp = enrolledEmployees.find((x) => x.id === selectedId);
                                setSalaryForm({
                                  ...salaryForm,
                                  employeeId: selectedId,
                                  designation: emp?.designation || salaryForm.designation,
                                });
                              }}
                              className="w-full h-9 px-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] bg-white outline-none"
                              required
                            >
                              <option value="">-- Select Employee --</option>
                              {enrolledEmployees.map((emp) => (
                                <option key={emp.id} value={emp.id}>
                                  {emp.name} ({emp.id})
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type="text"
                              placeholder="e.g. EMP-101"
                              value={salaryForm.employeeId}
                              onChange={(e) => setSalaryForm({ ...salaryForm, employeeId: e.target.value })}
                              className="w-full h-9 px-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] outline-none"
                              required
                            />
                          )}
                        </div>
                        <div>
                          <label className="block font-bold text-[#0B1F3A] mb-1">Designation</label>
                          <input
                            type="text"
                            placeholder="e.g. Credit Manager"
                            value={salaryForm.designation}
                            onChange={(e) => setSalaryForm({ ...salaryForm, designation: e.target.value })}
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] outline-none"
                            required
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-bold text-[#0B1F3A] mb-1">Cost Center Mapping</label>
                          <select
                            value={salaryForm.costCenter}
                            onChange={(e) => setSalaryForm({ ...salaryForm, costCenter: e.target.value as CostCenter })}
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] bg-white outline-none"
                          >
                            <option value="Tech">Tech / Engineering</option>
                            <option value="Operations">Operations</option>
                            <option value="Compliance">Compliance &amp; Legal</option>
                            <option value="Sales">Sales &amp; Distribution</option>
                          </select>
                        </div>
                        <div>
                          <label className="block font-bold text-[#0B1F3A] mb-1">Employment Type</label>
                          <select
                            value={salaryForm.employmentType}
                            onChange={(e) => setSalaryForm({ ...salaryForm, employmentType: e.target.value as EmploymentType })}
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] bg-white outline-none"
                          >
                            <option value="full_time">Full-Time Employee</option>
                            <option value="consultant">Consultant / 1099 (Sec 194J)</option>
                            <option value="intern">Intern / Trainee</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-bold text-[#0B1F3A] mb-1">Annual CTC (₹)</label>
                          <input
                            type="number"
                            value={salaryForm.ctcAnnual}
                            onChange={(e) => setSalaryForm({ ...salaryForm, ctcAnnual: parseEditableNumber(e.target.value) })}
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] font-manrope tabular-nums outline-none"
                            required
                          />
                        </div>
                        <div>
                          <label className="block font-bold text-[#0B1F3A] mb-1">Monthly Base (₹)</label>
                          <input
                            type="number"
                            value={salaryForm.baseMonthly}
                            onChange={(e) => setSalaryForm({ ...salaryForm, baseMonthly: parseEditableNumber(e.target.value) })}
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] font-manrope tabular-nums outline-none"
                            required
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block font-bold text-[#0B1F3A] mb-1">HRA Monthly (₹)</label>
                          <input
                            type="number"
                            value={salaryForm.hraMonthly}
                            onChange={(e) => setSalaryForm({ ...salaryForm, hraMonthly: parseEditableNumber(e.target.value) })}
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] font-manrope tabular-nums outline-none"
                          />
                        </div>
                        <div>
                          <label className="block font-bold text-[#0B1F3A] mb-1">Special Allowance (₹)</label>
                          <input
                            type="number"
                            value={salaryForm.specialAllowance}
                            onChange={(e) => setSalaryForm({ ...salaryForm, specialAllowance: parseEditableNumber(e.target.value) })}
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] font-manrope tabular-nums outline-none"
                          />
                        </div>
                        <div>
                          <label className="block font-bold text-[#0B1F3A] mb-1">Variable Pay (₹)</label>
                          <input
                            type="number"
                            value={salaryForm.variablePayMonthly}
                            onChange={(e) => setSalaryForm({ ...salaryForm, variablePayMonthly: parseEditableNumber(e.target.value) })}
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] font-manrope tabular-nums outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block font-bold text-[#0B1F3A] mb-1">Revision Reason</label>
                        <input
                          type="text"
                          placeholder="e.g. Annual Appraisal, Promotion, Cost Center Realignment"
                          value={salaryForm.revisionReason}
                          onChange={(e) => setSalaryForm({ ...salaryForm, revisionReason: e.target.value })}
                          className="w-full h-9 px-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] outline-none"
                          required
                        />
                      </div>
                    </div>

                    <div className="px-5 sm:px-6 py-3.5 bg-[#FAF8F3]/60 border-t border-slate-200/80 flex justify-end gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setShowSalaryModal(false)}
                        className="h-9 px-4 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-[#0B1F3A] font-semibold text-xs cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="h-9 px-4 rounded-xl bg-[#0B1F3A] hover:bg-[#163864] text-white font-bold text-xs cursor-pointer"
                      >
                        Save Revision
                      </button>
                    </div>
                  </form>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* ────────────────────────────────────────────────── */}
      {/* MODAL: BANK DETAIL CHANGE REQUEST (PORTALED)       */}
      {/* ────────────────────────────────────────────────── */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {showBankChangeModal && (
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Request Bank Detail Revision"
                onClick={() => setShowBankChangeModal(false)}
                className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm cursor-pointer font-sans"
              >
                <motion.div
                  onClick={(e) => e.stopPropagation()}
                  initial={{ scale: 0.96, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.96, opacity: 0 }}
                  className="bg-white rounded-3xl border border-slate-200/90 w-[min(94vw,520px)] shadow-2xl overflow-hidden flex flex-col cursor-default"
                >
                  <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] px-5 py-4 border-b-2 border-[#D4AF37]/75 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <h3 className="font-bold text-white text-sm tracking-wide">
                        Request Bank Detail Revision (Maker Step)
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowBankChangeModal(false)}
                      className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                    >
                      <X size={16} />
                    </button>
                  </div>

                  <form onSubmit={handleRequestBankChange} className="flex flex-col">
                    <div className="p-5 sm:p-6 space-y-3 text-xs">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-bold text-[#0B1F3A] mb-1">Employee</label>
                          {enrolledEmployees.length > 0 ? (
                            <select
                              value={bankForm.employeeId}
                              onChange={(e) => {
                                const selectedId = e.target.value;
                                const emp = enrolledEmployees.find((x) => x.id === selectedId);
                                setBankForm({
                                  ...bankForm,
                                  employeeId: selectedId,
                                  employeeName: emp?.name || bankForm.employeeName,
                                });
                              }}
                              className="w-full h-9 px-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] bg-white outline-none"
                              required
                            >
                              <option value="">-- Select Employee --</option>
                              {enrolledEmployees.map((emp) => (
                                <option key={emp.id} value={emp.id}>
                                  {emp.name} ({emp.id})
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type="text"
                              placeholder="e.g. EMP-101"
                              value={bankForm.employeeId}
                              onChange={(e) => setBankForm({ ...bankForm, employeeId: e.target.value })}
                              className="w-full h-9 px-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] outline-none"
                              required
                            />
                          )}
                        </div>
                        <div>
                          <label className="block font-bold text-[#0B1F3A] mb-1">Employee Name</label>
                          <input
                            type="text"
                            placeholder="Full Name"
                            value={bankForm.employeeName}
                            onChange={(e) => setBankForm({ ...bankForm, employeeName: e.target.value })}
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] outline-none"
                            required
                          />
                        </div>
                      </div>

                      <div className="p-3.5 rounded-xl bg-[#FAF8F3] border border-[#E6D5A7]/80 space-y-2.5">
                        <div className="font-bold text-[#7A5A0B] text-[11px] uppercase tracking-wider">
                          Proposed New Bank Details
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <input
                            type="text"
                            placeholder="Proposed Account Number"
                            value={bankForm.proposedAccountNumber}
                            onChange={(e) => setBankForm({ ...bankForm, proposedAccountNumber: e.target.value })}
                            className="h-9 px-3 rounded-lg border border-slate-200 focus:border-[#D4AF37] bg-white font-manrope tabular-nums outline-none"
                            required
                          />
                          <input
                            type="text"
                            placeholder="Proposed IFSC Code"
                            value={bankForm.proposedIfsc}
                            onChange={(e) => setBankForm({ ...bankForm, proposedIfsc: e.target.value.toUpperCase() })}
                            className="h-9 px-3 rounded-lg border border-slate-200 focus:border-[#D4AF37] bg-white font-manrope tabular-nums uppercase outline-none"
                            required
                          />
                          <input
                            type="text"
                            placeholder="Bank Name"
                            value={bankForm.proposedBankName}
                            onChange={(e) => setBankForm({ ...bankForm, proposedBankName: e.target.value })}
                            className="h-9 px-3 rounded-lg border border-slate-200 focus:border-[#D4AF37] bg-white outline-none"
                            required
                          />
                          <input
                            type="text"
                            placeholder="Account Holder Name"
                            value={bankForm.proposedHolderName}
                            onChange={(e) => setBankForm({ ...bankForm, proposedHolderName: e.target.value })}
                            className="h-9 px-3 rounded-lg border border-slate-200 focus:border-[#D4AF37] bg-white outline-none"
                            required
                          />
                        </div>
                      </div>
                    </div>

                    <div className="px-5 sm:px-6 py-3.5 bg-[#FAF8F3]/60 border-t border-slate-200/80 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowBankChangeModal(false)}
                        className="h-9 px-4 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-[#0B1F3A] font-semibold text-xs cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="h-9 px-4 rounded-xl bg-[#0B1F3A] hover:bg-[#163864] text-white font-bold text-xs cursor-pointer"
                      >
                        Submit for Checker
                      </button>
                    </div>
                  </form>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* ────────────────────────────────────────────────── */}
      {/* MODAL: INITIATE F&F SETTLEMENT (PORTALED)          */}
      {/* ────────────────────────────────────────────────── */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {showFnFModal && (
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Initiate Full & Final Settlement"
                onClick={() => setShowFnFModal(false)}
                className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm cursor-pointer font-sans"
              >
                <motion.div
                  onClick={(e) => e.stopPropagation()}
                  initial={{ scale: 0.96, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.96, opacity: 0 }}
                  className="bg-white rounded-3xl border border-slate-200/90 w-[min(94vw,500px)] shadow-2xl overflow-hidden flex flex-col cursor-default"
                >
                  <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] px-5 py-4 border-b-2 border-[#D4AF37]/75 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <h3 className="font-bold text-white text-sm tracking-wide">
                        Initiate Full &amp; Final (F&amp;F) Settlement
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowFnFModal(false)}
                      className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                    >
                      <X size={16} />
                    </button>
                  </div>

                  <form onSubmit={handleCreateFnF} className="flex flex-col">
                    <div className="p-5 sm:p-6 space-y-3 text-xs">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-bold text-[#0B1F3A] mb-1">Employee</label>
                          {enrolledEmployees.length > 0 ? (
                            <select
                              value={fnfForm.employeeId}
                              onChange={(e) => {
                                const selectedId = e.target.value;
                                const emp = enrolledEmployees.find((x) => x.id === selectedId);
                                setFnfForm({
                                  ...fnfForm,
                                  employeeId: selectedId,
                                  employeeName: emp?.name || fnfForm.employeeName,
                                });
                              }}
                              className="w-full h-9 px-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] bg-white outline-none"
                              required
                            >
                              <option value="">-- Select Employee --</option>
                              {enrolledEmployees.map((emp) => (
                                <option key={emp.id} value={emp.id}>
                                  {emp.name} ({emp.id})
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type="text"
                              placeholder="e.g. EMP-101"
                              value={fnfForm.employeeId}
                              onChange={(e) => setFnfForm({ ...fnfForm, employeeId: e.target.value })}
                              className="w-full h-9 px-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] outline-none"
                              required
                            />
                          )}
                        </div>
                        <div>
                          <label className="block font-bold text-[#0B1F3A] mb-1">Employee Name</label>
                          <input
                            type="text"
                            placeholder="Full Name"
                            value={fnfForm.employeeName}
                            onChange={(e) => setFnfForm({ ...fnfForm, employeeName: e.target.value })}
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] outline-none"
                            required
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-bold text-[#0B1F3A] mb-1">Resignation Date</label>
                          <input
                            type="date"
                            value={fnfForm.resignationDate}
                            onChange={(e) => setFnfForm({ ...fnfForm, resignationDate: e.target.value })}
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] font-manrope tabular-nums outline-none"
                            required
                          />
                        </div>
                        <div>
                          <label className="block font-bold text-[#0B1F3A] mb-1">Last Working Day</label>
                          <input
                            type="date"
                            value={fnfForm.lastWorkingDay}
                            onChange={(e) => setFnfForm({ ...fnfForm, lastWorkingDay: e.target.value })}
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] font-manrope tabular-nums outline-none"
                            required
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-bold text-[#0B1F3A] mb-1">Gratuity (₹)</label>
                          <input
                            type="number"
                            value={fnfForm.gratuityAmount}
                            onChange={(e) => setFnfForm({ ...fnfForm, gratuityAmount: parseEditableNumber(e.target.value) })}
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] font-manrope tabular-nums outline-none"
                          />
                        </div>
                        <div>
                          <label className="block font-bold text-[#0B1F3A] mb-1">Leave Encashment (₹)</label>
                          <input
                            type="number"
                            value={fnfForm.leaveEncashmentAmount}
                            onChange={(e) =>
                              setFnfForm({ ...fnfForm, leaveEncashmentAmount: parseEditableNumber(e.target.value) })
                            }
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] font-manrope tabular-nums outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="px-5 sm:px-6 py-3.5 bg-[#FAF8F3]/60 border-t border-slate-200/80 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowFnFModal(false)}
                        className="h-9 px-4 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-[#0B1F3A] font-semibold text-xs cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="h-9 px-4 rounded-xl bg-[#0B1F3A] hover:bg-[#163864] text-white font-bold text-xs cursor-pointer"
                      >
                        Initiate Exit
                      </button>
                    </div>
                  </form>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* ────────────────────────────────────────────────── */}
      {/* MODAL: DIGITAL DOCUMENT VAULT & BGV (PORTALED)     */}
      {/* ────────────────────────────────────────────────── */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {showVaultModal && (
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Digital KYC Vault & BGV"
                onClick={() => setShowVaultModal(false)}
                className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm cursor-pointer font-sans"
              >
                <motion.div
                  onClick={(e) => e.stopPropagation()}
                  initial={{ scale: 0.96, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.96, opacity: 0 }}
                  className="bg-white rounded-3xl border border-slate-200/90 w-[min(94vw,580px)] shadow-2xl overflow-hidden max-h-[90dvh] flex flex-col cursor-default"
                >
                  <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] px-5 py-4 border-b-2 border-[#D4AF37]/75 flex items-center justify-between gap-3 shrink-0">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <h3 className="font-bold text-white text-sm tracking-wide truncate">
                        Digital KYC Vault &amp; Background Verification (BGV)
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowVaultModal(false)}
                      className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer shrink-0"
                    >
                      <X size={16} />
                    </button>
                  </div>

                  <form onSubmit={handleSaveDocVault} className="flex flex-col flex-1 overflow-hidden">
                    <div className="p-5 sm:p-6 space-y-3.5 text-xs overflow-y-auto custom-scrollbar flex-1">
                      <div>
                        <label className="block font-bold text-[#0B1F3A] mb-1">Employee</label>
                        {enrolledEmployees.length > 0 ? (
                          <select
                            value={vaultForm.employeeId}
                            onChange={(e) => {
                              const selectedId = e.target.value;
                              const emp = enrolledEmployees.find((x) => x.id === selectedId);
                              const vault = docVaults[selectedId] || getEmployeeDocVault(selectedId, actorRole);
                              setVaultForm({
                                employeeId: selectedId,
                                panNumber: (vault?.panNumber || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10),
                                panVerified: vault?.panVerified || false,
                                aadhaarNumber: (vault?.aadhaarNumber || '').replace(/\D/g, '').slice(0, 12),
                                aadhaarVerified: vault?.aadhaarVerified || false,
                                bgvStatus: vault?.bgvStatus || 'pending',
                                employmentType: vault?.employmentType || 'full_time',
                                costCenter: vault?.costCenter || 'Operations',
                                offerLetterUrl: vault?.offerLetterUrl || '',
                                accountNumber: vault?.bankDetails?.accountNumber || '',
                                ifscCode: vault?.bankDetails?.ifscCode || '',
                                bankName: vault?.bankDetails?.bankName || '',
                                accountHolderName: vault?.bankDetails?.accountHolderName || emp?.name || '',
                              });
                            }}
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] bg-white outline-none"
                            required
                          >
                            <option value="">-- Select Employee --</option>
                            {enrolledEmployees.map((emp) => (
                              <option key={emp.id} value={emp.id}>
                                {emp.name} ({emp.id}) • {emp.branchId}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            placeholder="e.g. EMP-101"
                            value={vaultForm.employeeId}
                            onChange={(e) => setVaultForm({ ...vaultForm, employeeId: e.target.value })}
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] outline-none"
                            required
                          />
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block font-bold text-[#0B1F3A] mb-1">BGV Status</label>
                          <select
                            value={vaultForm.bgvStatus}
                            onChange={(e) => setVaultForm({ ...vaultForm, bgvStatus: e.target.value as BgvStatus })}
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] bg-white font-semibold outline-none"
                          >
                            <option value="pending">PENDING</option>
                            <option value="in_progress">IN PROGRESS</option>
                            <option value="verified">VERIFIED</option>
                            <option value="failed">FAILED</option>
                          </select>
                        </div>
                        <div>
                          <label className="block font-bold text-[#0B1F3A] mb-1">Cost Center</label>
                          <select
                            value={vaultForm.costCenter}
                            onChange={(e) => setVaultForm({ ...vaultForm, costCenter: e.target.value as CostCenter })}
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] bg-white outline-none"
                          >
                            <option value="Tech">Tech</option>
                            <option value="Operations">Operations</option>
                            <option value="Compliance">Compliance</option>
                            <option value="Sales">Sales</option>
                          </select>
                        </div>
                        <div>
                          <label className="block font-bold text-[#0B1F3A] mb-1">Employment Type</label>
                          <select
                            value={vaultForm.employmentType}
                            onChange={(e) => setVaultForm({ ...vaultForm, employmentType: e.target.value as EmploymentType })}
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] bg-white outline-none"
                          >
                            <option value="full_time">Full-Time</option>
                            <option value="consultant">Consultant/1099</option>
                            <option value="intern">Intern</option>
                          </select>
                        </div>
                      </div>

                      <div className="p-3.5 rounded-xl bg-[#FAF8F3]/60 border border-[#E6D5A7]/70 space-y-2.5">
                        <div className="font-bold text-[#0B1F3A] text-[11px] uppercase tracking-wider">
                          Government ID Documents
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="block font-medium text-slate-600">PAN Number (10 Chars)</label>
                              <span
                                className={`text-[10px] font-manrope tabular-nums ${
                                  vaultForm.panNumber.length === 10 ? 'text-emerald-600 font-bold' : 'text-slate-400'
                                }`}
                              >
                                {vaultForm.panNumber.length}/10
                              </span>
                            </div>
                            <input
                              type="text"
                              maxLength={10}
                              placeholder="ABCDE1234F"
                              value={vaultForm.panNumber}
                              onChange={(e) => {
                                const val = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
                                setVaultForm({ ...vaultForm, panNumber: val });
                              }}
                              className="w-full h-9 px-3 rounded-lg border border-slate-200 uppercase font-manrope tabular-nums bg-white focus:border-[#D4AF37] outline-none"
                            />
                            <label className="inline-flex items-center gap-1.5 mt-1 text-[10px] text-slate-600 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={vaultForm.panVerified}
                                onChange={(e) => setVaultForm({ ...vaultForm, panVerified: e.target.checked })}
                                className="rounded text-[#0B1F3A]"
                              />
                              <span>Verified with NSDL / Income Tax API</span>
                            </label>
                          </div>

                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="block font-medium text-slate-600">Aadhaar Number (12 Digits)</label>
                              <span
                                className={`text-[10px] font-manrope tabular-nums ${
                                  vaultForm.aadhaarNumber.length === 12 ? 'text-emerald-600 font-bold' : 'text-slate-400'
                                }`}
                              >
                                {vaultForm.aadhaarNumber.length}/12
                              </span>
                            </div>
                            <input
                              type="text"
                              maxLength={12}
                              inputMode="numeric"
                              placeholder="12-digit Aadhaar"
                              value={vaultForm.aadhaarNumber}
                              onChange={(e) => {
                                const val = e.target.value.replace(/\D/g, '').slice(0, 12);
                                setVaultForm({ ...vaultForm, aadhaarNumber: val });
                              }}
                              className="w-full h-9 px-3 rounded-lg border border-slate-200 font-manrope tabular-nums bg-white focus:border-[#D4AF37] outline-none"
                            />
                            <label className="inline-flex items-center gap-1.5 mt-1 text-[10px] text-slate-600 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={vaultForm.aadhaarVerified}
                                onChange={(e) => setVaultForm({ ...vaultForm, aadhaarVerified: e.target.checked })}
                                className="rounded text-[#0B1F3A]"
                              />
                              <span>UIDAI Biometric / OTP Verified</span>
                            </label>
                          </div>
                        </div>

                        <div>
                          <label className="block font-medium text-slate-600 mb-1">Offer Letter Reference</label>
                          <input
                            type="text"
                            placeholder="e.g. docs/vault/offer_letter_emp101.pdf"
                            value={vaultForm.offerLetterUrl}
                            onChange={(e) => setVaultForm({ ...vaultForm, offerLetterUrl: e.target.value })}
                            className="w-full h-9 px-3 rounded-lg border border-slate-200 focus:border-[#D4AF37] bg-white outline-none"
                          />
                        </div>
                      </div>

                      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                        <div className="font-bold text-[#0B1F3A] text-[11px] uppercase tracking-wider">
                          Primary Payout Bank Account
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <input
                            type="text"
                            placeholder="Bank Account Number"
                            value={vaultForm.accountNumber}
                            onChange={(e) => setVaultForm({ ...vaultForm, accountNumber: e.target.value })}
                            className="h-9 px-3 rounded-lg border border-slate-200 focus:border-[#D4AF37] bg-white font-manrope tabular-nums outline-none"
                          />
                          <input
                            type="text"
                            placeholder="IFSC Code (e.g. HDFC0001234)"
                            value={vaultForm.ifscCode}
                            onChange={(e) => setVaultForm({ ...vaultForm, ifscCode: e.target.value.toUpperCase() })}
                            className="h-9 px-3 rounded-lg border border-slate-200 focus:border-[#D4AF37] uppercase font-manrope tabular-nums bg-white outline-none"
                          />
                          <input
                            type="text"
                            placeholder="Bank Name (e.g. HDFC Bank)"
                            value={vaultForm.bankName}
                            onChange={(e) => setVaultForm({ ...vaultForm, bankName: e.target.value })}
                            className="h-9 px-3 rounded-lg border border-slate-200 focus:border-[#D4AF37] bg-white outline-none"
                          />
                          <input
                            type="text"
                            placeholder="Account Holder Name"
                            value={vaultForm.accountHolderName}
                            onChange={(e) => setVaultForm({ ...vaultForm, accountHolderName: e.target.value })}
                            className="h-9 px-3 rounded-lg border border-slate-200 focus:border-[#D4AF37] bg-white outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="px-5 sm:px-6 py-3.5 bg-[#FAF8F3]/60 border-t border-slate-200/80 flex justify-end gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setShowVaultModal(false)}
                        className="h-9 px-4 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-[#0B1F3A] font-semibold text-xs cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="h-9 px-4 rounded-xl bg-[#0B1F3A] hover:bg-[#163864] text-white font-bold text-xs cursor-pointer"
                      >
                        Save Vault &amp; KYC
                      </button>
                    </div>
                  </form>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* ────────────────────────────────────────────────── */}
      {/* MODAL: SUBMIT EXPENSE CLAIM (PORTALED)             */}
      {/* ────────────────────────────────────────────────── */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {showExpenseModal && (
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Submit Employee Reimbursement Claim"
                onClick={() => setShowExpenseModal(false)}
                className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm cursor-pointer font-sans"
              >
                <motion.div
                  onClick={(e) => e.stopPropagation()}
                  initial={{ scale: 0.96, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.96, opacity: 0 }}
                  className="bg-white rounded-3xl border border-slate-200/90 w-[min(94vw,520px)] shadow-2xl overflow-hidden flex flex-col cursor-default"
                >
                  <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] px-5 py-4 border-b-2 border-[#D4AF37]/75 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <h3 className="font-bold text-white text-sm tracking-wide truncate">
                        Submit Employee Reimbursement Claim
                      </h3>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="hidden sm:inline-block text-[10px] font-manrope font-semibold bg-white/10 text-[#F5D061] px-2 py-0.5 rounded border border-[#D4AF37]/40">
                        GL &amp; GST ITC
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowExpenseModal(false)}
                        className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                      >
                        <X size={16} />
                      </button>
                    </div>
                  </div>

                  <form onSubmit={handleSubmitExpense} className="flex flex-col">
                    <div className="p-5 sm:p-6 space-y-3 text-xs">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-bold text-[#0B1F3A] mb-1">Employee</label>
                          {enrolledEmployees.length > 0 ? (
                            <select
                              value={expenseForm.employeeId}
                              onChange={(e) => {
                                const selectedId = e.target.value;
                                const emp = enrolledEmployees.find((x) => x.id === selectedId);
                                setExpenseForm({
                                  ...expenseForm,
                                  employeeId: selectedId,
                                  employeeName: emp?.name || expenseForm.employeeName,
                                  branchId: emp?.branchId || expenseForm.branchId,
                                });
                              }}
                              className="w-full h-9 px-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] bg-white outline-none"
                              required
                            >
                              <option value="">-- Select Employee --</option>
                              {enrolledEmployees.map((emp) => (
                                <option key={emp.id} value={emp.id}>
                                  {emp.name} ({emp.id})
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type="text"
                              placeholder="EMP-101"
                              value={expenseForm.employeeId}
                              onChange={(e) => setExpenseForm({ ...expenseForm, employeeId: e.target.value })}
                              className="w-full h-9 px-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] outline-none"
                              required
                            />
                          )}
                        </div>
                        <div>
                          <label className="block font-bold text-[#0B1F3A] mb-1">Branch ID</label>
                          <input
                            type="text"
                            value={expenseForm.branchId}
                            onChange={(e) => setExpenseForm({ ...expenseForm, branchId: e.target.value })}
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] font-manrope tabular-nums outline-none"
                            required
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-bold text-[#0B1F3A] mb-1">Category &amp; GL Account</label>
                          <select
                            value={expenseForm.category}
                            onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value as ExpenseClaim['category'] })}
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] bg-white outline-none"
                          >
                            <option value="travel">Travel (GL-6101)</option>
                            <option value="lodging">Lodging (GL-6101)</option>
                            <option value="client_entertainment">Client Entertainment (GL-6102)</option>
                            <option value="meals">Meals (GL-6102)</option>
                            <option value="software_tools">Software &amp; Tools (GL-6103)</option>
                            <option value="office_supplies">Office Supplies (GL-6100)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block font-bold text-[#0B1F3A] mb-1">Claim Amount (₹)</label>
                          <input
                            type="number"
                            value={expenseForm.amount}
                            onChange={(e) => setExpenseForm({ ...expenseForm, amount: parseEditableNumber(e.target.value) })}
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] font-manrope tabular-nums outline-none"
                            required
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block font-bold text-[#0B1F3A] mb-1">Description &amp; Receipt Notes</label>
                        <textarea
                          rows={2}
                          placeholder="Enter claim purpose, vendor name, invoice reference, and receipt notes..."
                          value={expenseForm.description}
                          onChange={(e) => setExpenseForm({ ...expenseForm, description: e.target.value })}
                          className="w-full p-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] outline-none resize-none"
                          required
                        />
                      </div>

                      <div className="p-3.5 rounded-xl bg-[#FAF8F3]/60 border border-[#E6D5A7]/70 space-y-2">
                        <label className="flex items-center gap-2 font-semibold text-[#0B1F3A] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={expenseForm.hasGstItc}
                            onChange={(e) => setExpenseForm({ ...expenseForm, hasGstItc: e.target.checked })}
                            className="rounded text-[#0B1F3A]"
                          />
                          <span>Eligible for GST Input Tax Credit (ITC @ 18%)</span>
                        </label>
                        {expenseForm.hasGstItc && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                            <input
                              type="text"
                              placeholder="Vendor GSTIN (15 chars)"
                              value={expenseForm.gstin}
                              onChange={(e) => setExpenseForm({ ...expenseForm, gstin: e.target.value.toUpperCase() })}
                              className="h-9 px-3 rounded-lg border border-slate-200 focus:border-[#D4AF37] uppercase font-manrope tabular-nums bg-white text-xs outline-none"
                            />
                            <div className="h-9 px-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold flex items-center justify-between text-xs font-manrope tabular-nums">
                              <span>Calculated ITC:</span>
                              <span>₹{Math.round(toNumericValue(expenseForm.amount) * 0.18).toLocaleString('en-IN')}</span>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="px-5 sm:px-6 py-3.5 bg-[#FAF8F3]/60 border-t border-slate-200/80 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowExpenseModal(false)}
                        className="h-9 px-4 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-[#0B1F3A] font-semibold text-xs cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="h-9 px-4 rounded-xl bg-[#0B1F3A] hover:bg-[#163864] text-white font-bold text-xs cursor-pointer"
                      >
                        Submit Claim
                      </button>
                    </div>
                  </form>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
};

export default HRPayrollDashboardPage;
