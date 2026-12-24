// Regression tests for Gold Loan & Safe Vault calculation healing, dynamic LTV,
// Redemption settlement sync, Pawn Ticket controls, and PDF generation accuracy.
declare const process: any;
declare const require: any;
declare const __dirname: string;
declare const globalThis: any;

import {
  computeDefaultAccruedInterest,
  computeEffectiveLtvPercent,
  computeGoldLoanTotals,
  normalizeGoldLoanRecord,
} from '../src/utils/goldLoanCalculations';
import { GoldLoanService } from '../src/services/goldLoanService';
import { buildGoldLoanPawnTicketPDFDoc } from '../src/utils/pdfGenerator';
import type { GoldLoanRecord } from '../src/types/goldLoan.types';

const fs = require('fs');
const path = require('path');

let passed = 0;
let failed = 0;

function assert(cond: boolean, name: string) {
  if (cond) {
    console.log(`  ✓ ${name}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${name}`);
    failed++;
  }
}

const sampleCorruptedLoan: any = {
  id: 'GLF-GL-2026-0001',
  branchId: 'BR-01',
  branchName: 'Main Branch',
  status: 'ACTIVE_IN_VAULT',
  createdAt: '17/11/2026, 10:15:00 AM',
  updatedAt: '17/11/2026, 10:15:00 AM',
  customerName: 'MAHALAKSHMI',
  customerMobile: '+91 9095245124',
  customerAddress: 'Gobi, Erode',
  aadhaarNumber: '123456789012',
  panNumber: 'ABCDE1234F',
  nomineeName: 'VISHNU',
  nomineeRelationship: 'Spouse',
  legalOwnershipDeclared: true,
  items: [
    {
      id: 'ITEM-1',
      ornamentType: 'Necklace',
      quantity: '1',
      grossWeightGrams: '70',
      stoneDeductionGrams: '3',
      netWeightGrams: '67',
      caratPurity: '22K',
      ratePerGram: 5850,
      eligibleMarketValue: 391950,
      conditionRemarks: 'Solid hallmark 22K, hook intact',
    },
    {
      id: 'ITEM-2',
      ornamentType: 'Haram',
      quantity: '2',
      grossWeightGrams: '43',
      stoneDeductionGrams: '2.5',
      netWeightGrams: '40.5',
      caratPurity: '22K',
      ratePerGram: 5850,
      eligibleMarketValue: 236925,
      conditionRemarks: 'Good wearable condition',
    },
  ],
  // Corrupted concatenated totals from earlier bug ("70"+"43"=7043, "3"+"2.5"=32.5)
  totalQuantity: 3,
  totalGrossWeightGrams: 7043,
  totalStoneDeductionGrams: 32.5,
  totalNetWeightGrams: 107.5,
  totalAppraisedEligibleValue: 628875,
  maxEligibleLoanAmount: 408769,
  sanctionedLoanAmount: 408769,
  repaymentScheme: 'Bullet Repayment (12 Months)',
  tenureMonths: 12,
  interestRateAnnual: 12,
  monthlyInterestAmount: 4088,
  appraiserFeeAmount: 500,
  netDisbursedAmount: 408269,
  maturityDate: '2027-11-17',
  tamperProofPacketSerialNo: 'GLF-PKT-2026-4184',
  safeVaultLocation: {
    safeNumber: 'SAFE-01',
    rackCabinet: 'RACK-B',
    traySlot: 'TRAY-04',
  },
  dualCustodySignoff: {
    isCreditManagerAppraised: true,
    creditManagerName: 'Karthikkannan D',
    isBranchManagerVaultLocked: true,
    branchManagerName: 'Karthikkannan D',
  },
  interestPayments: [],
  totalInterestCollected: 0,
  overdueNotices: [],
};

