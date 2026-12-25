// ──────────────────────────────────────────────────
// Golden Leaf Finance — Live Branch Dashboard Metrics Builder
// Aggregates real-time Collection Today, Pending Loans, Disbursed Loans,
// Branch Attendance, Customer Count & CRO Performance for a single branch
// directly from authoritative live services (monitoring, credit, business, gold, attendance).
// ──────────────────────────────────────────────────

import type {
  BranchAgentPerformance,
  BranchAttendanceRecord,
  BranchDisbursedLoan,
  BranchPendingLoan,
  DetailedBranch,
} from '../services/branchService';
import { getPendingBranchCheckoutsForDate } from '../services/bmEodRegisterService';
import { getAttendanceRecords } from '../services/attendanceGateService';
import { businessLoanService } from '../services/businessLoanService';
import { creditManagerService, matchBranchId } from '../services/creditManagerService';
import { getTodayCollectionStats, getInitialTodayCollectionStats } from '../services/dashboardService';
import { goldLoanService } from '../services/goldLoanService';
import { getAllGPSRecords, getTodayStr } from '../services/gpsAttendanceService';
import {
  getBranchAssignableEmployees,
  getBranchCollectionGroups,
  getMonitoredCollections,
  getMonitoredCustomers,
  getMonitoredLoans,
} from '../services/monitoringDataService';
import { normalizeCollectionDateToYmd } from '../services/reportsDataService';

export interface LiveBranchDashboardMetrics {
  todayCollection: number;
  pendingDueAmount: number;
  pendingLoansCount: number;
  totalPendingAmount: number;
  totalLoanApplications: number;
  disbursedCount: number;
  totalDisbursedAmount: number;
  presentEmployees: number;
  totalEmployees: number;
  attendanceRate: number;
  totalCustomers: number;
  agentPerformanceList: BranchAgentPerformance[];
  totalAgentCollected: number;
  pendingLoansList: BranchPendingLoan[];
  disbursedLoansList: BranchDisbursedLoan[];
  attendanceRecords: BranchAttendanceRecord[];
}

function matchesTargetBranch(
  branch: Pick<DetailedBranch, 'id' | 'code' | 'name'>,
  candidateId?: string | null,
  candidateName?: string | null
): boolean {
  const tokens = [candidateId, candidateName]
    .map((v) => String(v || '').trim())
    .filter(Boolean);
  if (tokens.length === 0) return false;
  return tokens.some(
    (tok) =>
      matchBranchId(tok, branch.id) ||
      (branch.code ? matchBranchId(tok, branch.code) : false) ||
      matchBranchId(tok, branch.name)
  );
}

/**
 * Synchronously computes real-time branch KPIs & CRO performance breakdown
 * from live client-side stores and synced cloud caches.
 */
