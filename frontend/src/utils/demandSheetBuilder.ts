// ──────────────────────────────────────────────────
// GOLDEN LEAF FINANCE — MFI DEMAND & COLLECTION SHEET BUILDER
// Pure, deterministic builder transforming real BranchCollectionGroup,
// MonitoredCustomer, MonitoredLoan, and MonitoredCollection records
// into Center-wise and Client-wise Demand Sheets.
// ──────────────────────────────────────────────────

import type {
  BranchCollectionGroup,
  CollectionWeekday,
  MonitoredCollection,
  MonitoredCustomer,
  MonitoredLoan,
} from '../services/monitoringDataService';

export type DemandSheetType = 'CLIENTWISE' | 'CENTERWISE' | 'GROUPWISE';

export interface DenominationItem {
  label: (typeof DENOMINATION_ROWS)[number];
  value: number;
}

export const DENOMINATION_ROWS = [
  'Rs. 500',
  'Rs. 200',
  'Rs. 100',
  'Rs. 50',
  'Rs. 20',
  'Rs. 10',
  'Coins',
  'Total',
] as const;

export const DENOMINATION_ITEMS: DenominationItem[] = [
  { label: 'Rs. 500', value: 500 },
  { label: 'Rs. 200', value: 200 },
  { label: 'Rs. 100', value: 100 },
  { label: 'Rs. 50', value: 50 },
  { label: 'Rs. 20', value: 20 },
  { label: 'Rs. 10', value: 10 },
  { label: 'Coins', value: 1 },
];

export interface DemandSheetClientRow {
  cid: string;
  customerId: string;
  clientName: string;
  spouseOrNomineeName: string;
  primaryPhone: string;
  secondaryPhone: string;
  disbDate: string;
  loanId: string;
  loanAmount: number;
  outstandingAmount: number;
  currentDueNo: number;
  collectedDuesNo: number;
  tenorWeeks: number;
  arrearAmount: number;
  currentDemand: number;
  totalDemand: number;
  collectedAmount: number;
  status: string;
}

export interface DemandSheetCenterTotals {
  clientCount: number;
  loanAmount: number;
  outstandingAmount: number;
  arrearAmount: number;
  currentDemand: number;
  totalDemand: number;
}

export interface DemandSheetCenterGroup {
  id: string;
  groupCode: string;
  centerName: string;
  roEmployeeId: string;
  roName: string;
  meetingDay: CollectionWeekday | 'Unscheduled';
  meetingTime: string;
  matchesSelectedDay: boolean;
  clients: DemandSheetClientRow[];
  totals: DemandSheetCenterTotals;
}

const JS_WEEKDAYS: CollectionWeekday[] = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export function getWeekdayFromIsoDate(isoDate: string): CollectionWeekday {
  const parts = (isoDate || '').split('-').map(Number);
  if (parts.length === 3 && !parts.some((n) => Number.isNaN(n))) {
    const dt = new Date(parts[0], parts[1] - 1, parts[2]);
    return JS_WEEKDAYS[dt.getDay()] || 'Monday';
  }
  return JS_WEEKDAYS[new Date().getDay()] || 'Monday';
}

export function formatDateDdMmYyyy(isoDate: string): string {
  const parts = (isoDate || '').split('-');
  if (parts.length === 3) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  return isoDate || '—';
}

export function formatDateSlashDdMmYyyy(rawDate?: string): string {
  if (!rawDate) return '—';
  const clean = rawDate.trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(clean);
  if (isoMatch) {
    return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
  }
  const slashMatch = /^(\d{2})[/-](\d{2})[/-](\d{4})/.exec(clean);
  if (slashMatch) {
    return `${slashMatch[1]}/${slashMatch[2]}/${slashMatch[3]}`;
  }
  const shortSlash = /^(\d{2})[/-](\d{2})[/-](\d{2})$/.exec(clean);
  if (shortSlash) {
    return `${shortSlash[1]}/${shortSlash[2]}/20${shortSlash[3]}`;
  }
  const parsed = new Date(clean);
  if (!Number.isNaN(parsed.getTime())) {
    const dd = String(parsed.getDate()).padStart(2, '0');
    const mm = String(parsed.getMonth() + 1).padStart(2, '0');
    const yyyy = String(parsed.getFullYear());
    return `${dd}/${mm}/${yyyy}`;
  }
  return clean;
}