function main() {
  // ── 1. computeGoldLoanTotals heals concatenated weights ──
  const computed = computeGoldLoanTotals(sampleCorruptedLoan);
  assert(computed.totalQuantity === 3, 'computeGoldLoanTotals: quantity sums numerically to 3');
  assert(
    computed.totalGrossWeightGrams === 113,
    `computeGoldLoanTotals: heals 7043 -> 113 (got ${computed.totalGrossWeightGrams})`
  );
  assert(
    computed.totalStoneDeductionGrams === 5.5,
    `computeGoldLoanTotals: heals 32.5 -> 5.5 (got ${computed.totalStoneDeductionGrams})`
  );
  assert(
    computed.totalNetWeightGrams === 107.5,
    `computeGoldLoanTotals: preserves exact net gold 107.5 (got ${computed.totalNetWeightGrams})`
  );
  assert(
    computed.totalAppraisedEligibleValue === 628875,
    `computeGoldLoanTotals: sums market value to 628875 (got ${computed.totalAppraisedEligibleValue})`
  );

  // ── 2. normalizeGoldLoanRecord coerces stringified items & fixes stored totals ──
  const normalized = normalizeGoldLoanRecord(sampleCorruptedLoan);
  assert(normalized.totalGrossWeightGrams === 113, 'normalizeGoldLoanRecord: heals gross weight to 113');
  assert(normalized.totalStoneDeductionGrams === 5.5, 'normalizeGoldLoanRecord: heals stone deduction to 5.5');
  assert(
    typeof normalized.items[0].grossWeightGrams === 'number' &&
      normalized.items[0].grossWeightGrams === 70,
    'normalizeGoldLoanRecord: coerces string item weights to numbers'
  );

  // ── 3. GoldLoanService auto-heals stored localStorage & Vault KPI stats on startup ──
  if (!globalThis.localStorage) {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
    };
    globalThis.localStorage = storage;
    globalThis.window = {
      localStorage: storage,
      dispatchEvent: () => true,
      addEventListener: () => {},
      removeEventListener: () => {},
    };
  }
  globalThis.localStorage.clear();
  globalThis.localStorage.setItem('glf_gold_loans_v1', JSON.stringify([sampleCorruptedLoan]));
  const svc = new GoldLoanService();
  const loadedLoans = svc.getLoans();
  const vaultStats = svc.getVaultStats();
  assert(
    loadedLoans.length === 1 && loadedLoans[0].totalGrossWeightGrams === 113,
    'GoldLoanService.loadState heals corrupted 7043g record immediately in memory'
  );
  assert(
    vaultStats.totalGrossWeight === 113 && vaultStats.totalNetWeight === 107.5,
    `GoldLoanService.getVaultStats returns healed totals (113g gross / 107.5g net, got ${vaultStats.totalGrossWeight}/${vaultStats.totalNetWeight})`
  );
  const rePersisted = JSON.parse(globalThis.localStorage.getItem('glf_gold_loans_v1') || '[]');
  assert(
    rePersisted[0]?.totalGrossWeightGrams === 113,
    'GoldLoanService persists healed gross weight back into localStorage'
  );

  // ── 4. GoldLoanService.createGoldLoan resists stringified items or bad caller totals ──
  const created = svc.createGoldLoan({
    ...sampleCorruptedLoan,
    id: undefined,
    totalGrossWeightGrams: 7043,
    totalStoneDeductionGrams: 32.5,
  });
  assert(
    created.totalGrossWeightGrams === 113 && created.totalStoneDeductionGrams === 5.5,
    'GoldLoanService.createGoldLoan always computes numeric totals from items'
  );

  // ── 5. Dynamic LTV & Default Accrued Interest helpers ──
  const effectiveLtv = computeEffectiveLtvPercent(408769, 628875, 75);
  assert(
    effectiveLtv === 65,
    `computeEffectiveLtvPercent(408769, 628875) returns 65% (got ${effectiveLtv}%)`
  );
  assert(
    computeEffectiveLtvPercent(0, 0, 65) === 65,
    'computeEffectiveLtvPercent falls back cleanly when principal/appraised is 0'
  );
  assert(
    computeDefaultAccruedInterest(normalized) === 4088,
    'computeDefaultAccruedInterest returns monthlyInterestAmount 4088 when present'
  );
  assert(
    computeDefaultAccruedInterest({
      sanctionedLoanAmount: 408769,
      interestRateAnnual: 12,
      monthlyInterestAmount: 0,
    }) === 4088,
    'computeDefaultAccruedInterest computes rounded monthly interest fallback cleanly'
  );

  // ── 6. Pawn Ticket PDF builder renders healed weights & dynamic LTV (not 75% / 7043g) ──
  const doc = buildGoldLoanPawnTicketPDFDoc(sampleCorruptedLoan as GoldLoanRecord, '');
  const pdfOutput = `${doc.output()}\n${((doc as any).internal?.pages || []).flat().join('\n')}`;
  assert(!pdfOutput.includes('7043.000'), 'Pawn Ticket PDF does not output corrupted 7043.000g');
  assert(!pdfOutput.includes('LTV 75%'), 'Pawn Ticket PDF does not output hardcoded LTV 75% for 65% LTV loan');
  assert(pdfOutput.includes('113.000 g'), 'Pawn Ticket PDF outputs healed 113.000 g gross weight');
  assert(pdfOutput.includes('LTV 65%'), 'Pawn Ticket PDF outputs accurate dynamic LTV 65%');
  assert(doc.getNumberOfPages() === 1, `Pawn Ticket PDF fits cleanly on 1 page (got ${doc.getNumberOfPages()})`);
  assert(pdfOutput.includes('/Subtype /Image'), 'Pawn Ticket PDF embeds official seal & logo images');
  assert(
    !pdfOutput.includes('GL-PLG-12A') &&
      !pdfOutput.includes('Vault: SAFE-01') &&
      pdfOutput.includes('TN Pawn Brokers Act Compliant'),
    'Pawn Ticket PDF keeps TN Pawn Brokers Act Compliant and removes Statutory Form GL-PLG-12A and Vault safe number'
  );
  assert(
    !pdfOutput.includes('PART A: PLEDGE RECEIPT') &&
      !pdfOutput.includes('Pouch:') &&
      pdfOutput.includes('GLF-GL-2026-0001'),
    'Pawn Ticket PDF keeps Loan ID in top-right badge without PART A: PLEDGE RECEIPT or Pouch serial'
  );
  assert(
    pdfOutput.includes('VAULT STORAGE & PAWN RECORD') &&
      pdfOutput.includes('Pawn Issue Date:') &&
      !pdfOutput.includes('Tamper Pouch:') &&
      !pdfOutput.includes('Vault Safe Slot:') &&
      !pdfOutput.includes('Vault Custody:'),
    'Pawn Ticket PDF retains VAULT STORAGE & PAWN RECORD with Pawn Issue Date only'
  );
  assert(
    pdfOutput.includes('12% p.a.') && !pdfOutput.includes('/month)'),
    'Pawn Ticket PDF keeps interest rate percentage without monthly Rs. amount'
  );

  // ── 7. Structural source guards on UI components ──
  const redemptionSrc = fs.readFileSync(
    path.resolve(__dirname, '../src/modules/loans/gold/components/GoldLoanRedemptionModal.tsx'),
    'utf8'
  );
  assert(
    redemptionSrc.includes('useEffect') &&
      redemptionSrc.includes('setPrincipalAmount') &&
      redemptionSrc.includes('setAccruedInterestInput') &&
      redemptionSrc.includes('setBorrowerAcknowledgedName') &&
      redemptionSrc.includes('OFFICIAL_SEAL_URL'),
    'GoldLoanRedemptionModal syncs settlement state via useEffect and renders OFFICIAL_SEAL_URL'
  );
  assert(
    redemptionSrc.includes('createPortal') && redemptionSrc.includes('computeGoldLoanTotals'),
    'GoldLoanRedemptionModal uses createPortal and computeGoldLoanTotals'
  );

  const pawnTicketSrc = fs.readFileSync(
    path.resolve(__dirname, '../src/modules/loans/gold/components/GoldLoanPawnTicketModal.tsx'),
    'utf8'
  );
  assert(
    pawnTicketSrc.includes('createPortal') &&
      pawnTicketSrc.includes('computeEffectiveLtvPercent') &&
      pawnTicketSrc.includes('computeGoldLoanTotals') &&
      pawnTicketSrc.includes('OFFICIAL_SEAL_URL') &&
      !pawnTicketSrc.includes('LTV 75%'),
    'GoldLoanPawnTicketModal uses createPortal, dynamic LTV, healed totals, OFFICIAL_SEAL_URL, and no hardcoded LTV 75%'
  );
  assert(
    pawnTicketSrc.includes('../../../../utils/pdfLazy') && !pawnTicketSrc.includes('utils/pdfGenerator'),
    'GoldLoanPawnTicketModal preserves lazy PDF import (pdfLazy)'
  );
  const printBlock = pawnTicketSrc.slice(0, pawnTicketSrc.indexOf('const modalContent ='));
  const modalBlock = pawnTicketSrc.slice(pawnTicketSrc.indexOf('const modalContent ='));
  assert(
    printBlock.includes('TN Pawn Brokers Act Compliant') &&
      printBlock.includes('@page { size: A4 portrait; margin: 0; }') &&
      !printBlock.includes('<title>Gold Loan Pawn Ticket') &&
      !printBlock.includes('GL-PLG-12A') &&
      !printBlock.includes('PART A: PLEDGE RECEIPT') &&
      !printBlock.includes('badge-pouch') &&
      !printBlock.includes('Vault Slot Location') &&
      !printBlock.includes('/mo)'),
    'GoldLoanPawnTicketModal print template omits browser headers/timestamps, Form GL-PLG-12A, PART A, Pouch, Vault Slot, and monthly Rs. amount'
  );
  assert(
    modalBlock.includes('monthlyInterestAmount') && modalBlock.includes('PART A: PLEDGE RECEIPT'),
    'GoldLoanPawnTicketModal internal modal preview remains unchanged'
  );

  const pageSrc = fs.readFileSync(
    path.resolve(__dirname, '../src/modules/loans/gold/GoldLoanPage.tsx'),
    'utf8'
  );
  assert(
    pageSrc.includes('computeGoldLoanTotals') && pageSrc.includes('createPortal'),
    'GoldLoanPage uses computeGoldLoanTotals and createPortal'
  );

  console.log(`\n${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

main();
