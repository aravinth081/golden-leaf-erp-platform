// Shared CommonJS Demand Sheet Engine for Vercel Serverless Endpoints (/api/demand-sheet)
// Queries Supabase 'documents' & 'staff_users' tables, enforces branch/RO authorization,
// normalizes meeting times (hh:mm AM/PM), and computes Arrear / Current / Total Demand on the server.

const SUPABASE_URL =
  process.env.SUPABASE_URL ||
  process.env.VITE_SUPABASE_URL ||
  'https://snlqwtkegteoezgedkkd.supabase.co';
const SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  'sb_publishable_eF5g3saqqxWtLYuhSAWJxg_ZOm7BSOn';

const JS_WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

function norm(v) {
  return String(v || '').trim().toLowerCase();
}

function toIsoDateString(rawDate) {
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

function pickPositiveAmount(...candidates) {
  for (const candidate of candidates) {
    if (candidate === null || candidate === undefined || candidate === '') continue;
    const num = Number(candidate);
    if (Number.isFinite(num) && num > 0) return num;
  }
  return 0;
}

function getWeekdayFromIsoDate(isoDate) {
  const parts = String(isoDate || '').split('-').map(Number);
  if (parts.length === 3 && !parts.some((n) => Number.isNaN(n))) {
    const dt = new Date(parts[0], parts[1] - 1, parts[2]);
    return JS_WEEKDAYS[dt.getDay()] || 'Monday';
  }
  return JS_WEEKDAYS[new Date().getDay()] || 'Monday';
}

function formatDateSlashDdMmYyyy(rawDate) {
  if (!rawDate) return '—';
  const clean = String(rawDate).trim();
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

function formatMeetingTime12h(rawTime) {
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

function normalizeBranchToken(id) {
  const lower = norm(id);
  if (!lower || lower === 'all') return lower;
  if (lower === 'b1' || lower === 'br-01' || lower === 'gl-br-001') return 'br-01';
  if (lower === 'b2' || lower === 'br-02' || lower === 'gl-br-002') return 'br-02';
  if (lower === 'b3' || lower === 'br-03' || lower === 'gl-br-003') return 'br-03';
  if (lower === 'b4' || lower === 'br-04' || lower === 'gl-br-004') return 'br-04';
  if (lower === 'b5' || lower === 'br-05' || lower === 'gl-br-005') return 'br-05';
  return lower;
}

function recordMatchesBranch(recBranchId, recBranchName, targetBranch, branchList) {
  if (!targetBranch || norm(targetBranch) === 'all') return true;
  const f = norm(targetBranch);
  const rId = norm(recBranchId);
  const rName = norm(recBranchName);
  if (!rId && !rName) return false;
  if (rId === f || rName === f) return true;
  if (normalizeBranchToken(f) === normalizeBranchToken(rId)) return true;

  const matchedBranch = (branchList || []).find(
    (b) =>
      norm(b.id) === f ||
      norm(b.code) === f ||
      norm(b.name) === f ||
      normalizeBranchToken(b.id) === normalizeBranchToken(f) ||
      normalizeBranchToken(b.code) === normalizeBranchToken(f)
  );
  if (!matchedBranch) return false;
  const mId = norm(matchedBranch.id);
  const mCode = norm(matchedBranch.code);
  const mName = norm(matchedBranch.name);
  return (
    rId === mId ||
    (mCode && rId === mCode) ||
    rName === mName ||
    rId === mName ||
    rName === mId ||
    (mCode && rName === mCode)
  );
}

function parseInstallmentFraction(installment) {
  if (!installment) return null;
  const match = /(\d+)\s*\/\s*(\d+)/.exec(String(installment));
  if (!match) return null;
  const current = parseInt(match[1], 10);
  const total = parseInt(match[2], 10);
  if (Number.isNaN(current)) return null;
  return { current, total: Number.isNaN(total) ? current : total };
}

async function supabaseFetch(pathWithQuery) {
  const url = `${SUPABASE_URL.replace(/\/$/, '')}/rest/v1/${pathWithQuery}`;
  const res = await fetch(url, {
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    throw new Error(`Supabase query failed (${res.status})`);
  }
  return res.json();
}

async function fetchCollectionDocs(collectionName, limit = 1000) {
  const rows = await supabaseFetch(
    `documents?select=id,data&collection=eq.${encodeURIComponent(
      collectionName
    )}&is_deleted=eq.false&order=updated_at.desc&limit=${limit}`
  );
  if (!Array.isArray(rows)) return [];
  return rows.map((r) => (r && r.data ? r.data : null)).filter(Boolean);
}

function pickCleanString(...candidates) {
  for (const candidate of candidates) {
    const clean = String(candidate || '').trim();
    if (clean && clean !== '—' && clean !== '-' && clean.toLowerCase() !== 'null' && clean.toLowerCase() !== 'undefined') {
      return clean;
    }
  }
  return '';
}

function parseGroupCodeFromLabel(raw) {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  const match = /^([A-Z0-9_-]+)\s*\(/i.exec(clean);
  if (match) return match[1].toUpperCase();
  const dashMatch = /^([A-Z0-9_-]+)\s*-\s*/i.exec(clean);
  if (dashMatch) return dashMatch[1].toUpperCase();
  return '';
}

function buildEnrichedCustomersList({
  customers = [],
  clients = [],
  creditApplicants = [],
  loanTransactions = [],
}) {
  const clientById = new Map();
  const applicantById = new Map();
  const txnById = new Map();

  for (const doc of clients || []) {
    if (!doc || doc.isDeleted) continue;
    const f = doc.formData || doc;
    const id = pickCleanString(doc.id, f.clientId, f.customerId);
    if (!id) continue;
    clientById.set(id, { ...f, id });
  }

  for (const app of creditApplicants || []) {
    if (!app) continue;
    const id = pickCleanString(app.customerId, app.clientId);
    if (!id || applicantById.has(id)) continue;
    applicantById.set(id, app);
  }

  for (const txn of loanTransactions || []) {
    if (!txn) continue;
    const id = pickCleanString(txn.customerId);
    if (!id || txnById.has(id)) continue;
    txnById.set(id, txn);
  }

  const mergedById = new Map();

  const mergeOne = (cust) => {
    if (!cust) return;
    const id = pickCleanString(cust.id, cust.customerId, cust.clientId);
    if (!id) return;
    const cl = clientById.get(id);
    const app = applicantById.get(id);
    const txn = txnById.get(id);
    const prev = mergedById.get(id) || {};

    const rawGroup = pickCleanString(
      cl?.groupCode,
      cust.groupId,
      prev.groupId,
      cl?.groupId,
      app?.groupName,
      txn?.groupName
    );
    const parsedGroupId =
      pickCleanString(
        cl?.groupCode,
        parseGroupCodeFromLabel(cust.groupId),
        parseGroupCodeFromLabel(prev.groupId),
        parseGroupCodeFromLabel(rawGroup),
        cust.groupId,
        prev.groupId
      ) || rawGroup;
    const groupName = pickCleanString(
      cust.groupName,
      prev.groupName,
      cl?.groupId,
      cl?.centerName,
      app?.groupName,
      txn?.groupName
    );
    const phone = pickCleanString(
      cust.phone,
      cust.mobile,
      prev.phone,
      cl?.phone,
      cl?.mobile,
      app?.phone,
      txn?.customerPhone
    );
    const alternatePhone = pickCleanString(
      cust.alternatePhone,
      prev.alternatePhone,
      cl?.alternatePhone,
      app?.alternatePhone
    );
    const nomineePhone = pickCleanString(
      cust.nomineePhone,
      prev.nomineePhone,
      cl?.nomineePhone,
      app?.nomineePhone
    );
    const appGuardian =
      app?.fatherOrSpouseName && norm(app.fatherOrSpouseName) !== 'guardian'
        ? app.fatherOrSpouseName
        : '';
    const spouseName = pickCleanString(
      cust.spouseName,
      cust.fatherOrSpouseName,
      cust.guardianName,
      prev.spouseName,
      cl?.guardianName,
      cl?.spouseName,
      appGuardian
    );
    const nomineeName = pickCleanString(
      cust.nomineeName,
      prev.nomineeName,
      cl?.nomineeName,
      app?.nomineeName
    );

    mergedById.set(id, {
      ...cl,
      ...prev,
      ...cust,
      id,
      name: pickCleanString(cust.name, prev.name, cl?.fullName, cl?.clientName, app?.customerName, txn?.customerName),
      phone,
      alternatePhone,
      nomineePhone,
      spouseName,
      nomineeName,
      branchId: pickCleanString(cust.branchId, prev.branchId, cl?.branchId, app?.branchId, txn?.branchId),
      branchName: pickCleanString(cust.branchName, prev.branchName, cl?.branchName, app?.branchName, txn?.branchName),
      groupId: parsedGroupId,
      groupName: groupName || parsedGroupId,
      centerName: pickCleanString(cust.centerName, prev.centerName, cl?.centerName, app?.centerName, groupName),
      registrationDate: pickCleanString(
        cust.registrationDate,
        prev.registrationDate,
        cl?.enrolledDate,
        app?.submittedAt,
        txn?.disbursedAt
      ),
      activeLoanAmount:
        Number(cust.activeLoanAmount || prev.activeLoanAmount || cl?.requestedAmount || app?.loanAmount || txn?.principalAmount || 0) ||
        undefined,
    });
  };

  for (const c of customers || []) mergeOne(c);
  for (const [id, cl] of clientById.entries()) {
    if (!mergedById.has(id)) mergeOne(cl);
  }
  for (const [id, app] of applicantById.entries()) {
    if (!mergedById.has(id)) {
      mergeOne({
        id,
        name: app.customerName,
        phone: app.phone,
        alternatePhone: app.alternatePhone,
        nomineePhone: app.nomineePhone,
        nomineeName: app.nomineeName,
        spouseName: app.fatherOrSpouseName,
        branchId: app.branchId,
        centerName: app.centerName,
        groupName: app.groupName,
        registrationDate: app.submittedAt,
        activeLoanAmount: app.loanAmount,
      });
    }
  }

  return Array.from(mergedById.values());
}

async function loadDemandDatasets() {
  const [groups, customers, loans, collections, branches, clients, creditApplicants, loanTransactions] =
    await Promise.all([
      fetchCollectionDocs('collection_groups', 1000),
      fetchCollectionDocs('customers', 1000),
      fetchCollectionDocs('loans', 1000),
      fetchCollectionDocs('collections', 1000),
      fetchCollectionDocs('branches', 200),
      fetchCollectionDocs('clients', 1000),
      fetchCollectionDocs('credit_applicants', 1000),
      fetchCollectionDocs('loan_transactions', 1000),
    ]);

  return { groups, customers, loans, collections, branches, clients, creditApplicants, loanTransactions };
}

function buildServerDemandCenters({
  demandDate,
  roId,
  branchId,
  role,
  actorId,
  actorName,
  onlyMatchingDay = true,
  groups,
  customers,
  loans,
  collections,
  branches,
  clients = [],
  creditApplicants = [],
  loanTransactions = [],
}) {
  const isRoRole = norm(role) === 'collection_agent' || norm(role) === 'cro';
  const effectiveBranch = branchId || '';
  const sanitizedQueryRo = roId && norm(roId) !== 'all' ? roId : '';
  const actorIdentityTokens = [norm(actorId), norm(actorName)].filter(Boolean);
  const effectiveRo = isRoRole
    ? actorId || actorName || sanitizedQueryRo
    : roId || 'all';

  if (isRoRole && !effectiveRo) {
    const err = new Error('RO identity required for role-based Demand Sheet access.');
    err.status = 403;
    throw err;
  }

  const enrichedCustomers = buildEnrichedCustomersList({
    customers,
    clients,
    creditApplicants,
    loanTransactions,
  });

  const branchGroups = groups.filter((g) =>
    recordMatchesBranch(g.branchId, g.branchName, effectiveBranch, branches)
  );
  const branchCustomers = enrichedCustomers.filter((c) =>
    recordMatchesBranch(c.branchId, c.branchName, effectiveBranch, branches)
  );
  const branchLoans = loans.filter((l) =>
    recordMatchesBranch(l.branchId, l.branchName, effectiveBranch, branches)
  );
  const branchCollections = collections.filter((c) =>
    recordMatchesBranch(c.branchId, c.branchName, effectiveBranch, branches)
  );

  const meetingDay = getWeekdayFromIsoDate(demandDate);
  const roTokens = isRoRole
    ? actorIdentityTokens.length > 0
      ? actorIdentityTokens
      : [norm(sanitizedQueryRo)].filter(Boolean)
    : effectiveRo && norm(effectiveRo) !== 'all'
    ? [norm(effectiveRo)]
    : [];
  const filterByRo = roTokens.length > 0;

  const loanByCustomer = new Map();
  for (const loan of branchLoans) {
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

  const collectionsByCustomer = new Map();
  for (const col of branchCollections) {
    if (!col || !col.customerId) continue;
    const arr = collectionsByCustomer.get(col.customerId) || [];
    arr.push(col);
    collectionsByCustomer.set(col.customerId, arr);
  }

  const groupMap = new Map();
  for (const g of branchGroups) {
    if (!g || !g.id) continue;
    const key = norm(g.id) || norm(g.name);
    groupMap.set(key, {
      id: g.id,
      groupCode: g.id,
      centerName: g.name,
      roEmployeeId: g.assignedEmployeeId || '',
      roName: g.assignedEmployeeName || '',
      meetingDay: g.collectionDay || 'Unscheduled',
      meetingTime: formatMeetingTime12h(g.meetingTime || g.collectionTime || '09:30 AM'),
      installmentAmount: Number(g.installmentAmount || 0),
      tenorWeeks: Number(g.tenorWeeks || 0),
    });
  }

  const findOrRegisterGroup = (
    groupId,
    groupName,
    centerName,
    fallbackAgentName,
    fallbackAgentId,
    fallbackTime
  ) => {
    const idNorm = norm(groupId);
    const parsedIdNorm = norm(parseGroupCodeFromLabel(groupId));
    const nameNorm = norm(groupName);
    const parsedNameCodeNorm = norm(parseGroupCodeFromLabel(groupName));
    const centerNorm = norm(centerName);
    const parsedCenterCodeNorm = norm(parseGroupCodeFromLabel(centerName));
    const allSeeds = Array.from(groupMap.values());

    if (idNorm) {
      const byExactId = allSeeds.find((seed) => norm(seed.id) === idNorm || (parsedIdNorm && norm(seed.id) === parsedIdNorm));
      if (byExactId) return byExactId;
    }
    if (nameNorm) {
      const byExactName = allSeeds.find((seed) => norm(seed.centerName) === nameNorm);
      if (byExactName) return byExactName;
    }
    if (parsedNameCodeNorm || parsedCenterCodeNorm) {
      const byLabelCode = allSeeds.find(
        (seed) =>
          (parsedNameCodeNorm && norm(seed.id) === parsedNameCodeNorm) ||
          (parsedCenterCodeNorm && norm(seed.id) === parsedCenterCodeNorm)
      );
      if (byLabelCode) return byLabelCode;
    }
    if (!idNorm && centerNorm) {
      const byCenter = allSeeds.find(
        (seed) => norm(seed.centerName) === centerNorm || centerNorm.includes(norm(seed.centerName))
      );
      if (byCenter) return byCenter;
    }
    if (nameNorm) {
      const byNameSubstr = allSeeds.find(
        (seed) => seed.centerName && nameNorm.includes(norm(seed.centerName))
      );
      if (byNameSubstr) return byNameSubstr;
    }
    const resolvedName = String(groupName || centerName || groupId || 'General Center').trim();
    const resolvedId = String(groupId || `CTR-${String(groupMap.size + 1).padStart(3, '0')}`).trim();
    const mapKey = norm(resolvedId) || nameNorm || norm(centerName) || `ctr-${groupMap.size + 1}`;
    const created = {
      id: resolvedId,
      groupCode: resolvedId,
      centerName: resolvedName,
      roEmployeeId: fallbackAgentId || '',
      roName: fallbackAgentName || '',
      meetingDay: 'Unscheduled',
      meetingTime: formatMeetingTime12h(fallbackTime),
      installmentAmount: 0,
      tenorWeeks: 0,
    };
    groupMap.set(mapKey, created);
    return created;
  };

  const customerBuckets = new Map();
  const seenCustomerIds = new Set();

  for (const cust of branchCustomers) {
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
    const bKey = norm(seed.id);
    const arr = customerBuckets.get(bKey) || [];
    arr.push(cust);
    customerBuckets.set(bKey, arr);
    seenCustomerIds.add(cust.id);
  }

  for (const col of branchCollections) {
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
    const syntheticCustomer = {
      id: col.customerId,
      name: col.customerName,
      phone: col.customerPhone || '—',
      nomineeName: '',
      nomineePhone: '',
      registrationDate: col.date,
      activeLoanId: col.loanId,
      status: 'Active',
    };
    const bKey = norm(seed.id);
    const arr = customerBuckets.get(bKey) || [];
    arr.push(syntheticCustomer);
    customerBuckets.set(bKey, arr);
    seenCustomerIds.add(col.customerId);
  }

  const allCenters = [];

  for (const seed of groupMap.values()) {
    const matchesSelectedDay = seed.meetingDay === meetingDay;
    const roMatches =
      !filterByRo ||
      roTokens.includes(norm(seed.roEmployeeId)) ||
      roTokens.includes(norm(seed.roName));

    const bucketCustomers = customerBuckets.get(norm(seed.id)) || [];
    const anyCollectionMatchesRo =
      !roMatches &&
      filterByRo &&
      bucketCustomers.some((cust) =>
        (collectionsByCustomer.get(cust.id) || []).some(
          (c) => roTokens.includes(norm(c.agentName)) || roTokens.includes(norm(c.agentId))
        )
      );

    if (!roMatches && !anyCollectionMatchesRo) continue;

    const sortedCustomers = [...bucketCustomers].sort((a, b) =>
      String(a.name || '').localeCompare(String(b.name || ''), 'en', { sensitivity: 'base' })
    );

    const clients = sortedCustomers.map((cust, index) => {
      const subGroupNum = Math.floor(index / 5) + 1;
      const memberSlot = (index % 5) + 1;
      const cid = `${subGroupNum}.${memberSlot}`;

      const loan = loanByCustomer.get(cust.id);
      const custCols = collectionsByCustomer.get(cust.id) || [];
      const targetIsoDate = toIsoDateString(demandDate) || demandDate;
      const dateMatchedCol = custCols.find(
        (c) =>
          c.date === demandDate ||
          (targetIsoDate && toIsoDateString(c.date) === targetIsoDate) ||
          c.date === 'Today'
      );
      const exactDateMatchedCol = custCols.find(
        (c) =>
          c.date === demandDate ||
          (targetIsoDate && toIsoDateString(c.date) === targetIsoDate)
      );
      const latestCol = dateMatchedCol || custCols[0];

      const isClosed = loan?.status === 'Closed';
      const rawLoanAmount = Number(loan?.principalAmount ?? cust.activeLoanAmount ?? 0);
      const loanAmount = Number.isFinite(rawLoanAmount) ? rawLoanAmount : 0;
      const outstandingAmount = isClosed
        ? 0
        : Number(
            loan?.outstandingAmount ??
              cust.outstandingBalance ??
              (loanAmount > 0 ? Math.max(0, loanAmount - (loan?.paidAmount || 0)) : 0)
          );

      const loanSchedule = Array.isArray(loan?.schedule) ? loan.schedule : [];
      const scheduleForDate = loanSchedule.find(
        (s) => s.dueDate === demandDate || (targetIsoDate && toIsoDateString(s.dueDate) === targetIsoDate)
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
          const beforeDemand = Boolean(colIso && targetIsoDate && colIso < targetIsoDate);
          return beforeDemand && (c.status === 'delayed' || c.status === 'nc' || c.status === 'partial');
        })
        .reduce((sum, c) => sum + Number(c.pendingAmount || 0), 0);

      const arrearAmount = isClosed ? 0 : Math.max(schedulePendingArrear, collectionArrear);

      const customerEmiFallback =
        loanAmount > 0
          ? pickPositiveAmount(
              cust.weeklyEMI,
              cust.proposedEmi,
              cust.installmentAmount,
              seed.installmentAmount
            )
          : 0;

      const baseInstallmentDemand = isClosed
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
        if (isClosed) {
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
      } else if (!isClosed && loanAmount > 0 && baseInstallmentDemand > 0) {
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

      if (isClosed || isSchedulePaid || isDateRegularSettled) {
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
        cust.spouseName,
        cust.fatherOrSpouseName,
        cust.guardianName,
        cust.nomineeName
      );
      const resolvedPrimaryPhone =
        pickCleanString(
          cust.phone,
          cust.mobile,
          latestCol?.customerPhone
        ) || '—';
      const resolvedSecondaryCandidate = pickCleanString(cust.alternatePhone, cust.nomineePhone);
      const resolvedSecondaryPhone =
        resolvedSecondaryCandidate && resolvedSecondaryCandidate !== resolvedPrimaryPhone
          ? resolvedSecondaryCandidate
          : '';

      return {
        cid,
        customerId: cust.id,
        clientName: cust.name || '',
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

    const totals = {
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

  const filteredCenters = onlyMatchingDay
    ? allCenters.filter((c) => c.matchesSelectedDay)
    : allCenters;

  filteredCenters.sort((a, b) => {
    if (a.matchesSelectedDay !== b.matchesSelectedDay) {
      return a.matchesSelectedDay ? -1 : 1;
    }
    return String(a.centerName).localeCompare(String(b.centerName), 'en', { sensitivity: 'base' });
  });

  const grandTotals = {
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

module.exports = {
  formatMeetingTime12h,
  formatDateSlashDdMmYyyy,
  getWeekdayFromIsoDate,
  loadDemandDatasets,
  buildServerDemandCenters,
};
