// Unit tests for Branch Manager 6-Step EOD Register & Cash Tally Engine

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildBalancedDenominations,
  computeArrearAmount,
  computeBmEodCashTally,
  computeBmEodLiveSnapshot,
  EMPTY_BM_DENOMINATIONS,
  getAdminConsolidatedEodBoard,
  getPendingBranchCheckoutsForDate,
  getPreviousDayClosingBalance,
  getStoredBmEodRegisters,
  saveBmEodRegister,
} from '../src/services/bmEodRegisterService';
import { calculatePhysicalCashTotal } from '../src/services/eodService';
import type { LoanDisbursementTransaction } from '../src/services/monitoringDataService';
import type { GPSAttendanceRecord } from '../src/services/gpsAttendanceService';
import type { PDFEmployee } from '../src/utils/employeeDirectoryMerge';
import type { DetailedBranch } from '../src/services/branchService';

// Polyfill minimal localStorage for Node execution
function installMockStorage(): void {
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };
}

function runTests(): void {
  installMockStorage();
  let passed = 0;

  // Test 1: Arrear calculation (₹1,00,000 expected - ₹95,000 collected = ₹5,000 arrear)
  {
    assert.equal(computeArrearAmount(100000, 95000), 5000);
    assert.equal(computeArrearAmount(100000, 99000), 1000);
    assert.equal(computeArrearAmount(100000, 105000), 0);
    passed++;
  }

  // Test 2: Cash tally calculation combining opening + collection + insurance fees - disbursed loans
  {
    const balanced = computeBmEodCashTally({
      previousDayOpeningBalance: 15000,
      collectedAmount: 95000,
      insuranceDocFeesTotal: 2500,
      loanAmountDistributed: 50000,
      physicalCashTotal: 62500, // 15000 + 95000 + 2500 - 50000
    });
    assert.equal(balanced.totalIncomingCash, 97500);
    assert.equal(balanced.totalAvailableCash, 112500);
    assert.equal(balanced.netExpectedClosingCash, 62500);
    assert.equal(balanced.variance, 0);
    assert.equal(balanced.tallyStatus, 'BALANCED');

    const shortage = computeBmEodCashTally({
      previousDayOpeningBalance: 15000,
      collectedAmount: 95000,
      insuranceDocFeesTotal: 2500,
      loanAmountDistributed: 50000,
      physicalCashTotal: 60000,
    });
    assert.equal(shortage.variance, -2500);
    assert.equal(shortage.tallyStatus, 'SHORTAGE');

    const excess = computeBmEodCashTally({
      previousDayOpeningBalance: 15000,
      collectedAmount: 95000,
      insuranceDocFeesTotal: 2500,
      loanAmountDistributed: 50000,
      physicalCashTotal: 63000,
    });
    assert.equal(excess.variance, 500);
    assert.equal(excess.tallyStatus, 'EXCESS');
    passed++;
  }

  // Test 3: Physical denomination breakdown & auto-match builder
  {
    const denoms = {
      ...EMPTY_BM_DENOMINATIONS,
      notes500: 100, // 50,000
      notes200: 60, // 12,000
      notes100: 5, // 500
    };
    assert.equal(calculatePhysicalCashTotal(denoms), 62500);

    const matched = buildBalancedDenominations(62780);
    assert.equal(calculatePhysicalCashTotal(matched), 62780);
    assert.equal(matched.notes500, 125);
    assert.equal(matched.notes200, 1);
    assert.equal(matched.notes50, 1);
    assert.equal(matched.notes20, 1);
    assert.equal(matched.notes10, 1);
    passed++;
  }

  // Test 4: Attendance check-out detection flags staff without punchOutTime (Red alert trigger)
  {
    const branchStaff: PDFEmployee[] = [
      {
        id: 'EMP-001',
        employeeDocId: 'EMP-001',
        name: 'Saravanan K',
        role: 'collection_agent',
        branchId: 'BR-002',
        status: 'active',
        phone: '9876543210',
        createdAt: '2025-01-01T00:00:00.000Z',
        updatedAt: '2025-01-01T00:00:00.000Z',
      },
      {
        id: 'EMP-002',
        employeeDocId: 'EMP-002',
        name: 'Karthik M',
        role: 'credit_manager',
        branchId: 'BR-002',
        status: 'active',
        phone: '9876543211',
        createdAt: '2025-01-01T00:00:00.000Z',
        updatedAt: '2025-01-01T00:00:00.000Z',
      },
    ];

    const gpsRecords: GPSAttendanceRecord[] = [
      {
        id: 'att-1',
        employeeId: 'EMP-001',
        employeeName: 'Saravanan K',
        role: 'collection_agent',
        branchId: 'BR-002',
        branchName: 'GOBI MAIN BRANCH',
        date: '2026-12-13',
        punchInTime: '2026-12-13T09:05:00.000Z',
        customTime: '09:05 AM',
        punchInGPS: { lat: 11.45, lng: 77.44, address: 'Gobi', accuracy: 10 },
        punchInSelfie: '',
        punchInWithinGeofence: true,
        status: 'present',
        updatedAt: '2026-12-13T09:05:00.000Z',
        // No punchOutTime -> should appear in red checkout alert!
      },
      {
        id: 'att-2',
        employeeId: 'EMP-002',
        employeeName: 'Karthik M',
        role: 'credit_manager',
        branchId: 'BR-002',
        branchName: 'GOBI MAIN BRANCH',
        date: '2026-12-13',
        punchInTime: '2026-12-13T09:00:00.000Z',
        customTime: '09:00 AM',
        punchOutTime: '2026-12-13T18:15:00.000Z',
        punchInGPS: { lat: 11.45, lng: 77.44, address: 'Gobi', accuracy: 10 },
        punchInSelfie: '',
        punchInWithinGeofence: true,
        status: 'present',
        updatedAt: '2026-12-13T18:15:00.000Z',
      },
    ];

    const summary = getPendingBranchCheckoutsForDate('BR-002', '2026-12-13', {
      branchStaff,
      gpsRecords,
      gateRecords: [],
    });

    assert.equal(summary.hasPendingCheckouts, true);
    assert.equal(summary.checkedInCount, 2);
    assert.equal(summary.checkedOutCount, 1);
    assert.equal(summary.pendingCheckoutCount, 1);
    assert.equal(summary.pendingCheckoutStaff[0].employeeName, 'Saravanan K');

    // Once Saravanan punches out, alert clears
    gpsRecords[0].punchOutTime = '2026-12-13T18:30:00.000Z';
    const cleared = getPendingBranchCheckoutsForDate('BR-002', '2026-12-13', {
      branchStaff,
      gpsRecords,
      gateRecords: [],
    });
    assert.equal(cleared.hasPendingCheckouts, false);
    assert.equal(cleared.pendingCheckoutCount, 0);
    passed++;
  }

  // Test 5: Live snapshot counts Group Loans disbursed & unique members, plus EOD persistence & Previous Day carry-forward
  {
    const branches: DetailedBranch[] = [
      {
        id: 'BR-002',
        code: 'GL-BR-002',
        name: 'GOBI MAIN BRANCH',
        manager: 'Murugan S',
        city: 'Erode',
        state: 'Tamil Nadu',
        address: 'Gobi',
        phone: '9999999999',
        email: 'gobi@goldenleaf.in',
        status: 'active',
        openingDate: '2024-01-01',
      } as unknown as DetailedBranch,
    ];

    // Save Dec 12 completed EOD so Dec 13 carries forward ₹18,000 opening cash
    saveBmEodRegister({
      id: 'BM-EOD-20261212-BR-002',
      eodDate: '2026-12-12',
      dateDisplay: '12 December 2026',
      dayOfWeek: 'Saturday',
      status: 'COMPLETED',
      startedAt: '2026-12-12T17:30:00.000Z',
      bmName: 'Loki',
      bmId: 'BM-002',
      bmManagerName: 'Murugan S',
      branchId: 'BR-002',
      branchName: 'GOBI MAIN BRANCH',
      disbursedLoansCount: 1,
      membersLoanCount: 5,
      loanAmountDistributed: 50000,
      insuranceDocFeePerMember: 250,
      insuranceDocFeesTotal: 1250,
      expectedCollectionAmount: 50000,
      collectedAmount: 50000,
      previousDayOpeningBalance: 16750,
      denominations: buildBalancedDenominations(18000),
      denominationConfirmed: true,
      pendingCheckoutNames: [],
      pendingCheckoutCount: 0,
      attendanceFollowUpAcknowledged: true,
    });

    assert.equal(getPreviousDayClosingBalance('BR-002', '2026-12-13'), 18000);

    const txns: LoanDisbursementTransaction[] = [
      {
        id: 'TXN-1',
        loanCategory: 'Group Loan',
        applicationId: 'APP-1',
        applicationNumber: 'GL-101',
        customerId: 'CUST-1',
        customerName: 'Member One',
        branchId: 'BR-002',
        branchName: 'GOBI MAIN BRANCH',
        repaymentFrequency: 'Weekly',
        principalAmount: 25000,
        netDisbursedAmount: 24750,
        installmentAmount: 1400,
        tenorUnits: 20,
        utrNumber: 'UTR1',
        disbursementMode: 'Cash Counter',
        approvedByAdmin: 'Admin',
        status: 'Disbursed',
        disbursedAt: '2026-12-13',
      },
      {
        id: 'TXN-2',
        loanCategory: 'Group Loan',
        applicationId: 'APP-2',
        applicationNumber: 'GL-102',
        customerId: 'CUST-2',
        customerName: 'Member Two',
        branchId: 'BR-002',
        branchName: 'GOBI MAIN BRANCH',
        repaymentFrequency: 'Weekly',
        principalAmount: 35000,
        netDisbursedAmount: 34750,
        installmentAmount: 1950,
        tenorUnits: 20,
        utrNumber: 'UTR2',
        disbursementMode: 'Cash Counter',
        approvedByAdmin: 'Admin',
        status: 'Disbursed',
        disbursedAt: '2026-12-13',
      },
    ];

    const snap = computeBmEodLiveSnapshot('BR-002', '2026-12-13', {
      branches,
      disbursementTxns: txns,
      monitoredLoans: [],
    });

    assert.equal(snap.disbursedLoansCount, 2);
    assert.equal(snap.membersLoanCount, 2);
    assert.equal(snap.loanAmountDistributed, 60000);
    assert.equal(snap.insuranceDocFeesTotal, 500);
    assert.equal(snap.previousDayOpeningBalance, 18000);
    assert.equal(getStoredBmEodRegisters('BR-002').length, 1);
    passed++;
  }

  // Test 6: Verify EODPage.tsx renders BranchManagerEODRegister for branch_manager (removing old CRO Pending Verification view)
  {
    const eodPagePath = path.resolve(
      __dirname,
      '../src/modules/collection/EODPage.tsx'
    );
    const eodPageSource = fs.readFileSync(eodPagePath, 'utf8');
    assert.ok(
      eodPageSource.includes("if (role === 'branch_manager')"),
      'EODPage.tsx must branch specifically on branch_manager role'
    );
    assert.ok(
      eodPageSource.includes('<BranchManagerEODRegister />'),
      'EODPage.tsx must render BranchManagerEODRegister for branch_manager'
    );

    const regPath = path.resolve(
      __dirname,
      '../src/modules/collection/BranchManagerEODRegister.tsx'
    );
    const regSource = fs.readFileSync(regPath, 'utf8');
    assert.ok(
      regSource.includes("navigate('/approvals?tab=groups')"),
      'BranchManagerEODRegister must include Group Loan Create New Group redirect'
    );
    assert.ok(
      regSource.includes('border-red-500 bg-red-50'),
      'BranchManagerEODRegister must include RED Attendance Check-Out Alert Bar'
    );
    assert.ok(
      regSource.includes('Admin Final Branch EOD'),
      'BranchManagerEODRegister must expose Admin consolidated EOD & Daily Collection view'
    );
    assert.ok(
      !regSource.includes('type="number"'),
      'BranchManagerEODRegister must not render browser number spinner arrows inside numeric entry boxes'
    );
    assert.ok(
      regSource.includes('inputMode="numeric"') && regSource.includes('parseEodWholeNumber'),
      'BranchManagerEODRegister must use arrow-free manual numeric entry boxes'
    );

    // Test 7: Admin consolidated board aggregates pushed BM EODs, Daily Closings & Collections across all branches
    const board = getAdminConsolidatedEodBoard('2026-12-12', 'all');
    assert.equal(board.eodDate, '2026-12-12');
    assert.ok(board.pushedRegisters.length >= 1);
    passed++;
  }

  console.log(`ALL ${passed} BM EOD REGISTER TESTS PASSED`);
}

runTests();
