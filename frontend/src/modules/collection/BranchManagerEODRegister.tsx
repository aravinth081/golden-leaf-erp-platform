// ──────────────────────────────────────────────────
// GOLDEN LEAF FINANCE — BRANCH MANAGER EOD REGISTER & CASH SETTLEMENT
// Complete 6-Step BM End-of-Day Module:
//   1. Start EOD & Date ("Golden View" Banner) + BM Identity
//   2. Group Loans & Insurance/Doc Fees + Create New Group Redirect
//   3. Collection & Arrear/Pending Tracking
//   4. Auto-Calculated Cash Balance & Tally
//   5. Physical Note Denominations & Confirmation
//   6. Staff Attendance Check-Out Alert Bar & Final EOD Closure
// ──────────────────────────────────────────────────

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileText,
  History,
  IndianRupee,
  Lock,
  Minus,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useAuthStore } from '../../store/authStore';
import { useUIStore } from '../../store/uiStore';
import { canSwitchAllBranches } from '../../types';
import { getStoredBranches, type DetailedBranch } from '../../services/branchService';
import {
  calculatePhysicalCashTotal,
  type DenominationBreakdown,
} from '../../services/eodService';
import { getTodayStr } from '../../services/gpsAttendanceService';
import {
  refreshMonitoringDataFromCloud,
  subscribeToLiveCollectionUpdates,
} from '../../services/monitoringDataService';
import { formatAttendanceDateDisplay } from '../../services/reportsDataService';
import {
  buildBalancedDenominations,
  checkNextBusinessDaySheetStatus,
  computeArrearAmount,
  computeBmEodCashTally,
  computeBmEodLiveSnapshot,
  computeMultiTierInsuranceTotal,
  createDefaultBusinessInsuranceTiers,
  createDefaultGroupInsuranceTiers,
  EMPTY_BM_DENOMINATIONS,
  getAdminConsolidatedEodBoard,
  getNextPendingBmEodDate,
  getPendingBranchCheckoutsForDate,
  getStoredBmEodRegisters,
  saveBmEodRegister,
  syncBmEodRegistersFromSupabase,
  type AdminConsolidatedEodBoard,
  type BMEodAttendanceSummary,
  type BMEodInsuranceTierRow,
  type BMEodRegisterRecord,
} from '../../services/bmEodRegisterService';
import {
  generateReportPDF,
  generateReportPDFBlobUrl,
  type PDFReportOptions,
} from '../../utils/pdfLazy';

const DENOM_NOTES: {
  key: keyof Omit<DenominationBreakdown, 'notes2000' | 'coins'>;
  label: string;
  value: number;
}[] = [
  { key: 'notes500', label: '₹500', value: 500 },
  { key: 'notes200', label: '₹200', value: 200 },
  { key: 'notes100', label: '₹100', value: 100 },
  { key: 'notes50', label: '₹50', value: 50 },
  { key: 'notes20', label: '₹20', value: 20 },
  { key: 'notes10', label: '₹10', value: 10 },
];

const fmtINR = (val: number) =>
  `₹${Math.round(Number(val) || 0).toLocaleString('en-IN')}`;

function buildEodPdfOptions(record: BMEodRegisterRecord): PDFReportOptions {
  const highlightsBar = [
    `Date: ${record.dateDisplay} (${record.dayOfWeek})`,
    `BM: ${record.bmName} (${record.bmId || 'N/A'})`,
    `Collected: ${fmtINR(record.collectedAmount)}`,
    `Arrears: ${fmtINR(record.arrearAmount)}`,
    `Physical Cash: ${fmtINR(record.physicalCashTotal)}`,
    `Status: ${record.status === 'COMPLETED' ? 'EOD CLOSED' : 'DRAFT'}`,
  ].join('   |   ');

  const denomRows: (string | number)[][] = [
    ['₹500 Notes', record.denominations.notes500 || 0, fmtINR((record.denominations.notes500 || 0) * 500)],
    ['₹200 Notes', record.denominations.notes200 || 0, fmtINR((record.denominations.notes200 || 0) * 200)],
    ['₹100 Notes', record.denominations.notes100 || 0, fmtINR((record.denominations.notes100 || 0) * 100)],
    ['₹50 Notes', record.denominations.notes50 || 0, fmtINR((record.denominations.notes50 || 0) * 50)],
    ['₹20 Notes', record.denominations.notes20 || 0, fmtINR((record.denominations.notes20 || 0) * 20)],
    ['₹10 Notes', record.denominations.notes10 || 0, fmtINR((record.denominations.notes10 || 0) * 10)],
    ['Coins (₹1 / ₹2 / ₹5 / ₹10)', '-', fmtINR(record.denominations.coins || 0)],
  ];

  return {
    title: 'Branch Manager End-of-Day (EOD) Register & Cash Settlement',
    subtitle: `${record.branchName} • ${record.dateDisplay} (${record.dayOfWeek})`,
    startDate: record.eodDate,
    endDate: record.eodDate,
    branch: record.branchName,
    agent: `${record.bmName} (${record.bmId || 'BM'})`,
    highlightsBar,
    sectionTitle: '1. Daily Cash Flow & Reconciliation Summary',
    headers: ['Particulars', 'Count / Reference', 'Amount (INR)'],
    rows: [
      ['BM Identity & Manager', `${record.bmName} (${record.bmId || '-'}) • Mgr: ${record.bmManagerName || '-'}`, '-'],
      ['Previous Day Opening Balance', 'Carried forward', fmtINR(record.previousDayOpeningBalance)],
      ['Group Loans Disbursed (Outgoing)', `${record.disbursedLoansCount} Loans • ${record.membersLoanCount} Members`, fmtINR(record.loanAmountDistributed)],
      ['Insurance & Document Fees (Incoming)', `${fmtINR(record.insuranceDocFeePerMember)} / member`, fmtINR(record.insuranceDocFeesTotal)],
      ['Expected Collection Demand', `Recovery Rate: ${record.expectedCollectionAmount > 0 ? Math.round((record.collectedAmount / record.expectedCollectionAmount) * 100) : 100}%`, fmtINR(record.expectedCollectionAmount)],
      ['Collection Amount Received', 'Today collections', fmtINR(record.collectedAmount)],
      ['Arrear / Pending Shortfall', 'Pending recovery', fmtINR(record.arrearAmount)],
      ['Total Incoming Cash Today', 'Collections + Ins/Doc Fees', fmtINR(record.totalIncomingCash)],
      ['Net Expected Closing Cash', 'Opening + Incoming - Loans Disbursed', fmtINR(record.netExpectedClosingCash)],
      ['Physical Currency Denomination Total', record.denominationConfirmed ? 'Confirmed' : 'Pending Confirm', fmtINR(record.physicalCashTotal)],
      ['Tally Variance', record.tallyStatus, `${record.variance >= 0 ? '+' : '-'}${fmtINR(Math.abs(record.variance))}`],
    ],
    summaryItems: [
      { label: 'Disbursed Loans', value: fmtINR(record.loanAmountDistributed), sub: `${record.membersLoanCount} Members` },
      { label: 'Collection Received', value: fmtINR(record.collectedAmount), sub: `Arrear: ${fmtINR(record.arrearAmount)}` },
      { label: 'Expected Closing Cash', value: fmtINR(record.netExpectedClosingCash), sub: `Ins Fees: ${fmtINR(record.insuranceDocFeesTotal)}` },
      { label: 'Physical Cash Count', value: fmtINR(record.physicalCashTotal), sub: record.tallyStatus },
    ],
    extraSections: [
      {
        title: '2. Physical Currency Denomination Breakdown',
        badge: record.denominationConfirmed ? 'CONFIRMED' : 'UNCONFIRMED',
        headers: ['Denomination', 'Note Count', 'Amount (INR)'],
        rows: denomRows,
        foot: [['Total Physical Cash in Vault', '-', fmtINR(record.physicalCashTotal)]],
      },
      {
        title: '3. Staff Attendance Check-Out Status at Closure',
        badge: record.pendingCheckoutCount > 0 ? `${record.pendingCheckoutCount} PENDING CHECK-OUT` : 'ALL CHECKED OUT',
        headers: ['Check-Out Summary', 'Count', 'Notes / Pending Staff'],
        rows: [
          [
            record.pendingCheckoutCount > 0 ? 'Pending Check-Out Staff Flagged' : 'Attendance Compliance',
            record.pendingCheckoutCount,
            record.pendingCheckoutNames.length > 0 ? record.pendingCheckoutNames.join(', ') : 'All punched-in staff checked out cleanly',
          ],
        ],
      },
    ],
    fileName: `BM-EOD-Register-${record.eodDate}.pdf`,
    orientation: 'portrait',
  };
}