export function formatMeetingTime12h(rawTime?: string | null): string {
  const clean = String(rawTime || '').trim();
  if (!clean || clean === '—' || clean === '-') return '09:30 AM';

  const amPmMatch = /^(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?\s*(AM|PM)$/i.exec(clean);
  if (amPmMatch) {
    let h = parseInt(amPmMatch[1], 10);
    const m = amPmMatch[2];
    const period = amPmMatch[3].toUpperCase();
    if (h === 0) h = 12;
    if (h > 12) h = h % 12 || 12;
    return `${String(h).padStart(2, '0')}:${m} ${period}`;
  }

  const h24Match = /^(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(clean);
  if (h24Match) {
    let h = parseInt(h24Match[1], 10);
    const m = h24Match[2];
    if (!Number.isNaN(h) && h >= 0 && h <= 23) {
      const period = h >= 12 ? 'PM' : 'AM';
      if (h === 0) h = 12;
      else if (h > 12) h -= 12;
      return `${String(h).padStart(2, '0')}:${m} ${period}`;
    }
  }

  return clean;
}

export function formatShortDisbDate(rawDate?: string): string {
  if (!rawDate) return '—';
  const clean = rawDate.trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(clean);
  if (isoMatch) {
    return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1].slice(-2)}`;
  }
  const slashMatch = /^(\d{2})[/-](\d{2})[/-](\d{2,4})/.exec(clean);
  if (slashMatch) {
    return `${slashMatch[1]}/${slashMatch[2]}/${slashMatch[3].slice(-2)}`;
  }
  const parsed = new Date(clean);
  if (!Number.isNaN(parsed.getTime())) {
    const dd = String(parsed.getDate()).padStart(2, '0');
    const mm = String(parsed.getMonth() + 1).padStart(2, '0');
    const yy = String(parsed.getFullYear()).slice(-2);
    return `${dd}/${mm}/${yy}`;
  }
  return clean;
}

function parseInstallmentFraction(installment?: string): { current: number; total: number } | null {
  if (!installment) return null;
  const match = /(\d+)\s*\/\s*(\d+)/.exec(installment);
  if (!match) return null;
  const current = parseInt(match[1], 10);
  const total = parseInt(match[2], 10);
  if (Number.isNaN(current)) return null;
  return { current, total: Number.isNaN(total) ? current : total };
}

function normalizeKey(value?: string | null): string {
  return (value || '').trim().toLowerCase();
}

export function toIsoDateString(rawDate?: string | null): string {
  if (!rawDate) return '';
  const clean = String(rawDate).trim();
  if (!clean || clean === 'Today' || clean === 'Tomorrow') return '';

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(clean);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }

  const slashOrDash = /^(\d{2})[/-](\d{2})[/-](\d{4})/.exec(clean);
  if (slashOrDash) {
    return `${slashOrDash[3]}-${slashOrDash[2]}-${slashOrDash[1]}`;
  }

  const shortDate = /^(\d{2})[/-](\d{2})[/-](\d{2})$/.exec(clean);
  if (shortDate) {
    return `20${shortDate[3]}-${shortDate[2]}-${shortDate[1]}`;
  }

  const parsed = new Date(clean);
  if (!Number.isNaN(parsed.getTime())) {
    const yyyy = parsed.getFullYear();
    const mm = String(parsed.getMonth() + 1).padStart(2, '0');
    const dd = String(parsed.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  return '';
}

function pickPositiveAmount(...candidates: Array<number | string | null | undefined>): number {
  for (const candidate of candidates) {
    if (candidate === null || candidate === undefined || candidate === '') continue;
    const num = Number(candidate);
    if (Number.isFinite(num) && num > 0) return num;
  }
  return 0;
}

function pickCleanString(...candidates: Array<string | null | undefined>): string {
  for (const candidate of candidates) {
    const clean = String(candidate || '').trim();
    if (clean && clean !== '—' && clean !== '-' && clean.toLowerCase() !== 'null' && clean.toLowerCase() !== 'undefined') {
      return clean;
    }
  }
  return '';
}

export interface BuildDemandSheetInput {
  demandDate: string; // YYYY-MM-DD
  selectedRo?: string; // 'all' | employeeId | employeeName
  onlyMatchingDay?: boolean;
  groups: BranchCollectionGroup[];
  customers: MonitoredCustomer[];
  loans: MonitoredLoan[];
  collections: MonitoredCollection[];
}

export function buildDemandSheetCenters(
  input: BuildDemandSheetInput
): {
  meetingDay: CollectionWeekday;
  centers: DemandSheetCenterGroup[];
  grandTotals: DemandSheetCenterTotals;
} {
  const meetingDay = getWeekdayFromIsoDate(input.demandDate);
  const selectedRoNorm = normalizeKey(input.selectedRo);
  const filterByRo = Boolean(selectedRoNorm && selectedRoNorm !== 'all');

  // Index loans by customerId (prefer active/disbursed loan)
  const loanByCustomer = new Map<string, MonitoredLoan>();
  for (const loan of input.loans) {
    if (!loan || !loan.customerId) continue;
    const existing = loanByCustomer.get(loan.customerId);
    if (
      !existing ||
      (existing.status === 'Closed' && loan.status !== 'Closed') ||
      (loan.status === 'Active' && existing.status !== 'Active')
    ) {
      loanByCustomer.set(loan.customerId, loan);
    }
  }

  // Index collections by customerId (latest + arrear aggregation)
  const collectionsByCustomer = new Map<string, MonitoredCollection[]>();
  for (const col of input.collections) {
    if (!col || !col.customerId) continue;
    const arr = collectionsByCustomer.get(col.customerId) || [];
    arr.push(col);
    collectionsByCustomer.set(col.customerId, arr);
  }

  // Build unified map of groups (registered BranchCollectionGroups + any implicit customer/collection groups)
  interface GroupSeed {
    id: string;
    groupCode: string;
    centerName: string;
    roEmployeeId: string;
    roName: string;
    meetingDay: CollectionWeekday | 'Unscheduled';
    meetingTime: string;
    installmentAmount: number;
    tenorWeeks: number;
  }

  const groupMap = new Map<string, GroupSeed>();

  for (const g of input.groups) {
    if (!g || !g.id) continue;
    const key = normalizeKey(g.id) || normalizeKey(g.name);
    groupMap.set(key, {
      id: g.id,
      groupCode: g.id,
      centerName: g.name,
      roEmployeeId: g.assignedEmployeeId || '',
      roName: g.assignedEmployeeName || '',
      meetingDay: g.collectionDay || 'Unscheduled',
      meetingTime: formatMeetingTime12h((g as any).meetingTime || (g as any).collectionTime || '09:30 AM'),
      installmentAmount: Number((g as any).installmentAmount || 0),
      tenorWeeks: Number((g as any).tenorWeeks || 0),
    });
  }

  const parseGroupCodeToken = (raw?: string): string => {
    const clean = String(raw || '').trim();
    if (!clean) return '';
    const paren = /^([A-Z0-9_-]+)\s*\(/i.exec(clean);
    if (paren) return paren[1].toLowerCase();
    const dash = /^([A-Z0-9_-]+)\s*-/i.exec(clean);
    return dash ? dash[1].toLowerCase() : '';
  };

  const findOrRegisterGroup = (
    groupId?: string,
    groupName?: string,
    centerName?: string,
    fallbackAgentName?: string,
    fallbackAgentId?: string,
    fallbackTime?: string
  ): GroupSeed => {
    const idNorm = normalizeKey(groupId);
    const parsedIdNorm = parseGroupCodeToken(groupId);
    const nameNorm = normalizeKey(groupName);
    const parsedNameCodeNorm = parseGroupCodeToken(groupName);
    const centerNorm = normalizeKey(centerName);
    const parsedCenterCodeNorm = parseGroupCodeToken(centerName);
    const allSeeds = Array.from(groupMap.values());

    if (idNorm) {
      const byExactId = allSeeds.find(
        (seed) =>
          normalizeKey(seed.id) === idNorm ||
          (parsedIdNorm && normalizeKey(seed.id) === parsedIdNorm)
      );
      if (byExactId) return byExactId;
    }
    if (nameNorm) {
      const byExactName = allSeeds.find((seed) => normalizeKey(seed.centerName) === nameNorm);
      if (byExactName) return byExactName;
    }
    if (parsedNameCodeNorm || parsedCenterCodeNorm) {
      const byLabelCode = allSeeds.find(
        (seed) =>
          (parsedNameCodeNorm && normalizeKey(seed.id) === parsedNameCodeNorm) ||
          (parsedCenterCodeNorm && normalizeKey(seed.id) === parsedCenterCodeNorm)
      );
      if (byLabelCode) return byLabelCode;
    }
    if (!idNorm && centerNorm) {
      const byCenter = allSeeds.find(
        (seed) =>
          normalizeKey(seed.centerName) === centerNorm ||
          (seed.centerName && centerNorm.includes(normalizeKey(seed.centerName)))
      );
      if (byCenter) return byCenter;
    }
    if (nameNorm) {
      const byNameSubstr = allSeeds.find(
        (seed) => seed.centerName && nameNorm.includes(normalizeKey(seed.centerName))
      );
      if (byNameSubstr) return byNameSubstr;
    }

    const resolvedName = (groupName || centerName || groupId || 'General Center').trim();
    const resolvedId = (groupId || `CTR-${String(groupMap.size + 1).padStart(3, '0')}`).trim();
    const mapKey = normalizeKey(resolvedId) || nameNorm || centerNorm || `ctr-${groupMap.size + 1}`;

    const created: GroupSeed = {
      id: resolvedId,
      groupCode: resolvedId,
      centerName: resolvedName,
      roEmployeeId: fallbackAgentId || '',
      roName: fallbackAgentName || '',
      meetingDay: 'Unscheduled',
      meetingTime: formatMeetingTime12h(fallbackTime && fallbackTime !== '—' ? fallbackTime : '09:30 AM'),
      installmentAmount: 0,
      tenorWeeks: 0,
    };
    groupMap.set(mapKey, created);
    return created;
  };

  // Bucket customers into groups
  const customerBuckets = new Map<string, MonitoredCustomer[]>();
  const seenCustomerIds = new Set<string>();

  for (const cust of input.customers) {
    if (!cust || !cust.id) continue;
    const custCols = collectionsByCustomer.get(cust.id) || [];
    const latestCol = custCols[0];
    const seed = findOrRegisterGroup(
      cust.groupId || latestCol?.groupId,
      cust.groupName || latestCol?.groupName,
      cust.centerName || latestCol?.areaRoute || latestCol?.area,
      latestCol?.agentName,
      latestCol?.agentId,
      latestCol?.time
    );

    if (!seed.roName && latestCol?.agentName) {
      seed.roName = latestCol.agentName;
      seed.roEmployeeId = latestCol.agentId || seed.roEmployeeId;
    }

    const bucketKey = normalizeKey(seed.id);
    const arr = customerBuckets.get(bucketKey) || [];
    arr.push(cust);
    customerBuckets.set(bucketKey, arr);
    seenCustomerIds.add(cust.id);
  }

  // Also include customers present only in collection records
  for (const col of input.collections) {
    if (!col || !col.customerId || seenCustomerIds.has(col.customerId)) continue;
    const seed = findOrRegisterGroup(
      col.groupId,
      col.groupName,
      col.areaRoute || col.area,
      col.agentName,
      col.agentId,
      col.time
    );
    if (!seed.roName && col.agentName) {
      seed.roName = col.agentName;
      seed.roEmployeeId = col.agentId || seed.roEmployeeId;
    }

    const syntheticCustomer: MonitoredCustomer = {
      id: col.customerId,
      name: col.customerName,
      phone: col.customerPhone || '—',
      branchId: col.branchId,
      branchName: col.branchName,
      centerName: col.areaRoute || col.area || seed.centerName,
      groupName: col.groupName || seed.centerName,
      groupId: col.groupId || seed.id,
      address: '',
      city: '',
      state: '',
      pincode: '',
      aadhaarNumber: '',
      aadhaarFrontAvailable: false,
      aadhaarBackAvailable: false,
      panNumber: '',
      voterId: '',
      customerPhotoAvailable: false,
      nomineePhotoAvailable: false,
      nomineeName: '',
      nomineeRelation: '',
      nomineePhone: '',
      kycStatus: 'Verified',
      status: 'Active',
      registrationDate: col.date,
      activeLoanId: col.loanId,
      history: [],
    };

    const bucketKey = normalizeKey(seed.id);
    const arr = customerBuckets.get(bucketKey) || [];
    arr.push(syntheticCustomer);
    customerBuckets.set(bucketKey, arr);
    seenCustomerIds.add(col.customerId);
  }

  // Assemble DemandSheetCenterGroup entries
  const allCenters: DemandSheetCenterGroup[] = [];

  for (const seed of groupMap.values()) {
    const matchesSelectedDay = seed.meetingDay === meetingDay;
    const roMatches =
      !filterByRo ||
      normalizeKey(seed.roEmployeeId) === selectedRoNorm ||
      normalizeKey(seed.roName) === selectedRoNorm;

    const bucketCustomers = customerBuckets.get(normalizeKey(seed.id)) || [];

    // If RO filter is active, also allow centers whose collections explicitly belong to that RO
    const anyCollectionMatchesRo =
      !roMatches &&
      filterByRo &&
      bucketCustomers.some((cust) =>
        (collectionsByCustomer.get(cust.id) || []).some(
          (c) =>
            normalizeKey(c.agentName) === selectedRoNorm ||
            normalizeKey(c.agentId) === selectedRoNorm
        )
      );

    if (!roMatches && !anyCollectionMatchesRo) continue;

    // Sort customers deterministically by ID / name and assign 1.1..1.5, 2.1..2.5 style JLG CIDs
    const sortedCustomers = [...bucketCustomers].sort((a, b) =>
      a.name.localeCompare(b.name, 'en', { sensitivity: 'base' })
    );

    const clients: DemandSheetClientRow[] = sortedCustomers.map((cust, index) => {
      const subGroupNum = Math.floor(index / 5) + 1;
      const memberSlot = (index % 5) + 1;
      const cid = `${subGroupNum}.${memberSlot}`;

      const loan = loanByCustomer.get(cust.id);
      const custCols = collectionsByCustomer.get(cust.id) || [];
      const targetIsoDate = toIsoDateString(input.demandDate) || input.demandDate;
      const dateMatchedCol = custCols.find(
        (c) =>
          c.date === input.demandDate ||
          (targetIsoDate && toIsoDateString(c.date) === targetIsoDate) ||
          c.date === 'Today'
      );
      const exactDateMatchedCol = custCols.find(
        (c) =>
          c.date === input.demandDate ||
          (targetIsoDate && toIsoDateString(c.date) === targetIsoDate)
      );
      const latestCol = dateMatchedCol || custCols[0];

      const isClosedLoan = loan?.status === 'Closed';
      const loanAmount = Number(loan?.principalAmount ?? cust.activeLoanAmount ?? 0);
      const outstandingAmount = isClosedLoan
        ? 0
        : Number(
            loan?.outstandingAmount ??
              cust.outstandingBalance ??
              (loanAmount > 0 ? Math.max(0, loanAmount - (loan?.paidAmount || 0)) : 0)
          );

      // Compute Arrear (overdue pending installments) & Current Demand
      const loanSchedule = Array.isArray(loan?.schedule) ? loan!.schedule : [];
      const scheduleForDate = loanSchedule.find(
        (s) => s.dueDate === input.demandDate || (targetIsoDate && toIsoDateString(s.dueDate) === targetIsoDate)
      );
      const schedulePendingArrear = loanSchedule
        .filter((s) => {
          if (s.status !== 'Pending') return false;
          const dueIso = toIsoDateString(s.dueDate) || s.dueDate;
          return Boolean(dueIso && targetIsoDate && dueIso < targetIsoDate);
        })
        .reduce((sum, s) => sum + Number(s.expectedAmount || 0), 0);

      const collectionArrear = custCols
        .filter((c) => {
          const colIso = toIsoDateString(c.date);
          const beforeDemand = !colIso || (targetIsoDate ? colIso < targetIsoDate : c.date < input.demandDate);
          return beforeDemand && (c.status === 'delayed' || c.status === 'nc' || c.status === 'partial');
        })
        .reduce((sum, c) => sum + Number(c.pendingAmount || 0), 0);

      const arrearAmount = isClosedLoan ? 0 : Math.max(schedulePendingArrear, collectionArrear);

      const customerEmiFallback =
        loanAmount > 0
          ? pickPositiveAmount(
              (cust as any).weeklyEMI,
              (cust as any).proposedEmi,
              (cust as any).installmentAmount,
              seed.installmentAmount
            )
          : 0;

      const baseInstallmentDemand = isClosedLoan
        ? 0
        : pickPositiveAmount(
            scheduleForDate?.expectedAmount,
            dateMatchedCol?.dueAmount,
            dateMatchedCol?.expectedAmount,
            loan?.weeklyAmount,
            latestCol?.dueAmount,
            latestCol?.expectedAmount,
            customerEmiFallback
          );

      // Determine Curr (current due #), Coll (collected dues #), and Tenor Weeks
      const parsedInstallment = parseInstallmentFraction(latestCol?.installment);
      const resolvedTenorWeeks = Math.max(
        0,
        Number(
          loan?.tenorWeeks ||
            seed.tenorWeeks ||
            (loanSchedule.length > 0 ? loanSchedule.length : 0) ||
            parsedInstallment?.total ||
            0
        )
      );
      let collectedDuesNo = 0;
      let currentDueNo = 0;

      if (loan) {
        const paidScheduleCount = loanSchedule.filter((s) => s.status === 'Paid').length;
        collectedDuesNo = Math.max(0, Number(loan.weeksCompleted || 0), paidScheduleCount);
        if (loan.status === 'Closed') {
          currentDueNo = collectedDuesNo;
        } else if (scheduleForDate && Number(scheduleForDate.week) > 0) {
          currentDueNo = Number(scheduleForDate.week);
        } else if (
          loanSchedule.length > 0 &&
          targetIsoDate &&
          toIsoDateString(loanSchedule[0].dueDate) &&
          targetIsoDate < toIsoDateString(loanSchedule[0].dueDate)
        ) {
          currentDueNo = Number(loanSchedule[0].week || 1);
        } else {
          const tenor = Math.max(collectedDuesNo, resolvedTenorWeeks);
          currentDueNo = tenor > 0 ? Math.min(tenor, collectedDuesNo + 1) : collectedDuesNo + 1;
        }
      } else if (parsedInstallment) {
        currentDueNo = parsedInstallment.current;
        collectedDuesNo =
          latestCol?.status === 'collected' || latestCol?.status === 'advance'
            ? parsedInstallment.current
            : Math.max(0, parsedInstallment.current - 1);
      } else if (latestCol) {
        currentDueNo = 1;
        collectedDuesNo = latestCol.status === 'collected' ? 1 : 0;
      } else if (!isClosedLoan && loanAmount > 0 && baseInstallmentDemand > 0) {
        currentDueNo = 1;
        collectedDuesNo = 0;
      }

      // Compute Current Demand: zero out installments already Paid/Collected/covered by Advance
      let currentDemand = baseInstallmentDemand;
      const isDateColStandaloneAdvance = Boolean(
        exactDateMatchedCol &&
          (/^\s*advance collection/i.test(exactDateMatchedCol.installment || '') ||
            /\(advance collection\)/i.test(exactDateMatchedCol.paymentMode || '') ||
            (exactDateMatchedCol.regularCollectedAmount === 0 && Number(exactDateMatchedCol.advanceAmount || 0) > 0))
      );
      const isSchedulePaid = Boolean(scheduleForDate && scheduleForDate.status === 'Paid');
      const isDateRegularSettled = Boolean(
        exactDateMatchedCol &&
          !isDateColStandaloneAdvance &&
          (exactDateMatchedCol.status === 'collected' || exactDateMatchedCol.status === 'advance') &&
          Number(exactDateMatchedCol.pendingAmount || 0) === 0 &&
          Number(exactDateMatchedCol.collectedAmount || 0) > 0
      );

      if (isClosedLoan || isSchedulePaid || isDateRegularSettled) {
        currentDemand = 0;
      } else if (
        exactDateMatchedCol &&
        !isDateColStandaloneAdvance &&
        exactDateMatchedCol.status === 'partial' &&
        Number(exactDateMatchedCol.pendingAmount || 0) > 0
      ) {
        currentDemand = Number(exactDateMatchedCol.pendingAmount);
      } else {
        let advPool = Math.max(0, Number(loan?.advanceBalance || 0));
        if (advPool > 0 && currentDemand > 0) {
          if (scheduleForDate && loanSchedule.length > 0) {
            for (const item of loanSchedule) {
              if (item.status === 'Paid') continue;
              const reqAmt = Number(item.expectedAmount || loan?.weeklyAmount || baseInstallmentDemand || 0);
              const applied = Math.min(advPool, Math.max(0, reqAmt));
              advPool -= applied;
              if (Number(item.week) === Number(scheduleForDate.week)) {
                currentDemand = Math.max(0, currentDemand - applied);
                break;
              }
              if (advPool <= 0) break;
            }
          } else if (currentDueNo === collectedDuesNo + 1) {
            currentDemand = Math.max(0, currentDemand - advPool);
          }
        }
      }

      const totalDemand = arrearAmount + currentDemand;
      const collectedAmount = Number(exactDateMatchedCol?.collectedAmount || dateMatchedCol?.collectedAmount || 0);

      const spouseOrNominee = pickCleanString(
        (cust as any).spouseName,
        (cust as any).fatherOrSpouseName,
        (cust as any).guardianName,
        (cust as any).formData?.guardianName,
        cust.nomineeName,
        (cust as any).formData?.nomineeName
      );
      const resolvedPrimaryPhone =
        pickCleanString(
          cust.phone,
          (cust as any).mobile,
          (cust as any).formData?.phone,
          latestCol?.customerPhone
        ) || '—';
      const secondaryCandidate = pickCleanString(
        (cust as any).alternatePhone,
        (cust as any).formData?.alternatePhone,
        cust.nomineePhone,
        (cust as any).formData?.nomineePhone
      );
      const resolvedSecondaryPhone =
        secondaryCandidate && secondaryCandidate !== resolvedPrimaryPhone ? secondaryCandidate : '';

      return {
        cid,
        customerId: cust.id,
        clientName: cust.name,
        spouseOrNomineeName: spouseOrNominee,
        primaryPhone: resolvedPrimaryPhone,
        secondaryPhone: resolvedSecondaryPhone,
        disbDate: formatDateSlashDdMmYyyy(loan?.startDate || cust.registrationDate),
        loanId: loan?.id || cust.activeLoanId || latestCol?.loanId || '—',
        loanAmount,
        outstandingAmount,
        currentDueNo,
        collectedDuesNo,
        tenorWeeks: resolvedTenorWeeks,
        arrearAmount,
        currentDemand,
        totalDemand,
        collectedAmount,
        status: loan?.status || cust.status || 'Active',
      };
    });

    const totals: DemandSheetCenterTotals = {
      clientCount: clients.length,
      loanAmount: clients.reduce((s, r) => s + r.loanAmount, 0),
      outstandingAmount: clients.reduce((s, r) => s + r.outstandingAmount, 0),
      arrearAmount: clients.reduce((s, r) => s + r.arrearAmount, 0),
      currentDemand: clients.reduce((s, r) => s + r.currentDemand, 0),
      totalDemand: clients.reduce((s, r) => s + r.totalDemand, 0),
    };

    allCenters.push({
      id: seed.id,
      groupCode: seed.groupCode,
      centerName: seed.centerName,
      roEmployeeId: seed.roEmployeeId,
      roName: seed.roName || 'Unassigned RO',
      meetingDay: seed.meetingDay,
      meetingTime: formatMeetingTime12h(seed.meetingTime),
      matchesSelectedDay,
      clients,
      totals,
    });
  }

  // Filter by selected weekday if strictly requested; otherwise prioritize matching-day centers first
  const filteredCenters = input.onlyMatchingDay
    ? allCenters.filter((c) => c.matchesSelectedDay)
    : allCenters;

  filteredCenters.sort((a, b) => {
    if (a.matchesSelectedDay !== b.matchesSelectedDay) {
      return a.matchesSelectedDay ? -1 : 1;
    }
    return a.centerName.localeCompare(b.centerName, 'en', { sensitivity: 'base' });
  });

  const grandTotals: DemandSheetCenterTotals = {
    clientCount: filteredCenters.reduce((s, c) => s + c.totals.clientCount, 0),
    loanAmount: filteredCenters.reduce((s, c) => s + c.totals.loanAmount, 0),
    outstandingAmount: filteredCenters.reduce((s, c) => s + c.totals.outstandingAmount, 0),
    arrearAmount: filteredCenters.reduce((s, c) => s + c.totals.arrearAmount, 0),
    currentDemand: filteredCenters.reduce((s, c) => s + c.totals.currentDemand, 0),
    totalDemand: filteredCenters.reduce((s, c) => s + c.totals.totalDemand, 0),
  };

  return {
    meetingDay,
    centers: filteredCenters,
    grandTotals,
  };
}