export function computeLiveBranchDashboardMetrics(
  branch: DetailedBranch,
  todayYmd: string = getTodayStr()
): LiveBranchDashboardMetrics {
  const collectionStats = getInitialTodayCollectionStats(branch.id);
  const allCollections = getMonitoredCollections(null, 'all').filter(
    (c) => c && matchesTargetBranch(branch, c.branchId, c.branchName)
  );
  const fallbackTodayCollected = allCollections
    .filter((c) => {
      const ymd = normalizeCollectionDateToYmd(c.date) || (c.date === 'Today' ? todayYmd : '');
      const st = String(c.status || '').toLowerCase();
      return ymd === todayYmd && st !== 'advance' && (Number(c.collectedAmount) || 0) > 0;
    })
    .reduce((sum, c) => sum + (Number(c.collectedAmount) || 0), 0);
  const todayCollection =
    collectionStats.collectedAmount > 0 ? collectionStats.collectedAmount : fallbackTodayCollected;

  // 2. Pending Loans (Group applications + Business + Gold awaiting approval/disbursal)
  const pendingGroupApps = creditManagerService.getApplicants().filter((app) => {
    if (!app || !matchesTargetBranch(branch, app.branchId, (app as any).branchName)) return false;
    const statusLower = String(app.status || '').toLowerCase();
    const bmStatus = String(app.branchManagerApprovalStatus || '').toLowerCase();
    const finalStatus = String(app.finalApprovalStatus || '').toLowerCase();
    if (statusLower === 'rejected' || statusLower === 'disbursed' || statusLower === 'closed') {
      return false;
    }
    return finalStatus !== 'approved' && bmStatus !== 'sanctioned' ? true : statusLower !== 'final approved';
  });
  const pendingBizLoans = businessLoanService.getLoans().filter(
    (l) =>
      l &&
      matchesTargetBranch(branch, l.branchId, l.branchName) &&
      (l.status === 'SUBMITTED_BY_CRO' ||
        l.status === 'RETURNED_TO_CRO' ||
        l.status === 'BRANCH_VERIFIED')
  );
  const pendingGoldLoans = goldLoanService.getLoans().filter(
    (l) =>
      l &&
      matchesTargetBranch(branch, l.branchId, l.branchName) &&
      (l.status === 'APPRAISED_AWAITING_VAULT' ||
        l.status === 'BM_APPROVED_PENDING_ADMIN' ||
        l.status === 'ADMIN_APPROVED_PENDING_BM_FINAL')
  );
  const pendingLoansCount =
    pendingGroupApps.length + pendingBizLoans.length + pendingGoldLoans.length;
  const totalPendingAmount =
    pendingGroupApps.reduce((s, a) => s + (Number(a.recommendedAmount ?? a.loanAmount) || 0), 0) +
    pendingBizLoans.reduce((s, l) => s + (Number(l.sanctionedAmount || l.requestedAmount) || 0), 0) +
    pendingGoldLoans.reduce((s, l) => s + (Number(l.sanctionedLoanAmount || l.maxEligibleLoanAmount) || 0), 0);

  // 3. Disbursed Loans (Monitored Loans + Active/Redeemed Gold Loans not already mirrored)
  const branchMonitoredLoans = getMonitoredLoans(null).filter(
    (l) =>
      l &&
      matchesTargetBranch(branch, l.branchId, l.branchName) &&
      (l.status === 'Active' || l.status === 'Disbursed' || l.status === 'Closed')
  );
  const monitoredIds = new Set(branchMonitoredLoans.map((l) => l.id.toLowerCase()));
  const disbursedBizOnly = businessLoanService.getLoans().filter(
    (l) =>
      l &&
      matchesTargetBranch(branch, l.branchId, l.branchName) &&
      (l.status === 'ACTIVE_COLLECTING' ||
        l.status === 'PRE_CLOSURE_REQUESTED' ||
        l.status === 'CLOSED_NOC_ISSUED') &&
      !monitoredIds.has(l.id.toLowerCase())
  );
  const disbursedGoldOnly = goldLoanService.getLoans().filter(
    (l) =>
      l &&
      matchesTargetBranch(branch, l.branchId, l.branchName) &&
      (l.status === 'ACTIVE_IN_VAULT' || l.status === 'REDEEMED_PACKET_RELEASED') &&
      !monitoredIds.has(l.id.toLowerCase())
  );
  const disbursedCount =
    branchMonitoredLoans.length + disbursedBizOnly.length + disbursedGoldOnly.length;
  const totalDisbursedAmount =
    branchMonitoredLoans.reduce((s, l) => s + (Number(l.principalAmount) || 0), 0) +
    disbursedBizOnly.reduce((s, l) => s + (Number(l.sanctionedAmount) || 0), 0) +
    disbursedGoldOnly.reduce((s, l) => s + (Number(l.sanctionedLoanAmount) || 0), 0);

  // 4. Branch Staff Attendance (GPS + Gate Check-ins vs Active Branch Staff)
  const attendanceSummary = getPendingBranchCheckoutsForDate(branch.id, todayYmd);
  const totalEmployees = attendanceSummary.totalBranchStaff;
  const presentEmployees = attendanceSummary.checkedInCount;
  const attendanceRate =
    totalEmployees > 0 ? Math.round((presentEmployees / totalEmployees) * 100) : 0;

  // 5. Branch Customers Count
  const totalCustomers = getMonitoredCustomers(null).filter((c) =>
    c && matchesTargetBranch(branch, c.branchId, c.branchName)
  ).length;

  // 6. CRO Performance (Today's collections aggregated per Field Officer + assigned branch CROs)
  const branchGroups = getBranchCollectionGroups(branch.id);
  const branchCROs = getBranchAssignableEmployees(branch.id, { includeAllBranchCROs: false }).filter(
    (emp) => {
      const r = String(emp.role || '').toLowerCase();
      return (
        r.includes('cro') ||
        r.includes('collection') ||
        r.includes('relationship') ||
        r.includes('field')
      );
    }
  );

  const croMap = new Map<
    string,
    {
      agentId: string;
      agentName: string;
      routes: Set<string>;
      targetAmount: number;
      collectedAmount: number;
      collectionsCount: number;
      hasCheckedInToday: boolean;
    }
  >();

  const checkedInNameSet = new Set(
    attendanceSummary.allStaffStatuses
      .filter((s) => s.hasCheckedIn)
      .map((s) => s.employeeName.trim().toLowerCase())
  );

  for (const emp of branchCROs) {
    const key = emp.name.trim().toLowerCase();
    const assignedGroups = branchGroups
      .filter(
        (g) =>
          (g.assignedEmployeeId && emp.id && g.assignedEmployeeId === emp.id) ||
          (g.assignedEmployeeName && g.assignedEmployeeName.trim().toLowerCase() === key)
      )
      .map((g) => g.name || g.id);
    croMap.set(key, {
      agentId: emp.employeeDocId || emp.id || emp.name,
      agentName: emp.name,
      routes: new Set(assignedGroups),
      targetAmount: 0,
      collectedAmount: 0,
      collectionsCount: 0,
      hasCheckedInToday: checkedInNameSet.has(key),
    });
  }

  for (const c of allCollections) {
    const ymd = normalizeCollectionDateToYmd(c.date) || (c.date === 'Today' ? todayYmd : '');
    const st = String(c.status || '').toLowerCase();
    const paid = Number(c.collectedAmount) || 0;
    const due = Number(c.dueAmount ?? c.expectedAmount ?? 0);
    if (ymd !== todayYmd) continue;

    const rawAgentName = String(c.agentName || 'Field Officer').trim() || 'Field Officer';
    const key = rawAgentName.toLowerCase();
    const existing = croMap.get(key) || {
      agentId: c.agentId || rawAgentName,
      agentName: rawAgentName,
      routes: new Set<string>(),
      targetAmount: 0,
      collectedAmount: 0,
      collectionsCount: 0,
      hasCheckedInToday: checkedInNameSet.has(key) || paid > 0,
    };

    const routeLabel = c.groupName || c.areaRoute || c.area;
    if (routeLabel) existing.routes.add(routeLabel);
    existing.targetAmount += Math.max(due, paid);
    if (st !== 'advance' && paid > 0) {
      existing.collectedAmount += paid;
      existing.collectionsCount += 1;
    }
    croMap.set(key, existing);
  }

  const agentPerformanceList: BranchAgentPerformance[] = Array.from(croMap.values())
    .sort((a, b) => {
      if (b.collectedAmount !== a.collectedAmount) return b.collectedAmount - a.collectedAmount;
      if (b.collectionsCount !== a.collectionsCount) return b.collectionsCount - a.collectionsCount;
      return a.agentName.localeCompare(b.agentName);
    })
    .map((entry) => {
      const efficiency =
        entry.targetAmount > 0
          ? Math.min(100, Math.round((entry.collectedAmount / entry.targetAmount) * 100))
          : entry.collectedAmount > 0
          ? 100
          : 0;
      return {
        agentId: entry.agentId,
        agentName: entry.agentName,
        centerOrRoute:
          entry.routes.size > 0
            ? Array.from(entry.routes).join(', ')
            : 'Assigned Branch Route',
        targetAmount: entry.targetAmount,
        collectedAmount: entry.collectedAmount,
        collectionsCount: entry.collectionsCount,
        efficiencyPercentage: efficiency,
        status:
          entry.collectionsCount > 0 || entry.hasCheckedInToday ? 'Active' : 'Pending',
      };
    });

  const totalAgentCollected = agentPerformanceList.reduce(
    (sum, a) => sum + (Number(a.collectedAmount) || 0),
    0
  );

  const pendingDueAmount = collectionStats.pendingAmount;
  const totalLoanApplications =
    creditManagerService
      .getApplicants()
      .filter((app) => app && matchesTargetBranch(branch, app.branchId, (app as any).branchName))
      .length +
    businessLoanService
      .getLoans()
      .filter((l) => l && matchesTargetBranch(branch, l.branchId, l.branchName)).length +
    goldLoanService
      .getLoans()
      .filter((l) => l && matchesTargetBranch(branch, l.branchId, l.branchName)).length;

  const pendingLoansList: BranchPendingLoan[] = [
    ...pendingGroupApps.map((a) => ({
      loanId: a.id,
      customerName: a.customerName || 'Applicant',
      groupName: a.groupName || a.centerName || 'Group Loan',
      amount: Number(a.recommendedAmount ?? a.loanAmount) || 0,
      appliedDate: a.customerVerifiedAt || a.history?.[0]?.date || todayYmd,
      stage: (a.kycStatus === 'Pending'
        ? 'KYC Verification'
        : a.recommendationStatus === 'Pending'
        ? 'Credit Appraisal'
        : 'Manager Review') as BranchPendingLoan['stage'],
    })),
    ...pendingBizLoans.map((l) => ({
      loanId: l.id,
      customerName: l.customerName || 'Applicant',
      groupName: l.businessName || 'Business Loan',
      amount: Number(l.sanctionedAmount || l.requestedAmount) || 0,
      appliedDate: String(l.createdAt || todayYmd).slice(0, 10),
      stage: (l.status === 'SUBMITTED_BY_CRO'
        ? 'Credit Appraisal'
        : l.status === 'RETURNED_TO_CRO'
        ? 'Field Inspection'
        : 'Manager Review') as BranchPendingLoan['stage'],
    })),
    ...pendingGoldLoans.map((l) => ({
      loanId: l.id,
      customerName: l.customerName || 'Applicant',
      groupName: 'Gold Loan Vault',
      amount: Number(l.sanctionedLoanAmount || l.maxEligibleLoanAmount) || 0,
      appliedDate: String(l.createdAt || todayYmd).slice(0, 10),
      stage: 'Manager Review' as const,
    })),
  ];

  const disbursedLoansList: BranchDisbursedLoan[] = [
    ...branchMonitoredLoans.map((l) => ({
      loanId: l.id,
      customerName: l.customerName || 'Borrower',
      product: l.planName || 'Group Loan',
      sanctionedAmount: Number(l.principalAmount) || 0,
      disbursedDate: l.startDate || todayYmd,
      mode: 'NEFT / Direct Bank' as const,
    })),
    ...disbursedBizOnly.map((l) => ({
      loanId: l.id,
      customerName: l.customerName || 'Borrower',
      product: 'Business Loan',
      sanctionedAmount: Number(l.sanctionedAmount) || 0,
      disbursedDate: String(l.disbursedAt || l.updatedAt || todayYmd).slice(0, 10),
      mode: (String(l.disbursementMode || '').toUpperCase() === 'IMPS'
        ? 'IMPS'
        : 'NEFT / Direct Bank') as BranchDisbursedLoan['mode'],
    })),
    ...disbursedGoldOnly.map((l) => ({
      loanId: l.id,
      customerName: l.customerName || 'Borrower',
      product: 'Gold Loan',
      sanctionedAmount: Number(l.sanctionedLoanAmount) || 0,
      disbursedDate: String(l.updatedAt || todayYmd).slice(0, 10),
      mode: 'NEFT / Direct Bank' as const,
    })),
  ];

  const gpsToday = getAllGPSRecords().filter(
    (r) => (normalizeCollectionDateToYmd(r.date) || r.date) === todayYmd
  );
  const gateToday = getAttendanceRecords().filter(
    (r) => (normalizeCollectionDateToYmd(r.date) || r.date) === todayYmd
  );

  const attendanceRecords: BranchAttendanceRecord[] = attendanceSummary.allStaffStatuses.map((s) => {
    const gps = gpsToday.find(
      (g) =>
        (g.employeeId && g.employeeId.toLowerCase() === s.employeeId.toLowerCase()) ||
        (g.employeeName && g.employeeName.toLowerCase() === s.employeeName.toLowerCase())
    );
    const gate = gateToday.find(
      (g) =>
        (g.user_id && g.user_id.toLowerCase() === s.employeeId.toLowerCase()) ||
        (g.userName && g.userName.toLowerCase() === s.employeeName.toLowerCase())
    );
    return {
      id: `${s.employeeId}-${todayYmd}`,
      employeeId: s.employeeId,
      employeeName: s.employeeName,
      role: s.role,
      loginTime: s.checkInTime || '—',
      logoutTime: s.checkOutTime || '—',
      gpsLocation: {
        lat: gps?.punchInGPS?.lat || 0,
        lng: gps?.punchInGPS?.lng || 0,
        address:
          gps?.punchInGPS?.address ||
          (gate?.branchName ? `${gate.branchName} Check-In` : branch.name),
        withinGeofence: Boolean(gps?.punchInGPS),
      },
      selfieVerified: Boolean(gps?.punchInSelfie || gate),
      status: !s.hasCheckedIn
        ? 'Absent'
        : String(s.attendanceStatus || '').toLowerCase() === 'late'
        ? 'Late'
        : 'Present',
    };
  });

  return {
    todayCollection,
    pendingDueAmount,
    pendingLoansCount,
    totalPendingAmount,
    totalLoanApplications,
    disbursedCount,
    totalDisbursedAmount,
    presentEmployees,
    totalEmployees,
    attendanceRate,
    totalCustomers,
    agentPerformanceList,
    totalAgentCollected,
    pendingLoansList,
    disbursedLoansList,
    attendanceRecords,
  };
}

export { getTodayCollectionStats };