export const BranchManagerEODRegister: React.FC = () => {
  const { user, getBranchId, switchActiveBranch } = useAuthStore();
  const globalSelectedBranchId = useUIStore((s) => s.selectedBranchId);
  const navigate = useNavigate();

  const userDisplayName = user?.displayName || 'Branch Manager';
  const userEmpId = user?.employeeId || user?.uid || 'BM-001';
  const userRole = user?.customClaims?.role;
  const isAdminView = userRole === 'admin' || userRole === 'area_manager';
  const hasBranchSwitchAccess = canSwitchAllBranches(userRole);

  const branches = useMemo<DetailedBranch[]>(() => getStoredBranches(), []);
  const assignedBranchId = user?.customClaims?.homeBranchId || user?.customClaims?.branchId;
  const defaultBranchId = useMemo(
    () =>
      (!hasBranchSwitchAccess && assignedBranchId
        ? assignedBranchId
        : (globalSelectedBranchId && globalSelectedBranchId !== 'all' ? globalSelectedBranchId : '') ||
          getBranchId() ||
          assignedBranchId) ||
      branches[0]?.id ||
      'BR-001',
    [hasBranchSwitchAccess, assignedBranchId, globalSelectedBranchId, getBranchId, branches]
  );

  const [selectedBranchId, setSelectedBranchId] = useState<string>(defaultBranchId);
  const [adminBranchFilter, setAdminBranchFilter] = useState<string>('all');

  const hasManuallySelectedDateRef = useRef<boolean>(false);
  const [eodDate, setEodDate] = useState<string>(() =>
    isAdminView ? getTodayStr() : getNextPendingBmEodDate(defaultBranchId)
  );

  useEffect(() => {
    const active = !hasBranchSwitchAccess
      ? assignedBranchId
      : globalSelectedBranchId || user?.customClaims?.branchId;
    if (active && active !== 'all' && active !== selectedBranchId) {
      setSelectedBranchId(active);
      if (!isAdminView) {
        hasManuallySelectedDateRef.current = false;
        setEodDate(getNextPendingBmEodDate(active));
      }
    }
  }, [globalSelectedBranchId, user?.customClaims?.branchId, selectedBranchId, isAdminView]);
  const [activeView, setActiveView] = useState<'register' | 'archive'>(() =>
    isAdminView ? 'archive' : 'register'
  );
  const [isSyncingCloud, setIsSyncingCloud] = useState<boolean>(false);
  const [boardRefreshTick, setBoardRefreshTick] = useState<number>(0);

  // Step 1: EOD Start & Identity
  const [eodStarted, setEodStarted] = useState<boolean>(false);
  const [registerId, setRegisterId] = useState<string>(() => `BM-EOD-${getTodayStr().replace(/-/g, '')}`);
  const [startedAt, setStartedAt] = useState<string>('');
  const [registerStatus, setRegisterStatus] = useState<'DRAFT_STARTED' | 'COMPLETED'>('DRAFT_STARTED');
  const [closedAt, setClosedAt] = useState<string | undefined>(undefined);

  const [bmName, setBmName] = useState<string>(userDisplayName);
  const [bmId, setBmId] = useState<string>(userEmpId);
  const [bmManagerName, setBmManagerName] = useState<string>(userDisplayName);

  // Step 2: Group Loans & Insurance/Doc Fees (with Multi-Tier 5 Group + 3 Business slots)
  const [disbursedLoansCount, setDisbursedLoansCount] = useState<number>(0);
  const [membersLoanCount, setMembersLoanCount] = useState<number>(0);
  const [loanAmountDistributed, setLoanAmountDistributed] = useState<number>(0);
  const [insuranceDocFeePerMember, setInsuranceDocFeePerMember] = useState<number>(250);
  const [insuranceDocFeesTotal, setInsuranceDocFeesTotal] = useState<number>(0);
  const [groupInsuranceTiers, setGroupInsuranceTiers] = useState<BMEodInsuranceTierRow[]>(() =>
    createDefaultGroupInsuranceTiers()
  );
  const [businessInsuranceTiers, setBusinessInsuranceTiers] = useState<BMEodInsuranceTierRow[]>(() =>
    createDefaultBusinessInsuranceTiers()
  );

  // Step 3: Collection & Arrears
  const [expectedCollectionAmount, setExpectedCollectionAmount] = useState<number>(0);
  const [collectedAmount, setCollectedAmount] = useState<number>(0);
  const [arrearAmountOverride, setArrearAmountOverride] = useState<number | null>(null);

  // Step 4: Opening Balance
  const [previousDayOpeningBalance, setPreviousDayOpeningBalance] = useState<number>(0);

  // Step 5: Denominations
  const [denominations, setDenominations] = useState<DenominationBreakdown>({ ...EMPTY_BM_DENOMINATIONS });
  const [denominationConfirmed, setDenominationConfirmed] = useState<boolean>(false);

  // Step 6: Attendance Checkout & Notes
  const [attendanceSummary, setAttendanceSummary] = useState<BMEodAttendanceSummary>(() =>
    getPendingBranchCheckoutsForDate(defaultBranchId, eodDate)
  );
  const [attendanceFollowUpAcknowledged, setAttendanceFollowUpAcknowledged] = useState<boolean>(false);
  const [notes, setNotes] = useState<string>('');

  // Archive & UI Feedback
  const [savedRegisters, setSavedRegisters] = useState<BMEodRegisterRecord[]>([]);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [pdfPreviewTitle, setPdfPreviewTitle] = useState<string>('');

  const selectedBranch = useMemo(
    () =>
      branches.find(
        (b) =>
          b.id.toLowerCase() === selectedBranchId.toLowerCase() ||
          b.code.toLowerCase() === selectedBranchId.toLowerCase()
      ) || branches[0],
    [branches, selectedBranchId]
  );
  const resolvedBranchName = selectedBranch?.name || selectedBranchId;

  const loadForBranchAndDate = useCallback(
    (branchIdToLoad: string, dateToLoad: string, forceLiveResync = false) => {
      const archiveScope = isAdminView ? adminBranchFilter : branchIdToLoad;
      const archive = getStoredBmEodRegisters(archiveScope);
      setSavedRegisters(archive);

      const snapshot = computeBmEodLiveSnapshot(branchIdToLoad, dateToLoad);
      setAttendanceSummary(snapshot.attendanceSummary);

      const existing = getStoredBmEodRegisters(branchIdToLoad).find(
        (r) =>
          r.eodDate === dateToLoad &&
          r.branchId.toLowerCase() === snapshot.branchId.toLowerCase()
      );

      if (existing && !forceLiveResync && existing.status === 'COMPLETED') {
        setRegisterId(existing.id);
        setEodStarted(true);
        setStartedAt(existing.startedAt);
        setClosedAt(existing.closedAt);
        setRegisterStatus(existing.status);
        setBmName(existing.bmName || userDisplayName);
        setBmId(existing.bmId || userEmpId);
        setBmManagerName(existing.bmManagerName || snapshot.bmManagerName || userDisplayName);
        setDisbursedLoansCount(existing.disbursedLoansCount);
        setMembersLoanCount(existing.membersLoanCount);
        setLoanAmountDistributed(existing.loanAmountDistributed);
        setInsuranceDocFeePerMember(existing.insuranceDocFeePerMember);
        setInsuranceDocFeesTotal(existing.insuranceDocFeesTotal);
        setGroupInsuranceTiers(
          existing.groupInsuranceTiers?.length === 5
            ? existing.groupInsuranceTiers
            : createDefaultGroupInsuranceTiers()
        );
        setBusinessInsuranceTiers(
          existing.businessInsuranceTiers?.length === 3
            ? existing.businessInsuranceTiers
            : createDefaultBusinessInsuranceTiers()
        );
        setExpectedCollectionAmount(existing.expectedCollectionAmount);
        setCollectedAmount(existing.collectedAmount);
        setArrearAmountOverride(existing.arrearAmount);
        setPreviousDayOpeningBalance(existing.previousDayOpeningBalance);
        setDenominations({ ...EMPTY_BM_DENOMINATIONS, ...existing.denominations });
        setDenominationConfirmed(existing.denominationConfirmed);
        setAttendanceFollowUpAcknowledged(existing.attendanceFollowUpAcknowledged);
        setNotes(existing.notes || '');
        return;
      }

      if (existing && existing.status !== 'COMPLETED') {
        setRegisterId(existing.id);
        setEodStarted(true);
        setStartedAt(existing.startedAt);
        setClosedAt(undefined);
        setRegisterStatus('DRAFT_STARTED');
        setBmName(existing.bmName || userDisplayName);
        setBmId(existing.bmId || userEmpId);
        setBmManagerName(existing.bmManagerName || snapshot.bmManagerName || userDisplayName);
        setDenominations({ ...EMPTY_BM_DENOMINATIONS, ...existing.denominations });
        setDenominationConfirmed(existing.denominationConfirmed);
        setAttendanceFollowUpAcknowledged(existing.attendanceFollowUpAcknowledged);
        setNotes(existing.notes || '');
      } else if (!forceLiveResync) {
        setRegisterId(`BM-EOD-${dateToLoad.replace(/-/g, '')}-${snapshot.branchId}`);
        setEodStarted(false);
        setStartedAt('');
        setClosedAt(undefined);
        setRegisterStatus('DRAFT_STARTED');
        setBmName(userDisplayName);
        setBmId(userEmpId);
        setBmManagerName(snapshot.bmManagerName !== 'Not Assigned' ? snapshot.bmManagerName : userDisplayName);
        setDenominations({ ...EMPTY_BM_DENOMINATIONS });
        setDenominationConfirmed(false);
        setAttendanceFollowUpAcknowledged(false);
        setNotes('');
      }

      setDisbursedLoansCount(snapshot.disbursedLoansCount);
      setMembersLoanCount(snapshot.membersLoanCount);
      setLoanAmountDistributed(snapshot.loanAmountDistributed);
      setInsuranceDocFeePerMember(snapshot.suggestedFeePerMember);
      const nextGroupTiers =
        existing?.groupInsuranceTiers?.length === 5
          ? existing.groupInsuranceTiers
          : createDefaultGroupInsuranceTiers();
      const nextBizTiers =
        existing?.businessInsuranceTiers?.length === 3
          ? existing.businessInsuranceTiers
          : createDefaultBusinessInsuranceTiers();
      setGroupInsuranceTiers(nextGroupTiers);
      setBusinessInsuranceTiers(nextBizTiers);
      const tierCalc = computeMultiTierInsuranceTotal(nextGroupTiers, nextBizTiers);
      setInsuranceDocFeesTotal(
        tierCalc.totalInsurance > 0 ? tierCalc.totalInsurance : snapshot.insuranceDocFeesTotal
      );
      setExpectedCollectionAmount(snapshot.expectedCollectionAmount);
      setCollectedAmount(snapshot.collectedAmount);
      setArrearAmountOverride(null);
      setPreviousDayOpeningBalance(snapshot.previousDayOpeningBalance);
    },
    [userDisplayName, userEmpId, isAdminView, adminBranchFilter]
  );

  useEffect(() => {
    loadForBranchAndDate(selectedBranchId, eodDate, false);
  }, [selectedBranchId, eodDate, adminBranchFilter, loadForBranchAndDate]);

  useEffect(() => {
    let active = true;
    const syncRemote = async () => {
      setIsSyncingCloud(true);
      try {
        await Promise.all([
          refreshMonitoringDataFromCloud(true),
          syncBmEodRegistersFromSupabase(),
        ]);
        if (active) {
          if (!isAdminView) {
            const pendingDate = getNextPendingBmEodDate(selectedBranchId);
            if ((!hasManuallySelectedDateRef.current || eodDate > pendingDate) && pendingDate !== eodDate) {
              hasManuallySelectedDateRef.current = false;
              setEodDate(pendingDate);
              setBoardRefreshTick((t) => t + 1);
              return;
            }
          }
          loadForBranchAndDate(selectedBranchId, eodDate, false);
          setBoardRefreshTick((t) => t + 1);
        }
      } finally {
        if (active) setIsSyncingCloud(false);
      }
    };
    void syncRemote();
    return () => {
      active = false;
    };
  }, [isAdminView, adminBranchFilter, selectedBranchId]);

  useEffect(() => {
    const refreshLiveBoard = () => {
      setAttendanceSummary(getPendingBranchCheckoutsForDate(selectedBranchId, eodDate));
      setSavedRegisters(getStoredBmEodRegisters(isAdminView ? adminBranchFilter : selectedBranchId));
      loadForBranchAndDate(selectedBranchId, eodDate, false);
      setBoardRefreshTick((t) => t + 1);
    };
    const unsubscribeCollections = subscribeToLiveCollectionUpdates(refreshLiveBoard);
    if (typeof window !== 'undefined') {
      window.addEventListener('glf-collections-updated', refreshLiveBoard);
      window.addEventListener('glf-loans-updated', refreshLiveBoard);
      window.addEventListener('glf-collection-groups-updated', refreshLiveBoard);
      window.addEventListener('glf-attendance-updated', refreshLiveBoard);
      window.addEventListener('glf-attendance-synced', refreshLiveBoard);
      window.addEventListener('glf-bm-eod-updated', refreshLiveBoard);
      window.addEventListener('glf-daily-closing-updated', refreshLiveBoard);
      window.addEventListener('glf-daily-closing-synced', refreshLiveBoard);
    }
    return () => {
      unsubscribeCollections();
      if (typeof window !== 'undefined') {
        window.removeEventListener('glf-collections-updated', refreshLiveBoard);
        window.removeEventListener('glf-loans-updated', refreshLiveBoard);
        window.removeEventListener('glf-collection-groups-updated', refreshLiveBoard);
        window.removeEventListener('glf-attendance-updated', refreshLiveBoard);
        window.removeEventListener('glf-attendance-synced', refreshLiveBoard);
        window.removeEventListener('glf-bm-eod-updated', refreshLiveBoard);
        window.removeEventListener('glf-daily-closing-updated', refreshLiveBoard);
        window.removeEventListener('glf-daily-closing-synced', refreshLiveBoard);
      }
    };
  }, [selectedBranchId, eodDate, isAdminView, adminBranchFilter, loadForBranchAndDate]);

  const consolidatedBoard: AdminConsolidatedEodBoard = useMemo(
    () => getAdminConsolidatedEodBoard(eodDate, isAdminView ? adminBranchFilter : selectedBranchId),
    [eodDate, isAdminView, adminBranchFilter, selectedBranchId, savedRegisters, boardRefreshTick]
  );

  const handleAdminSyncNow = async () => {
    setIsSyncingCloud(true);
    try {
      await syncBmEodRegistersFromSupabase();
      loadForBranchAndDate(selectedBranchId, eodDate, true);
      setBoardRefreshTick((t) => t + 1);
      setFeedbackBanner({
        type: 'success',
        text: 'Synced latest Branch Manager EOD submissions, Daily Closings, and Daily Collections.',
      });
    } finally {
      setIsSyncingCloud(false);
    }
  };

  const { dateDisplay, dayOfWeek } = useMemo(
    () => formatAttendanceDateDisplay(eodDate),
    [eodDate]
  );

  const computedArrear = useMemo(
    () =>
      arrearAmountOverride !== null
        ? Math.max(0, arrearAmountOverride)
        : computeArrearAmount(expectedCollectionAmount, collectedAmount),
    [arrearAmountOverride, expectedCollectionAmount, collectedAmount]
  );

  const physicalCashTotal = useMemo(
    () => calculatePhysicalCashTotal(denominations),
    [denominations]
  );

  const tally = useMemo(
    () =>
      computeBmEodCashTally({
        previousDayOpeningBalance,
        collectedAmount,
        insuranceDocFeesTotal,
        loanAmountDistributed,
        physicalCashTotal,
      }),
    [
      previousDayOpeningBalance,
      collectedAmount,
      insuranceDocFeesTotal,
      loanAmountDistributed,
      physicalCashTotal,
    ]
  );

  const recoveryPercent = useMemo(() => {
    if (expectedCollectionAmount <= 0) return collectedAmount > 0 ? 100 : 0;
    return Math.min(100, Math.round((collectedAmount / expectedCollectionAmount) * 100));
  }, [collectedAmount, expectedCollectionAmount]);

  const nextPendingEodDate = useMemo(
    () => (isAdminView ? '' : getNextPendingBmEodDate(selectedBranchId)),
    [isAdminView, selectedBranchId, savedRegisters, registerStatus, boardRefreshTick]
  );

  const ensureSequentialEodDate = useCallback(
    (targetDate: string): boolean => {
      if (isAdminView || !targetDate) return true;
      const earliestPending = getNextPendingBmEodDate(selectedBranch?.id || selectedBranchId);
      if (targetDate > earliestPending) {
        const pendingDisp = formatAttendanceDateDisplay(earliestPending).dateDisplay;
        setEodDate(earliestPending);
        hasManuallySelectedDateRef.current = false;
        setFeedbackBanner({
          type: 'error',
          text: `Pending EOD for ${pendingDisp} (${earliestPending}) must be closed first before opening ${targetDate}.`,
        });
        return false;
      }
      return true;
    },
    [isAdminView, selectedBranch?.id, selectedBranchId]
  );

  const handleStartEod = () => {
    if (!ensureSequentialEodDate(eodDate)) return;
    const nowIso = new Date().toISOString();
    setEodStarted(true);
    setStartedAt((prev) => prev || nowIso);
    setRegisterStatus('DRAFT_STARTED');
    setFeedbackBanner({
      type: 'info',
      text: `EOD Register started for ${dateDisplay} (${dayOfWeek}). Review Loans, Fees, Collections & Denominations below.`,
    });
  };

  const handleDenomChange = (
    key: keyof Omit<DenominationBreakdown, 'notes2000'>,
    value: number
  ) => {
    const clean = Math.max(0, Math.floor(Number(value) || 0));
    setDenominations((prev) => ({ ...prev, [key]: clean }));
    setDenominationConfirmed(false);
  };

  const handleMatchExpectedCash = () => {
    if (tally.netExpectedClosingCash < 0) {
      setFeedbackBanner({
        type: 'error',
        text: 'Net Expected Closing Cash is negative. Verify Opening Cash or Disbursed Loans first.',
      });
      return;
    }
    setDenominations(buildBalancedDenominations(tally.netExpectedClosingCash));
    setDenominationConfirmed(false);
  };

  const handleRefreshAttendance = () => {
    const fresh = getPendingBranchCheckoutsForDate(selectedBranchId, eodDate);
    setAttendanceSummary(fresh);
    setFeedbackBanner({
      type: fresh.hasPendingCheckouts ? 'error' : 'success',
      text: fresh.hasPendingCheckouts
        ? `${fresh.pendingCheckoutCount} staff member(s) still awaiting attendance check-out.`
        : 'All checked-in branch staff have completed check-out.',
    });
  };

  const buildCurrentRecordDraft = (
    targetStatus: 'DRAFT_STARTED' | 'COMPLETED'
  ): BMEodRegisterRecord => {
    const draftSaved = saveBmEodRegister({
      id: registerId,
      eodDate,
      dateDisplay,
      dayOfWeek,
      status: targetStatus,
      startedAt: startedAt || new Date().toISOString(),
      closedAt: targetStatus === 'COMPLETED' ? new Date().toISOString() : closedAt,
      bmName: bmName.trim() || 'Branch Manager',
      bmId: bmId.trim() || 'BM-001',
      bmManagerName: bmManagerName.trim() || bmName.trim() || 'Branch Manager',
      branchId: selectedBranch?.id || selectedBranchId,
      branchName: resolvedBranchName,
      disbursedLoansCount: Math.max(0, Math.round(disbursedLoansCount)),
      membersLoanCount: Math.max(0, Math.round(membersLoanCount)),
      loanAmountDistributed: Math.max(0, Math.round(loanAmountDistributed)),
      insuranceDocFeePerMember: Math.max(0, Math.round(insuranceDocFeePerMember)),
      insuranceDocFeesTotal: Math.max(0, Math.round(insuranceDocFeesTotal)),
      groupInsuranceTiers,
      businessInsuranceTiers,
      expectedCollectionAmount: Math.max(0, Math.round(expectedCollectionAmount)),
      collectedAmount: Math.max(0, Math.round(collectedAmount)),
      arrearAmount: computedArrear,
      previousDayOpeningBalance: Math.max(0, Math.round(previousDayOpeningBalance)),
      denominations,
      denominationConfirmed,
      pendingCheckoutNames: attendanceSummary.pendingCheckoutStaff.map(
        (s) => `${s.employeeName} (${s.employeeId})`
      ),
      pendingCheckoutCount: attendanceSummary.pendingCheckoutCount,
      attendanceFollowUpAcknowledged,
      notes: notes.trim() || undefined,
    });
    return draftSaved;
  };

  const handleSaveDraft = () => {
    if (!eodStarted) {
      setEodStarted(true);
      setStartedAt(new Date().toISOString());
    }
    const saved = buildCurrentRecordDraft('DRAFT_STARTED');
    setSavedRegisters(getStoredBmEodRegisters(isAdminView ? adminBranchFilter : selectedBranchId));
    setRegisterStatus(saved.status);
    setFeedbackBanner({
      type: 'success',
      text: `EOD draft saved for ${saved.dateDisplay} (${saved.dayOfWeek}).`,
    });
  };

  const canCompleteEod =
    !isAdminView &&
    eodStarted &&
    Boolean(bmName.trim()) &&
    Boolean(bmId.trim()) &&
    denominationConfirmed &&
    (!attendanceSummary.hasPendingCheckouts || attendanceFollowUpAcknowledged);

  const multiTierTotals = useMemo(
    () => computeMultiTierInsuranceTotal(groupInsuranceTiers, businessInsuranceTiers),
    [groupInsuranceTiers, businessInsuranceTiers]
  );

  const nextDaySheetStatus = useMemo(
    () => checkNextBusinessDaySheetStatus(selectedBranch?.id || selectedBranchId, eodDate),
    [selectedBranch?.id, selectedBranchId, eodDate, registerStatus, closedAt]
  );

  /** Parses manual numeric text entry into a clean non-negative whole number. */
  const parseEodWholeNumber = (rawValue: string): number => {
    const digits = rawValue.replace(/\D/g, '');
    return digits ? Math.max(0, parseInt(digits, 10) || 0) : 0;
  };

  const handleUpdateInsuranceTier = (
    loanType: 'group' | 'business',
    id: string,
    field: 'memberCount' | 'perMemberAmount' | 'manualAmount',
    rawValue: string
  ) => {
    const cleanVal = parseEodWholeNumber(rawValue);
    const nextGroup =
      loanType === 'group'
        ? groupInsuranceTiers.map((row) => (row.id === id ? { ...row, [field]: cleanVal } : row))
        : groupInsuranceTiers;
    const nextBiz =
      loanType === 'business'
        ? businessInsuranceTiers.map((row) => (row.id === id ? { ...row, [field]: cleanVal } : row))
        : businessInsuranceTiers;
    if (loanType === 'group') setGroupInsuranceTiers(nextGroup);
    else setBusinessInsuranceTiers(nextBiz);

    const calc = computeMultiTierInsuranceTotal(nextGroup, nextBiz);
    setInsuranceDocFeesTotal(calc.totalInsurance);
    if (calc.totalMembers > 0) {
      setMembersLoanCount(calc.totalMembers);
    }
  };

  const handleCompleteEod = () => {
    if (!ensureSequentialEodDate(eodDate)) return;
    if (!eodStarted) {
      setFeedbackBanner({ type: 'error', text: 'Please click "Start EOD" in Step 1 first.' });
      return;
    }
    if (!bmName.trim() || !bmId.trim()) {
      setFeedbackBanner({ type: 'error', text: 'Enter BM Name and BM ID before closing EOD.' });
      return;
    }
    if (!denominationConfirmed) {
      setFeedbackBanner({
        type: 'error',
        text: 'Please confirm physical note denominations in Step 5 before closing EOD.',
      });
      return;
    }
    if (attendanceSummary.hasPendingCheckouts && !attendanceFollowUpAcknowledged) {
      setFeedbackBanner({
        type: 'error',
        text: 'One or more staff members have not checked out. Follow up or acknowledge the attendance alert bar before completing EOD closure.',
      });
      return;
    }

    const completed = buildCurrentRecordDraft('COMPLETED');
    setSavedRegisters(getStoredBmEodRegisters(isAdminView ? adminBranchFilter : selectedBranchId));
    setRegisterStatus('COMPLETED');
    setClosedAt(completed.closedAt);

    const todayYmd = getTodayStr();
    const nextDt = new Date(`${eodDate}T00:00:00`);
    let advancedToPendingNextDay = false;
    if (!Number.isNaN(nextDt.getTime())) {
      nextDt.setDate(nextDt.getDate() + 1);
      const nextYmd = `${nextDt.getFullYear()}-${String(nextDt.getMonth() + 1).padStart(2, '0')}-${String(nextDt.getDate()).padStart(2, '0')}`;
      if (nextYmd <= todayYmd) {
        hasManuallySelectedDateRef.current = false;
        setEodDate(nextYmd);
        advancedToPendingNextDay = true;
      }
    }

    setFeedbackBanner({
      type: 'success',
      text: advancedToPendingNextDay
        ? `EOD Closure Completed for ${completed.dateDisplay} (${completed.dayOfWeek}) • Next pending EOD date is now active.`
        : `EOD Closure Completed for ${completed.dateDisplay} (${completed.dayOfWeek}) • Today's EOD is sealed.`,
    });
  };

  const handlePreviewPdf = async (record?: BMEodRegisterRecord) => {
    const target =
      record ||
      ({
        id: registerId,
        eodDate,
        dateDisplay,
        dayOfWeek,
        status: registerStatus,
        startedAt: startedAt || new Date().toISOString(),
        closedAt,
        bmName,
        bmId,
        bmManagerName,
        branchId: selectedBranch?.id || selectedBranchId,
        branchName: resolvedBranchName,
        disbursedLoansCount,
        membersLoanCount,
        loanAmountDistributed,
        insuranceDocFeePerMember,
        insuranceDocFeesTotal,
        expectedCollectionAmount,
        collectedAmount,
        arrearAmount: computedArrear,
        previousDayOpeningBalance: tally.previousDayOpeningBalance,
        totalIncomingCash: tally.totalIncomingCash,
        totalAvailableCash: tally.totalAvailableCash,
        netExpectedClosingCash: tally.netExpectedClosingCash,
        physicalCashTotal: tally.physicalCashTotal,
        variance: tally.variance,
        tallyStatus: tally.tallyStatus,
        denominations,
        denominationConfirmed,
        pendingCheckoutNames: attendanceSummary.pendingCheckoutStaff.map(
          (s) => `${s.employeeName} (${s.employeeId})`
        ),
        pendingCheckoutCount: attendanceSummary.pendingCheckoutCount,
        attendanceFollowUpAcknowledged,
        notes,
        updatedAt: new Date().toISOString(),
      } satisfies BMEodRegisterRecord);

    const url = await generateReportPDFBlobUrl(buildEodPdfOptions(target));
    setPdfPreviewUrl(url);
    setPdfPreviewTitle(`BM EOD Register — ${target.dateDisplay}`);
  };

  const handleDownloadPdf = async (record?: BMEodRegisterRecord) => {
    const target =
      record ||
      ({
        id: registerId,
        eodDate,
        dateDisplay,
        dayOfWeek,
        status: registerStatus,
        startedAt: startedAt || new Date().toISOString(),
        closedAt,
        bmName,
        bmId,
        bmManagerName,
        branchId: selectedBranch?.id || selectedBranchId,
        branchName: resolvedBranchName,
        disbursedLoansCount,
        membersLoanCount,
        loanAmountDistributed,
        insuranceDocFeePerMember,
        insuranceDocFeesTotal,
        expectedCollectionAmount,
        collectedAmount,
        arrearAmount: computedArrear,
        previousDayOpeningBalance: tally.previousDayOpeningBalance,
        totalIncomingCash: tally.totalIncomingCash,
        totalAvailableCash: tally.totalAvailableCash,
        netExpectedClosingCash: tally.netExpectedClosingCash,
        physicalCashTotal: tally.physicalCashTotal,
        variance: tally.variance,
        tallyStatus: tally.tallyStatus,
        denominations,
        denominationConfirmed,
        pendingCheckoutNames: attendanceSummary.pendingCheckoutStaff.map(
          (s) => `${s.employeeName} (${s.employeeId})`
        ),
        pendingCheckoutCount: attendanceSummary.pendingCheckoutCount,
        attendanceFollowUpAcknowledged,
        notes,
        updatedAt: new Date().toISOString(),
      } satisfies BMEodRegisterRecord);

    await generateReportPDF(buildEodPdfOptions(target));
  };

  const isCompleted = registerStatus === 'COMPLETED';

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Executive Navy & Gold Header */}
      <div className="rounded-2xl bg-[#0B1F3A] text-white p-5 sm:p-6 shadow-md border border-[#D4AF37]/25">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/30 text-[#E5C158] text-[11px] font-bold uppercase tracking-wider">
              <ClipboardCheck className="w-3.5 h-3.5" />
              {isAdminView
                ? 'Super Admin • Final Branch EOD & Daily Collections'
                : 'Branch Manager • EOD Register & Cash Settlement'}
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
              End-of-Day Branch Operations & Vault Tally
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              Verify Group Loan disbursements, Insurance & Doc fees, daily collections vs arrears, currency denominations, and staff check-out compliance.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1 bg-white/10 p-1 rounded-xl border border-white/15">
              {isAdminView ? (
                <>
                  <button
                    type="button"
                    onClick={() => setActiveView('archive')}
                    className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      activeView === 'archive'
                        ? 'bg-[#D4AF37] text-[#0B1F3A] shadow-sm'
                        : 'text-slate-200 hover:text-white'
                    }`}
                  >
                    <History className="w-3.5 h-3.5" />
                    Final EOD &amp; Collections ({savedRegisters.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveView('register')}
                    className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      activeView === 'register'
                        ? 'bg-[#D4AF37] text-[#0B1F3A] shadow-sm'
                        : 'text-slate-200 hover:text-white'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    BM Entry Register
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setActiveView('register')}
                    className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      activeView === 'register'
                        ? 'bg-[#D4AF37] text-[#0B1F3A] shadow-sm'
                        : 'text-slate-200 hover:text-white'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    EOD Entry Register
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveView('archive')}
                    className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      activeView === 'archive'
                        ? 'bg-[#D4AF37] text-[#0B1F3A] shadow-sm'
                        : 'text-slate-200 hover:text-white'
                    }`}
                  >
                    <History className="w-3.5 h-3.5" />
                    EOD Archive ({savedRegisters.length})
                  </button>
                </>
              )}
            </div>

            {eodStarted && (
              <>
                <button
                  type="button"
                  onClick={() => handlePreviewPdf()}
                  className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold border border-white/15 flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5 text-[#D4AF37]" />
                  Preview PDF
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadPdf()}
                  className="px-3.5 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#0B1F3A] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download EOD PDF
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedbackBanner && (
        <div
          className={`rounded-xl px-4 py-3 border text-xs sm:text-sm font-medium flex items-center justify-between gap-3 ${
            feedbackBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : feedbackBanner.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedbackBanner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            ) : feedbackBanner.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
            ) : (
              <Calendar className="w-4 h-4 shrink-0 text-amber-600" />
            )}
            <span>{feedbackBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            className="text-current/70 hover:text-current cursor-pointer p-1"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {activeView === 'archive' ? (
        <div className="space-y-5">
          {/* Admin Final Consolidated Daily Collection & EOD Closure Board */}
          {isAdminView && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-bold text-[#0B1F3A]">
                      Admin Final Branch EOD &amp; Daily Collection Summary
                    </h2>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-extrabold text-emerald-700 uppercase">
                      {consolidatedBoard.totals.closedCount}/{consolidatedBoard.totals.totalBranches} Branches Closed
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Live pushed Branch Manager EOD closures, Daily Closings, Daily Collections, Arrears, and Vault Cash balances for {consolidatedBoard.dateDisplay} ({consolidatedBoard.dayOfWeek}).
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
                    <Building2 className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <select
                      value={adminBranchFilter}
                      onChange={(e) => setAdminBranchFilter(e.target.value)}
                      className="text-xs font-bold bg-transparent text-[#0B1F3A] focus:outline-none cursor-pointer"
                    >
                      <option value="all">All Branches (Consolidated)</option>
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} ({b.code})
                        </option>
                      ))}
                    </select>
                  </div>

                  <input
                    type="date"
                    value={eodDate}
                    onChange={(e) => setEodDate(e.target.value)}
                    className="text-xs font-bold border border-slate-200 rounded-xl px-3 py-2 bg-white text-[#0B1F3A]"
                  />

                  <button
                    type="button"
                    onClick={handleAdminSyncNow}
                    disabled={isSyncingCloud}
                    className="px-3.5 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#16345C] text-[#D4AF37] text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSyncingCloud ? 'animate-spin' : ''}`} />
                    {isSyncingCloud ? 'Syncing...' : 'Sync Final Data'}
                  </button>
                </div>
              </div>

              {/* Consolidated KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-5 bg-slate-50/70 border-b border-slate-100">
                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                    Daily Collections Closed
                  </div>
                  <div className="text-xl font-extrabold text-emerald-700 mt-1 tabular-nums">
                    {fmtINR(consolidatedBoard.totals.dailyCollectionAmount)}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                    {consolidatedBoard.totals.collectionsCount} receipts • Cash {fmtINR(consolidatedBoard.totals.cashCollections)} / UPI {fmtINR(consolidatedBoard.totals.digitalCollections)}
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                    Arrears / Pending Balance
                  </div>
                  <div className="text-xl font-extrabold text-amber-700 mt-1 tabular-nums">
                    {fmtINR(consolidatedBoard.totals.arrearAmount)}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                    Expected Target: {fmtINR(consolidatedBoard.totals.expectedCollectionAmount)}
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                    Loans Disbursed &amp; Ins/Doc Fees
                  </div>
                  <div className="text-xl font-extrabold text-[#0B1F3A] mt-1 tabular-nums">
                    {fmtINR(consolidatedBoard.totals.loanAmountDistributed)}
                  </div>
                  <div className="text-[11px] text-emerald-700 font-semibold mt-0.5 tabular-nums">
                    +{fmtINR(consolidatedBoard.totals.insuranceDocFeesTotal)} Fees • {consolidatedBoard.totals.disbursedLoansCount} Loans
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                    Physical Vault Cash (Pushed)
                  </div>
                  <div className="text-xl font-extrabold text-[#0B1F3A] mt-1 tabular-nums">
                    {fmtINR(consolidatedBoard.totals.physicalCashTotal)}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                    Expected Net Closing: {fmtINR(consolidatedBoard.totals.netExpectedClosingCash)}
                  </div>
                </div>
              </div>

              {/* Branch-by-Branch Final Daily Collection & EOD Push Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      <th className="py-3 px-4">Branch &amp; BM Identity</th>
                      <th className="py-3 px-4 text-right">Daily Collection</th>
                      <th className="py-3 px-4 text-right">Arrears / Pending</th>
                      <th className="py-3 px-4 text-right">Disbursed / Ins Fee</th>
                      <th className="py-3 px-4 text-right">Physical Vault Cash</th>
                      <th className="py-3 px-4 text-center">Final Closure Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {consolidatedBoard.rows.map((row) => (
                      <tr key={row.branchId} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-[#0B1F3A]">
                            {row.branchName}{' '}
                            <span className="text-[10.5px] font-mono text-slate-500">({row.branchCode})</span>
                          </div>
                          <div className="text-[11px] text-slate-500">
                            BM: {row.bmName} {row.bmId && row.bmId !== '—' ? `(${row.bmId})` : ''}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right tabular-nums">
                          <div className="font-extrabold text-emerald-700">{fmtINR(row.dailyCollectionAmount)}</div>
                          <div className="text-[10.5px] text-slate-500">
                            {row.collectionsCount} txns • Cash {fmtINR(row.cashCollections)}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right tabular-nums">
                          <div className="font-bold text-amber-700">{fmtINR(row.arrearAmount)}</div>
                          <div className="text-[10.5px] text-slate-500">
                            Exp: {fmtINR(row.expectedCollectionAmount)}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right tabular-nums">
                          <div className="font-bold text-[#0B1F3A]">{fmtINR(row.loanAmountDistributed)}</div>
                          <div className="text-[10.5px] text-emerald-700">
                            +{fmtINR(row.insuranceDocFeesTotal)} Fees ({row.membersLoanCount} members)
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right tabular-nums">
                          <div className="font-extrabold text-[#0B1F3A]">
                            {row.bmEodRecord ? fmtINR(row.physicalCashTotal) : '—'}
                          </div>
                          <div className="text-[10.5px] text-slate-500">
                            {row.bmEodRecord
                              ? `${row.tallyStatus}${row.variance !== 0 ? ` (${row.variance > 0 ? '+' : '-'}${fmtINR(Math.abs(row.variance))})` : ''}`
                              : `Net Exp: ${fmtINR(row.netExpectedClosingCash)}`}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10.5px] font-bold ${
                              row.bmEodStatus === 'EOD_CLOSED'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : row.bmEodStatus === 'DAILY_CLOSED'
                                ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                : row.bmEodStatus === 'DRAFT_EOD'
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : 'bg-slate-100 text-slate-600 border border-slate-200'
                            }`}
                          >
                            {row.bmEodStatus === 'EOD_CLOSED'
                              ? 'BM EOD CLOSED'
                              : row.bmEodStatus === 'DAILY_CLOSED'
                              ? 'DAILY CLOSED'
                              : row.bmEodStatus === 'DRAFT_EOD'
                              ? 'EOD DRAFT'
                              : 'PENDING PUSH'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedBranchId(row.branchId);
                                setActiveView('register');
                              }}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 font-semibold cursor-pointer"
                            >
                              {row.bmEodRecord ? 'Open Register' : 'Inspect'}
                            </button>
                            {row.bmEodRecord && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handlePreviewPdf(row.bmEodRecord)}
                                  className="p-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
                                  title="Preview PDF"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDownloadPdf(row.bmEodRecord)}
                                  className="p-1.5 rounded-lg bg-[#0B1F3A] text-white hover:bg-[#16345C] cursor-pointer"
                                  title="Download PDF"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Pushed BM EOD Archive Registers */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#0B1F3A]">Closed & Draft BM EOD Archive</h2>
                <p className="text-xs text-slate-500">
                  Historical daily Branch Manager EOD cash settlements, arrears & denomination registers.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-slate-400" />
                {isAdminView ? (
                  <select
                    value={adminBranchFilter}
                    onChange={(e) => setAdminBranchFilter(e.target.value)}
                    className="text-xs font-semibold border border-slate-200 rounded-lg px-3 py-2 bg-slate-50 text-[#0B1F3A]"
                  >
                    <option value="all">All Branches</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.code})
                      </option>
                    ))}
                  </select>
                ) : hasBranchSwitchAccess ? (
                  <select
                    value={selectedBranchId}
                    onChange={(e) => setSelectedBranchId(e.target.value)}
                    className="text-xs font-semibold border border-slate-200 rounded-lg px-3 py-2 bg-slate-50 text-[#0B1F3A]"
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.code})
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 text-xs font-bold text-[#0B1F3A] border border-slate-200">
                    {resolvedBranchName}
                  </div>
                )}
              </div>
            </div>

          {savedRegisters.length === 0 ? (
            <div className="py-16 px-4 text-center">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
                <History className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-[#0B1F3A]">No EOD Registers Archived Yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Start and complete today&apos;s EOD in the Entry Register tab to store an immutable record here.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    <th className="py-3 px-4">Date & Day</th>
                    <th className="py-3 px-4">BM & Manager</th>
                    <th className="py-3 px-4 text-right">Disbursed / Ins Fee</th>
                    <th className="py-3 px-4 text-right">Collection / Arrears</th>
                    <th className="py-3 px-4 text-right">Physical Cash</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {savedRegisters.map((rec) => (
                    <tr key={rec.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-[#0B1F3A]">{rec.dateDisplay}</div>
                        <div className="text-[11px] text-slate-500">
                          {rec.dayOfWeek} • {rec.branchName}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-800">
                          {rec.bmName} ({rec.bmId})
                        </div>
                        <div className="text-[11px] text-slate-500">Mgr: {rec.bmManagerName}</div>
                      </td>
                      <td className="py-3.5 px-4 text-right tabular-nums">
                        <div className="font-bold text-slate-800">{fmtINR(rec.loanAmountDistributed)}</div>
                        <div className="text-[11px] text-emerald-700">
                          +{fmtINR(rec.insuranceDocFeesTotal)} Fee ({rec.membersLoanCount} members)
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right tabular-nums">
                        <div className="font-bold text-[#0B1F3A]">{fmtINR(rec.collectedAmount)}</div>
                        <div className="text-[11px] text-amber-700">
                          Arrear: {fmtINR(rec.arrearAmount)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right tabular-nums">
                        <div className="font-bold text-emerald-700">{fmtINR(rec.physicalCashTotal)}</div>
                        <div
                          className={`text-[11px] font-semibold ${
                            rec.tallyStatus === 'BALANCED'
                              ? 'text-emerald-600'
                              : rec.tallyStatus === 'SHORTAGE'
                              ? 'text-red-600'
                              : 'text-amber-600'
                          }`}
                        >
                          {rec.tallyStatus}{' '}
                          {rec.variance !== 0
                            ? `(${rec.variance > 0 ? '+' : '-'}${fmtINR(Math.abs(rec.variance))})`
                            : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                            rec.status === 'COMPLETED'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-amber-50 text-amber-700 border border-amber-200'
                          }`}
                        >
                          {rec.status === 'COMPLETED' ? 'EOD CLOSED' : 'DRAFT'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedBranchId(rec.branchId);
                              setEodDate(rec.eodDate);
                              setActiveView('register');
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 font-semibold cursor-pointer"
                          >
                            Open
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePreviewPdf(rec)}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
                            title="Preview PDF"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadPdf(rec)}
                            className="p-1.5 rounded-lg bg-[#0B1F3A] text-white hover:bg-[#16345C] cursor-pointer"
                            title="Download PDF"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Step 1: BM Identity + Start EOD & Date ("Golden View") */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-lg bg-[#0B1F3A] text-[#D4AF37] text-xs font-extrabold flex items-center justify-center">
                  1
                </span>
                <div>
                  <h2 className="text-base font-bold text-[#0B1F3A]">
                    BM Identity &amp; Start EOD Date
                  </h2>
                  <p className="text-xs text-slate-500">
                    Confirm Branch Manager credentials and tap Start EOD to reveal the Golden View register.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {hasBranchSwitchAccess ? (
                  <select
                    value={selectedBranch?.id || selectedBranchId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      const chosen = branches.find((b) => b.id === nextId);
                      setSelectedBranchId(nextId);
                      if (!isAdminView) {
                        hasManuallySelectedDateRef.current = false;
                        setEodDate(getNextPendingBmEodDate(nextId));
                      }
                      switchActiveBranch(nextId, chosen?.name);
                    }}
                    className="text-xs font-semibold border border-slate-200 rounded-xl px-3 py-2 bg-slate-50 text-[#0B1F3A]"
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.code})
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 text-xs font-bold text-[#0B1F3A] border border-slate-200">
                    <Building2 className="w-3.5 h-3.5 text-[#D4AF37]" />
                    {resolvedBranchName}
                  </div>
                )}

                <input
                  type="date"
                  value={eodDate}
                  max={isAdminView ? undefined : nextPendingEodDate || getTodayStr()}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    if (!nextVal) return;
                    if (!ensureSequentialEodDate(nextVal)) return;
                    hasManuallySelectedDateRef.current = true;
                    setEodDate(nextVal);
                  }}
                  className="text-xs font-semibold border border-slate-200 rounded-xl px-3 py-2 bg-white text-[#0B1F3A]"
                />

                <button
                  type="button"
                  onClick={() => loadForBranchAndDate(selectedBranchId, eodDate, true)}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-[#0B1F3A] flex items-center gap-1.5 cursor-pointer"
                  title="Pull latest loans, collections, fees & attendance"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Sync Live
                </button>
              </div>
            </div>

            {/* BM Identity Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  BM Name *
                </label>
                <input
                  type="text"
                  value={bmName}
                  onChange={(e) => setBmName(e.target.value)}
                  placeholder="Enter BM Name"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-[#0B1F3A] focus:outline-none focus:border-[#0B1F3A]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  BM ID *
                </label>
                <input
                  type="text"
                  value={bmId}
                  onChange={(e) => setBmId(e.target.value)}
                  placeholder="e.g. EMP-BM-002"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-[#0B1F3A] focus:outline-none focus:border-[#0B1F3A]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  BM Manager Name *
                </label>
                <input
                  type="text"
                  value={bmManagerName}
                  onChange={(e) => setBmManagerName(e.target.value)}
                  placeholder="Branch Manager Full Name"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-[#0B1F3A] focus:outline-none focus:border-[#0B1F3A]"
                />
              </div>
            </div>

            {/* Start EOD CTA OR Golden View Active Date Banner */}
            {!eodStarted ? (
              <div className="rounded-2xl border-2 border-dashed border-[#D4AF37]/50 bg-[#FFFDF5] p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="space-y-1 text-center sm:text-left">
                  <div className="text-sm font-bold text-[#0B1F3A]">
                    Ready to Start End-of-Day Settlement for {dateDisplay} ({dayOfWeek})
                  </div>
                  <p className="text-xs text-slate-600">
                    Tapping Start EOD activates the Golden View date strip and loads today&apos;s Group Loans, Insurance/Doc Fees, Collections &amp; Staff Check-Outs.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleStartEod}
                  className="px-6 py-3 rounded-xl bg-[#D4AF37] hover:bg-[#C39B28] text-[#0B1F3A] font-extrabold text-sm shadow-sm flex items-center gap-2 transition-all cursor-pointer shrink-0"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Start EOD ({eodDate})
                </button>
              </div>
            ) : (
              /* Golden View Active Date & Day Banner */
              <div className="rounded-2xl bg-gradient-to-r from-[#0B1F3A] via-[#132E52] to-[#0B1F3A] p-4 sm:p-5 border border-[#D4AF37]/40 text-white flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-sm">
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-[#D4AF37]/20 border border-[#D4AF37]/40 flex flex-col items-center justify-center shrink-0">
                    <Calendar className="w-5 h-5 text-[#E5C158]" />
                  </div>
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-widest text-[#E5C158]">
                      Golden View • Active EOD Date &amp; Day
                    </div>
                    <div className="text-lg sm:text-xl font-extrabold tracking-tight text-white">
                      {dateDisplay} &bull; {dayOfWeek}
                    </div>
                    <div className="text-[11px] text-slate-300 mt-0.5">
                      Ref: <span className="font-mono text-white">{registerId}</span> &bull; Started{' '}
                      {startedAt
                        ? new Date(startedAt).toLocaleTimeString('en-IN', {
                            hour: '2-digit',
                            minute: '2-digit',
                            hour12: true,
                          })
                        : 'Just now'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <span
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-extrabold ${
                      isCompleted
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                        : 'bg-[#D4AF37]/20 text-[#E5C158] border border-[#D4AF37]/40'
                    }`}
                  >
                    {isCompleted ? <Lock className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                    {isCompleted ? 'EOD CLOSED & LOCKED' : 'EOD IN PROGRESS'}
                  </span>
                </div>
              </div>
            )}
          </div>

          {eodStarted && (
            <>
              {/* Step 2 & Step 3 Grid */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                {/* Step 2: Group Loans & Insurance / Doc Fee */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 flex flex-col justify-between space-y-4">
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
                      <div className="flex items-center gap-2.5">
                        <span className="w-7 h-7 rounded-lg bg-[#0B1F3A] text-[#D4AF37] text-xs font-extrabold flex items-center justify-center">
                          2
                        </span>
                        <div>
                          <h2 className="text-base font-bold text-[#0B1F3A]">
                            Group Loans &amp; Insurance / Doc Fee
                          </h2>
                          <p className="text-xs text-slate-500">
                            Disbursed loans &amp; per-member document/insurance fee accounting
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => navigate('/approvals?tab=groups')}
                        className="px-3.5 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#16345C] text-[#E5C158] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm"
                      >
                        Group Loan &rarr; Create New Group
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                          Loans Disbursed Count
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          placeholder=""
                          value={disbursedLoansCount === 0 ? '' : disbursedLoansCount}
                          onChange={(e) =>
                            setDisbursedLoansCount(parseEodWholeNumber(e.target.value))
                          }
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-bold text-[#0B1F3A] tabular-nums focus:outline-none focus:border-[#D4AF37]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                          Members Loan Count
                        </label>
                        <div className="relative">
                          <Users className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                          <input
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            placeholder=""
                            value={membersLoanCount === 0 ? '' : membersLoanCount}
                            onChange={(e) => {
                              setMembersLoanCount(parseEodWholeNumber(e.target.value));
                            }}
                            className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm font-bold text-[#0B1F3A] tabular-nums focus:outline-none focus:border-[#D4AF37]"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                          Ins / Doc Fee Per Person (₹)
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          placeholder=""
                          value={insuranceDocFeePerMember === 0 ? '' : insuranceDocFeePerMember}
                          onChange={(e) =>
                            setInsuranceDocFeePerMember(parseEodWholeNumber(e.target.value))
                          }
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-bold text-[#0B1F3A] tabular-nums focus:outline-none focus:border-[#D4AF37]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                          Loan Amount Distributed (Manual Entry ₹)
                        </label>
                        <div className="relative">
                          <IndianRupee className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                          <input
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            placeholder=""
                            value={loanAmountDistributed === 0 ? '' : loanAmountDistributed}
                            onChange={(e) =>
                              setLoanAmountDistributed(parseEodWholeNumber(e.target.value))
                            }
                            className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm font-bold text-[#0B1F3A] tabular-nums bg-slate-50/50 focus:outline-none focus:border-[#D4AF37]"
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                            Insurance &amp; Doc Fees Total (EOD Auto-Sum ₹)
                          </label>
                          <button
                            type="button"
                            disabled={isAdminView}
                            onClick={() => setInsuranceDocFeesTotal(multiTierTotals.totalInsurance)}
                            className="text-[11px] font-bold text-[#0B1F3A] hover:underline cursor-pointer disabled:opacity-50"
                          >
                            Sync Tier Sum ({fmtINR(multiTierTotals.totalInsurance)})
                          </button>
                        </div>
                        <div className="relative">
                          <IndianRupee className="w-4 h-4 text-emerald-600 absolute left-3 top-3" />
                          <input
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            placeholder=""
                            disabled={isAdminView}
                            value={insuranceDocFeesTotal === 0 ? '' : insuranceDocFeesTotal}
                            onChange={(e) =>
                              setInsuranceDocFeesTotal(parseEodWholeNumber(e.target.value))
                            }
                            className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-emerald-200 text-sm font-bold text-emerald-800 tabular-nums bg-emerald-50/40 focus:outline-none focus:border-emerald-500"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Multi-Tier Insurance Slots (5 Group Loans + 3 Business Loans) */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-extrabold uppercase tracking-wider text-[#0B1F3A]">
                            Multi-Tier Insurance / Doc Fee Slots
                          </div>
                          <p className="text-[11px] text-slate-500">
                            Enter Members, Per-Member Fee &amp; Manual Insurance per loan tier (defaults to 0 if none disbursed)
                          </p>
                        </div>
                        <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-extrabold tabular-nums">
                          Combined Total: {fmtINR(multiTierTotals.totalInsurance)}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                        {(
                          [
                            {
                              title: 'Group Loans (5 Slots)',
                              loanType: 'group' as const,
                              tiers: groupInsuranceTiers,
                              cardTotal: multiTierTotals.groupTotal,
                              showLegend: false,
                            },
                            {
                              title: 'Business Loans (3 Slots)',
                              loanType: 'business' as const,
                              tiers: businessInsuranceTiers,
                              cardTotal: multiTierTotals.businessTotal,
                              showLegend: true,
                            },
                          ] as const
                        ).map((section) => (
                          <div key={section.loanType} className="rounded-xl bg-white border border-slate-200 p-3 space-y-2">
                            <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#0B1F3A] border-b border-slate-100 pb-1.5">
                              <span>{section.title}</span>
                              <span className="text-emerald-700 tabular-nums">
                                {fmtINR(section.cardTotal)}
                              </span>
                            </div>
                            {section.tiers.map((tier) => {
                              const manualAmt = Number(tier.manualAmount || 0);
                              const sub = tier.memberCount * tier.perMemberAmount + manualAmt;
                              return (
                                <div
                                  key={tier.id}
                                  className="grid grid-cols-[minmax(84px,1.15fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(48px,auto)] items-center gap-1.5 text-xs"
                                >
                                  <span className="font-bold text-[#0B1F3A]">{tier.label}</span>
                                  {(
                                    [
                                      {
                                        field: 'memberCount' as const,
                                        value: tier.memberCount,
                                        label: `${tier.label} members`,
                                        title: 'Members',
                                      },
                                      {
                                        field: 'perMemberAmount' as const,
                                        value: tier.perMemberAmount,
                                        label: `${tier.label} fee per member`,
                                        title: 'Fee / Member (₹)',
                                      },
                                      {
                                        field: 'manualAmount' as const,
                                        value: manualAmt,
                                        label: `${tier.label} manual insurance amount`,
                                        title: 'Manual Insurance Amount (₹)',
                                      },
                                    ] as const
                                  ).map((col) => (
                                    <input
                                      key={col.field}
                                      type="text"
                                      inputMode="numeric"
                                      pattern="[0-9]*"
                                      disabled={isAdminView}
                                      aria-label={col.label}
                                      title={col.title}
                                      placeholder=""
                                      value={col.value === 0 ? '' : col.value}
                                      onChange={(e) =>
                                        handleUpdateInsuranceTier(section.loanType, tier.id, col.field, e.target.value)
                                      }
                                      className="px-2 py-2 rounded-lg border border-slate-200 text-center text-sm font-bold text-[#0B1F3A] tabular-nums focus:outline-none focus:border-[#D4AF37]"
                                    />
                                  ))}
                                  <span className="text-right font-extrabold text-emerald-700 tabular-nums text-[11px]">
                                    {fmtINR(sub)}
                                  </span>
                                </div>
                              );
                            })}
                            {section.showLegend && (
                              <div className="pt-2 text-[10px] text-slate-500">
                                Columns: <strong className="text-[#0B1F3A]">Slot | Members | Fee / Member (₹) | Manual Ins (₹) | Subtotal</strong>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Outgoing vs Incoming Strip */}
                  <div className="grid grid-cols-2 gap-3 pt-2">
                    <div className="rounded-xl bg-rose-50 border border-rose-200 p-3">
                      <div className="text-[11px] font-bold uppercase text-rose-700">
                        Total Outgoing (Disbursed)
                      </div>
                      <div className="text-lg font-extrabold text-rose-900 tabular-nums mt-0.5">
                        {fmtINR(loanAmountDistributed)}
                      </div>
                      <div className="text-[11px] text-rose-700/80">
                        {disbursedLoansCount} Loans &bull; {membersLoanCount} Members
                      </div>
                    </div>
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3">
                      <div className="text-[11px] font-bold uppercase text-emerald-700">
                        Insurance &amp; Doc Fee Collected
                      </div>
                      <div className="text-lg font-extrabold text-emerald-900 tabular-nums mt-0.5">
                        {fmtINR(insuranceDocFeesTotal)}
                      </div>
                      <div className="text-[11px] text-emerald-700/80">
                        Added to today&apos;s incoming cash
                      </div>
                    </div>
                  </div>
                </div>

                {/* Step 3: Collection & Arrears */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 flex flex-col justify-between space-y-4">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
                      <div className="flex items-center gap-2.5">
                        <span className="w-7 h-7 rounded-lg bg-[#0B1F3A] text-[#D4AF37] text-xs font-extrabold flex items-center justify-center">
                          3
                        </span>
                        <div>
                          <h2 className="text-base font-bold text-[#0B1F3A]">
                            Collection &amp; Arrear Tracking
                          </h2>
                          <p className="text-xs text-slate-500">
                            Compare Expected Collection vs Collected Amount &amp; Pending Arrears
                          </p>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-slate-100 text-[#0B1F3A] text-xs font-extrabold tabular-nums">
                        {recoveryPercent}% Collected
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                          Expected Collection (₹)
                        </label>
                        <div className="relative">
                          <IndianRupee className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                          <input
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            placeholder=""
                            value={expectedCollectionAmount === 0 ? '' : expectedCollectionAmount}
                            onChange={(e) => {
                              setExpectedCollectionAmount(parseEodWholeNumber(e.target.value));
                              setArrearAmountOverride(null);
                            }}
                            className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm font-bold text-[#0B1F3A] tabular-nums focus:outline-none focus:border-[#D4AF37]"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                          Collected Amount (₹)
                        </label>
                        <div className="relative">
                          <IndianRupee className="w-4 h-4 text-emerald-600 absolute left-3 top-3" />
                          <input
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            placeholder=""
                            value={collectedAmount === 0 ? '' : collectedAmount}
                            onChange={(e) => {
                              setCollectedAmount(parseEodWholeNumber(e.target.value));
                              setArrearAmountOverride(null);
                            }}
                            className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50/40 text-sm font-bold text-emerald-800 tabular-nums focus:outline-none focus:border-emerald-500"
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-[11px] font-bold uppercase tracking-wider text-amber-700">
                            Arrear Amount (₹)
                          </label>
                          {arrearAmountOverride !== null && (
                            <button
                              type="button"
                              onClick={() => setArrearAmountOverride(null)}
                              className="text-[11px] font-bold text-[#0B1F3A] hover:underline cursor-pointer"
                            >
                              Auto
                            </button>
                          )}
                        </div>
                        <div className="relative">
                          <IndianRupee className="w-4 h-4 text-amber-600 absolute left-3 top-3" />
                          <input
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            placeholder=""
                            value={computedArrear === 0 ? '' : computedArrear}
                            onChange={(e) =>
                              setArrearAmountOverride(parseEodWholeNumber(e.target.value))
                            }
                            className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-amber-300 bg-amber-50/50 text-sm font-bold text-amber-900 tabular-nums focus:outline-none focus:border-amber-500"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Visual Recovery Progress */}
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2">
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span className="text-slate-600">Daily Collection Efficiency</span>
                        <span className="text-[#0B1F3A] tabular-nums">
                          {fmtINR(collectedAmount)} / {fmtINR(expectedCollectionAmount)}
                        </span>
                      </div>
                      <div className="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#0B1F3A] to-[#D4AF37] transition-all duration-300"
                          style={{ width: `${recoveryPercent}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Collection vs Arrear Summary Bar */}
                  <div className="grid grid-cols-2 gap-3 pt-2">
                    <div className="rounded-xl bg-[#0B1F3A]/5 border border-[#0B1F3A]/15 p-3">
                      <div className="text-[11px] font-bold uppercase text-slate-600">
                        Total Today&apos;s Incoming Cash
                      </div>
                      <div className="text-lg font-extrabold text-[#0B1F3A] tabular-nums mt-0.5">
                        {fmtINR(tally.totalIncomingCash)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Collection + Ins/Doc Fees
                      </div>
                    </div>
                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-3">
                      <div className="text-[11px] font-bold uppercase text-amber-800">
                        Pending / Arrear Balance
                      </div>
                      <div className="text-lg font-extrabold text-amber-900 tabular-nums mt-0.5">
                        {fmtINR(computedArrear)}
                      </div>
                      <div className="text-[11px] text-amber-700/90">
                        Carried to pending follow-up
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Step 4 & Step 5 Grid */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                {/* Step 4: Total Cash & Tally (Auto-Calculation) */}
                <div className="xl:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
                    <div className="flex items-center gap-2.5">
                      <span className="w-7 h-7 rounded-lg bg-[#0B1F3A] text-[#D4AF37] text-xs font-extrabold flex items-center justify-center">
                        4
                      </span>
                      <div>
                        <h2 className="text-base font-bold text-[#0B1F3A]">
                          Total Cash &amp; Tally
                        </h2>
                        <p className="text-xs text-slate-500">
                          Previous balance + today cash &minus; disbursements
                        </p>
                      </div>
                    </div>

                    <span
                      className={`px-3 py-1 rounded-full text-xs font-extrabold border ${
                        tally.tallyStatus === 'BALANCED'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : tally.tallyStatus === 'EXCESS'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-red-50 text-red-700 border-red-200'
                      }`}
                    >
                      {tally.tallyStatus}
                      {tally.variance !== 0
                        ? ` ${tally.variance > 0 ? '+' : '-'}${fmtINR(Math.abs(tally.variance))}`
                        : ' ₹0'}
                    </span>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                      Previous Day Closing Balance (Opening Cash ₹)
                    </label>
                    <div className="relative">
                      <Wallet className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        placeholder=""
                        value={previousDayOpeningBalance === 0 ? '' : previousDayOpeningBalance}
                        onChange={(e) =>
                          setPreviousDayOpeningBalance(parseEodWholeNumber(e.target.value))
                        }
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm font-bold text-[#0B1F3A] tabular-nums focus:outline-none focus:border-[#D4AF37]"
                      />
                    </div>
                  </div>

                  {/* Waterfall Ledger */}
                  <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 text-xs overflow-hidden">
                    <div className="flex items-center justify-between px-3.5 py-2.5 bg-slate-50/70">
                      <span className="font-medium text-slate-600">Previous Day Opening Cash</span>
                      <span className="font-bold text-slate-800 tabular-nums">
                        {fmtINR(tally.previousDayOpeningBalance)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-3.5 py-2.5">
                      <span className="font-medium text-slate-600">+ Today&apos;s Collection Amount</span>
                      <span className="font-bold text-emerald-700 tabular-nums">
                        +{fmtINR(tally.collectedAmount)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-3.5 py-2.5">
                      <span className="font-medium text-slate-600">+ Insurance &amp; Doc Fees</span>
                      <span className="font-bold text-emerald-700 tabular-nums">
                        +{fmtINR(tally.insuranceDocFeesTotal)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-3.5 py-2.5 bg-slate-50">
                      <span className="font-bold text-[#0B1F3A]">= Total Available Cash</span>
                      <span className="font-extrabold text-[#0B1F3A] tabular-nums">
                        {fmtINR(tally.totalAvailableCash)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-3.5 py-2.5">
                      <span className="font-medium text-rose-700">&minus; Loans Disbursed Today</span>
                      <span className="font-bold text-rose-700 tabular-nums">
                        &minus;{fmtINR(tally.loanAmountDistributed)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-3.5 py-3 bg-[#0B1F3A] text-white">
                      <span className="font-bold text-[#E5C158]">Net Expected Closing Cash</span>
                      <span className="text-base font-extrabold tabular-nums">
                        {fmtINR(tally.netExpectedClosingCash)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-3.5 py-3 bg-emerald-50">
                      <span className="font-bold text-emerald-900">Physical Denomination Cash</span>
                      <span className="text-base font-extrabold text-emerald-800 tabular-nums">
                        {fmtINR(tally.physicalCashTotal)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Step 5: Denominations Entry & Confirmation */}
                <div className="xl:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
                    <div className="flex items-center gap-2.5">
                      <span className="w-7 h-7 rounded-lg bg-[#0B1F3A] text-[#D4AF37] text-xs font-extrabold flex items-center justify-center">
                        5
                      </span>
                      <div>
                        <h2 className="text-base font-bold text-[#0B1F3A]">
                          Physical Currency Denominations
                        </h2>
                        <p className="text-xs text-slate-500">
                          Enter ₹500, ₹200, ₹100, ₹50, ₹20, ₹10 note counts &amp; coins, then confirm total
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleMatchExpectedCash}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-[#0B1F3A] cursor-pointer"
                    >
                      Auto-Match Expected Cash
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {DENOM_NOTES.map((note) => {
                      const count = denominations[note.key] || 0;
                      const subtotal = count * note.value;
                      return (
                        <div
                          key={note.key}
                          className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50"
                        >
                          <div className="flex items-center gap-2 min-w-[78px]">
                            <Banknote className="w-4 h-4 text-[#0B1F3A]" />
                            <span className="text-sm font-extrabold text-[#0B1F3A]">{note.label}</span>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleDenomChange(note.key, count - 1)}
                              className="w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                              aria-label={`Decrease ${note.label} count`}
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <input
                              type="text"
                              inputMode="numeric"
                              pattern="[0-9]*"
                              placeholder=""
                              value={count === 0 ? '' : count}
                              onChange={(e) => handleDenomChange(note.key, parseEodWholeNumber(e.target.value))}
                              className="w-20 text-center py-1.5 rounded-lg border border-slate-200 bg-white text-sm font-bold text-[#0B1F3A] tabular-nums focus:outline-none focus:border-[#D4AF37]"
                            />
                            <button
                              type="button"
                              onClick={() => handleDenomChange(note.key, count + 1)}
                              className="w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                              aria-label={`Increase ${note.label} count`}
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="text-right min-w-[80px] text-xs font-bold text-slate-700 tabular-nums">
                            {fmtINR(subtotal)}
                          </div>
                        </div>
                      );
                    })}

                    {/* Coins Input */}
                    <div className="sm:col-span-2 flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50">
                      <span className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        Loose Coins Total (₹1 / ₹2 / ₹5 / ₹10)
                      </span>
                      <div className="relative w-44">
                        <IndianRupee className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          placeholder=""
                          value={!denominations.coins ? '' : denominations.coins}
                          onChange={(e) => handleDenomChange('coins', parseEodWholeNumber(e.target.value))}
                          className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-bold text-[#0B1F3A] text-right tabular-nums focus:outline-none focus:border-[#D4AF37]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Confirm Physical Cash Footer */}
                  <div className="rounded-xl bg-[#0B1F3A]/5 border border-[#0B1F3A]/15 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Confirmed Physical Cash in Safe
                      </div>
                      <div className="text-2xl font-extrabold text-[#0B1F3A] tabular-nums">
                        {fmtINR(physicalCashTotal)}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setDenominationConfirmed((prev) => !prev)}
                      className={`px-4 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-2 transition-all cursor-pointer ${
                        denominationConfirmed
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'bg-[#D4AF37] hover:bg-[#C39B28] text-[#0B1F3A]'
                      }`}
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {denominationConfirmed
                        ? 'Denomination Total Confirmed'
                        : 'Confirm Denomination Total'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Step 6: Attendance Check-Out Alert Bar & Final EOD Closure */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
                  <div className="flex items-center gap-2.5">
                    <span className="w-7 h-7 rounded-lg bg-[#0B1F3A] text-[#D4AF37] text-xs font-extrabold flex items-center justify-center">
                      6
                    </span>
                    <div>
                      <h2 className="text-base font-bold text-[#0B1F3A]">
                        Staff Attendance Check-Out Alert &amp; EOD Closure
                      </h2>
                      <p className="text-xs text-slate-500">
                        Verify all punched-in branch employees have checked out before completing final EOD lock
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleRefreshAttendance}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-[#0B1F3A] flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Refresh Check-Outs
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/attendance')}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-[#0B1F3A] flex items-center gap-1.5 cursor-pointer"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      Open Attendance
                    </button>
                  </div>
                </div>

                {/* RED Highlight Bar if any staff has NOT checked out */}
                {attendanceSummary.hasPendingCheckouts ? (
                  <div className="rounded-2xl border-2 border-red-500 bg-red-50 p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div className="flex items-center gap-2.5 text-red-900">
                        <div className="w-9 h-9 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0">
                          <ShieldAlert className="w-5 h-5" />
                        </div>
                        <div>
                          <div className="text-sm font-extrabold text-red-900">
                            ATTENDANCE ALERT: {attendanceSummary.pendingCheckoutCount} Staff Member(s) Yet to Check Out!
                          </div>
                          <div className="text-xs text-red-800">
                            Follow up and ensure employees check out before final EOD closure.
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate('/attendance')}
                        className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 self-start sm:self-center"
                      >
                        Go to Attendance Follow-Up
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {attendanceSummary.pendingCheckoutStaff.map((emp) => (
                        <div
                          key={emp.employeeId}
                          className="rounded-xl bg-white border border-red-300 px-3 py-2.5 flex items-center justify-between gap-2"
                        >
                          <div>
                            <div className="text-xs font-extrabold text-red-950">
                              {emp.employeeName}
                            </div>
                            <div className="text-[11px] text-red-700">
                              {emp.employeeId} &bull; {emp.role}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Checked in: {emp.checkInTime || 'Present'}
                            </div>
                          </div>
                          <span className="px-2 py-1 rounded-lg bg-red-100 text-red-800 text-[10px] font-extrabold uppercase">
                            No Check-Out
                          </span>
                        </div>
                      ))}
                    </div>

                    <label className="flex items-center gap-2.5 pt-1 text-xs font-bold text-red-950 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={attendanceFollowUpAcknowledged}
                        onChange={(e) => setAttendanceFollowUpAcknowledged(e.target.checked)}
                        className="w-4 h-4 accent-red-600 rounded"
                      />
                      <span>
                        I have followed up with the pending staff listed above and confirm EOD closure with attendance exception noted.
                      </span>
                    </label>
                  </div>
                ) : (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 text-emerald-900">
                      <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
                      <div className="text-xs sm:text-sm font-bold">
                        Attendance Check-Out Clear: {attendanceSummary.checkedOutCount} of{' '}
                        {attendanceSummary.checkedInCount} punched-in branch staff checked out cleanly.
                      </div>
                    </div>
                    <span className="text-xs font-bold text-emerald-700">
                      Total Branch Staff: {attendanceSummary.totalBranchStaff}
                    </span>
                  </div>
                )}

                {/* Next Business Day Collection Sheet Opening Check (visible after EOD closure) */}
                {isCompleted && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3.5 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-emerald-900">
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                        <span className="text-xs sm:text-sm font-extrabold">
                          Next-Day Collection Sheet Status: OPEN ({nextDaySheetStatus.nextBusinessWeekday}, {nextDaySheetStatus.nextBusinessDateDisplay})
                        </span>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold uppercase tracking-wider">
                        Verified Ready
                      </span>
                    </div>
                    <p className="text-xs text-emerald-900/90 font-medium">{nextDaySheetStatus.message}</p>
                    {nextDaySheetStatus.scheduledGroupNames.length > 0 && (
                      <div className="text-[11px] font-semibold text-emerald-800">
                        Scheduled Groups: {nextDaySheetStatus.scheduledGroupNames.join(', ')}
                      </div>
                    )}
                  </div>
                )}

                {/* Remarks & Complete EOD Action Footer */}
                <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pt-2">
                  <div className="flex-1">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                      BM Closing Remarks / Vault Notes (Optional)
                    </label>
                    <input
                      type="text"
                      disabled={isAdminView}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="e.g. Tallied branch safe cash & reviewed pending group arrears"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-[#0B1F3A] disabled:bg-slate-50"
                    />
                  </div>

                  {isAdminView ? (
                    <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 border border-slate-300 text-xs font-bold text-[#0B1F3A] shrink-0">
                      <ShieldCheck className="w-4 h-4 text-[#D4AF37]" />
                      <span>Admin Verification View (Read-Only — BM Closes EOD)</span>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      <button
                        type="button"
                        onClick={handleSaveDraft}
                        className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-[#0B1F3A] cursor-pointer"
                      >
                        Save EOD Draft
                      </button>

                      <button
                        type="button"
                        onClick={handleCompleteEod}
                        disabled={!canCompleteEod}
                        className={`px-6 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold flex items-center gap-2 transition-all ${
                          canCompleteEod
                            ? 'bg-[#0B1F3A] hover:bg-[#16345C] text-[#D4AF37] shadow-md cursor-pointer'
                            : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                        }`}
                      >
                        <Lock className="w-4 h-4" />
                        {isCompleted ? 'Update Closed EOD' : 'Complete & Close EOD'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* PDF Preview Modal */}
      {pdfPreviewUrl && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-5xl h-[88vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200">
            <div className="px-5 py-3.5 bg-[#0B1F3A] text-white flex items-center justify-between">
              <div className="text-sm font-bold">{pdfPreviewTitle}</div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadPdf()}
                  className="px-3 py-1.5 rounded-lg bg-[#D4AF37] text-[#0B1F3A] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(pdfPreviewUrl);
                    setPdfPreviewUrl(null);
                  }}
                  className="p-1.5 rounded-lg hover:bg-white/10 text-white cursor-pointer"
                  aria-label="Close PDF preview"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <iframe
              src={pdfPreviewUrl}
              title={pdfPreviewTitle}
              className="w-full flex-1 border-0"
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default BranchManagerEODRegister;
