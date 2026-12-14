// ──────────────────────────────────────────────────
// Golden Leaf Finance — Business Loan Official Print & PDF HTML Template
// Self-contained A4 template: Sanction Letter & KFS + Repayment Schedule + 28 Terms & Conditions
// ──────────────────────────────────────────────────

import type { BusinessLoanRecord } from '../types/businessLoan.types';
import {
  LOAN_TERMS_28_CLAUSES,
  ELECTRONIC_RECORD_DECLARATIONS,
  DELINQUENT_HANDLING_CHARGES,
  SANCTION_TEMPLATE_METADATA,
} from '../data/loanTermsData';
import {
  generateBusinessLoanSchedule,
  type BusinessInstallmentStatus,
  type BusinessLoanDocLanguage,
  type BusinessLoanDocumentSection,
} from './businessLoanSchedule';
import { OFFICIAL_SEAL_DATA_URL } from './officialSealDataUrl';

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatINR(amount: number): string {
  return `₹${Math.round(amount || 0).toLocaleString('en-IN')}`;
}

function getFrequencyUnit(freq: BusinessLoanRecord['collectionFrequency'], plural = false): string {
  if (freq === 'Daily') return plural ? 'Days' : 'Day';
  if (freq === '15 Days') return plural ? '15-Day Cycles' : '15 Days';
  if (freq === 'Weekly') return plural ? 'Weeks' : 'Week';
  return plural ? 'Months' : 'Month';
}

function formatInstallmentStatus(status: BusinessInstallmentStatus): { label: string; cls: string } {
  switch (status) {
    case 'PAID':
      return { label: 'Paid', cls: 'badge-paid' };
    case 'OVERDUE':
      return { label: 'Overdue', cls: 'badge-overdue' };
    case 'DUE_TODAY':
      return { label: 'Due Today', cls: 'badge-due' };
    default:
      return { label: 'Upcoming', cls: 'badge-upcoming' };
  }
}

function renderSignatureBlock(loan: BusinessLoanRecord, headingNote?: string): string {
  return `
    ${headingNote ? `<p class="sig-note">${escapeHtml(headingNote)}</p>` : ''}
    <div class="sig-grid">
      <div class="sig-card">
        <div class="sig-role">Borrower Acceptance Signature</div>
        <div class="sig-line">Sign Above</div>
        <div class="sig-name">${escapeHtml(loan.customerName)}</div>
      </div>
      <div class="sig-card">
        <div class="sig-role">Co-Applicant / Guarantor Signature</div>
        <div class="sig-line">Sign Above</div>
        <div class="sig-name">${escapeHtml(loan.coApplicant?.fullName || '—')}</div>
      </div>
      <div class="sig-card sig-card-auth">
        <div class="sig-role sig-role-auth">Authorized Signatory</div>
        <div class="sig-seal-wrap">
          <img class="sig-seal-img" src="${OFFICIAL_SEAL_DATA_URL}" alt="Golden Leaf Finance Official Seal" />
        </div>
        <div class="sig-name sig-name-auth">For Goldenleaf Finance Limited</div>
      </div>
    </div>
  `;
}

function renderDocumentHeader(
  loan: BusinessLoanRecord,
  badgeText: string,
  subtitle: string
): string {
  const sanctionDate = loan.bmSanctionedAt
    ? loan.bmSanctionedAt.slice(0, 10)
    : loan.createdAt
    ? String(loan.createdAt).slice(0, 10)
    : new Date().toISOString().slice(0, 10);

  return `
    <header class="doc-header">
      <div class="doc-header-top">
        <div>
          <div class="brand-row">
            <span class="brand-dot"></span>
            <h1 class="brand-title">GOLDENLEAF FINANCE LIMITED</h1>
          </div>
          <p class="reg-line">${escapeHtml(SANCTION_TEMPLATE_METADATA.companyRegEn)}</p>
          <p class="branch-line">
            Reg. Office: Golden Leaf Towers, Anna Nagar East, Chennai - 600102 |
            Branch: <strong>${escapeHtml(loan.branchName)}</strong> | Toll-Free: ${escapeHtml(
    SANCTION_TEMPLATE_METADATA.customerCareNo
  )}
          </p>
        </div>
        <div class="doc-meta-box">
          <div class="doc-meta-badge">${escapeHtml(badgeText)}</div>
          <div class="doc-meta-id">${escapeHtml(loan.id)}</div>
          <div class="doc-meta-date">Date: ${escapeHtml(sanctionDate)}</div>
        </div>
      </div>
      <div class="doc-subtitle-bar">
        <h2>${escapeHtml(subtitle)}</h2>
      </div>
    </header>
  `;
}

export interface BusinessLoanPrintOptions {
  section?: BusinessLoanDocumentSection;
  language?: BusinessLoanDocLanguage;
  todayIso?: string;
}

/**
 * Builds clean, self-contained A4 print HTML for the Business Loan Document Pack
 * (Sanction Letter & KFS, Repayment Schedule, and 28-Clause Terms & Conditions).
 */
export function buildBusinessLoanPrintHtml(
  loan: BusinessLoanRecord,
  options: BusinessLoanPrintOptions = {}
): string {
  const section: BusinessLoanDocumentSection = options.section || 'all';
  const language: BusinessLoanDocLanguage = options.language || 'en';
  const schedule = generateBusinessLoanSchedule(loan, options.todayIso);

  const includeSanction = section === 'all' || section === 'sanction';
  const includeSchedule = section === 'all' || section === 'schedule';
  const includeTerms = section === 'all' || section === 'terms';

  const unitSingular = getFrequencyUnit(loan.collectionFrequency, false);
  const unitPlural = getFrequencyUnit(loan.collectionFrequency, true);
  const utrDisplay = loan.adminDisbursementUtr
    ? `${loan.disbursementMode || 'NEFT'} • ${loan.adminDisbursementUtr}`
    : `${loan.disbursementMode || 'NEFT'} • PENDING DISBURSEMENT`;

  const sanctionSectionHtml = includeSanction
    ? `
      <section class="print-section">
        ${renderDocumentHeader(
          loan,
          'SANCTION CUM KFS',
          'Official Business Loan Sanction Letter & Key Fact Statement (KFS)'
        )}

        <div class="borrower-box">
          <p>
            <strong>To:</strong>
            <strong class="navy">${escapeHtml(loan.customerName)}</strong>
            (Proprietor / Owner of <strong>${escapeHtml(loan.businessName)}</strong>,
            Shop Address: ${escapeHtml(loan.shopAddress)}, Mobile: ${escapeHtml(loan.primaryMobile)})
            &amp; <strong>Co-Applicant / Guarantor:</strong>
            ${escapeHtml(loan.coApplicant?.fullName || '—')}
            (Relation: ${escapeHtml(loan.coApplicant?.relationship || '—')},
            Mobile: ${escapeHtml(loan.coApplicant?.mobileNo || '—')}).
          </p>
          <p class="borrower-sub">
            We are pleased to confirm sanction of your Business Loan facility subject to the key financial terms,
            repayment schedule, and master terms &amp; conditions set forth in this document pack.
          </p>
        </div>

        <table class="matrix-table">
          <thead>
            <tr>
              <th>Business Loan Particulars</th>
              <th class="right">Sanctioned Value</th>
              <th>Repayment &amp; Deduction Summary</th>
              <th class="right">Verified Figures</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Sanctioned Loan Principal</td>
              <td class="right strong green">${escapeHtml(formatINR(loan.sanctionedAmount))}.00</td>
              <td>Processing Fee</td>
              <td class="right mono">${escapeHtml(formatINR(loan.processingFeeAmount))}.00</td>
            </tr>
            <tr>
              <td>Document Charges</td>
              <td class="right mono">${escapeHtml(formatINR(loan.documentChargesAmount))}.00</td>
              <td>Mandatory Insurance Charges</td>
              <td class="right mono">${escapeHtml(formatINR(loan.insuranceChargesAmount))}.00</td>
            </tr>
            <tr>
              <td>Total Upfront Deductions</td>
              <td class="right strong red">${escapeHtml(formatINR(loan.totalUpfrontDeductions))}.00</td>
              <td class="emerald-bg strong">Net Disbursed Amount</td>
              <td class="right emerald-bg strong green-lg">${escapeHtml(
                formatINR(loan.netDisbursementAmount)
              )}.00</td>
            </tr>
            <tr>
              <td>Repayment Collection Mode</td>
              <td class="right strong navy">${escapeHtml(loan.collectionFrequency.toUpperCase())} COLLECTION</td>
              <td>Disbursement Bank &amp; UTR</td>
              <td class="right mono">${escapeHtml(utrDisplay)}</td>
            </tr>
            <tr>
              <td>Loan Tenure &amp; Installments</td>
              <td class="right strong">${escapeHtml(loan.tenureUnits)} ${escapeHtml(
        unitPlural
      )} (${escapeHtml(schedule.rows.length)} EMIs)</td>
              <td>Installment (EMI) Amount</td>
              <td class="right strong navy-lg">${escapeHtml(formatINR(loan.exactEmiPerPeriod))}.00 / ${escapeHtml(
        unitSingular
      )}</td>
            </tr>
            <tr>
              <td>Interest Rate &amp; Type</td>
              <td class="right strong">${escapeHtml(loan.interestRateAnnual)}% p.a. (${escapeHtml(
        loan.interestType
      )})</td>
              <td>Total Interest Payable</td>
              <td class="right strong">${escapeHtml(formatINR(schedule.totalInterest))}.00</td>
            </tr>
            <tr>
              <td>Installment Start / End Date</td>
              <td class="right mono">${escapeHtml(loan.installmentStartDate)} to ${escapeHtml(
        loan.installmentEndDate
      )}</td>
              <td>Total Repayable Amount</td>
              <td class="right strong navy">${escapeHtml(formatINR(schedule.totalPayable))}.00</td>
            </tr>
            <tr>
              <td>Originated CRO Employee ID</td>
              <td class="right">${escapeHtml(loan.originatingCroName)} (${escapeHtml(
        loan.originatingCroId
      )})</td>
              <td>Verified By Credit / Branch Manager</td>
              <td class="right strong navy">${escapeHtml(
                loan.bmSanctionedBy || loan.cmReviewedBy || 'Authorised Officer'
              )}</td>
            </tr>
          </tbody>
        </table>

        <div class="regulatory-box">
          <div class="reg-heading">Mandatory Regulatory Terms Printed on Business Loan Sanction Letter:</div>
          <p>
            <strong>1. Official Printed Receipts Only:</strong> Borrowers must collect an official printed
            Collection Receipt or Advance Collection Receipt from the Customer Relationship Officer (CRO) for every
            installment payment made. Unreceipted cash handovers will not be credited.
          </p>
          <p>
            <strong>2. 3-Step Pre-Closure Rule:</strong> Early loan closure requires CRO initiation, Branch Manager
            zero-dues verification, and final Admin approval to issue the official Settlement Letter &amp; No Objection
            Certificate (NOC).
          </p>
          <p>
            <strong>3. Bank Transfer Audit:</strong> Approved funds are remitted directly to the borrower's verified
            bank account (${escapeHtml(loan.customerBankName)}, A/C: ${escapeHtml(
        loan.customerBankAccountNo
      )}, IFSC: ${escapeHtml(loan.customerBankIfsc)}).
          </p>
        </div>

        ${renderSignatureBlock(loan)}
      </section>
    `
    : '';

  const scheduleRowsHtml = schedule.rows
    .map((row) => {
      const badge = formatInstallmentStatus(row.status);
      return `
        <tr>
          <td class="center mono">${row.installmentNo}</td>
          <td class="center mono">${escapeHtml(row.dueDate)}</td>
          <td class="right mono">${escapeHtml(formatINR(row.openingPrincipal))}</td>
          <td class="right mono">${escapeHtml(formatINR(row.principalComponent))}</td>
          <td class="right mono">${escapeHtml(formatINR(row.interestComponent))}</td>
          <td class="right mono strong navy">${escapeHtml(formatINR(row.emiAmount))}</td>
          <td class="right mono">${escapeHtml(formatINR(row.closingPrincipal))}</td>
          <td class="center"><span class="badge ${badge.cls}">${badge.label}</span></td>
        </tr>
      `;
    })
    .join('');

  const scheduleSectionHtml = includeSchedule
    ? `
      ${section === 'all' ? '<div class="page-break"></div>' : ''}
      <section class="print-section">
        ${renderDocumentHeader(
          loan,
          'REPAYMENT SCHEDULE',
          `Amortized Installment Repayment Schedule (${loan.collectionFrequency} • ${schedule.rows.length} Installments)`
        )}

        <div class="kpi-strip">
          <div class="kpi-cell">
            <span>Loan Principal</span>
            <strong>${escapeHtml(formatINR(schedule.totalPrincipal))}</strong>
          </div>
          <div class="kpi-cell">
            <span>Total Interest</span>
            <strong>${escapeHtml(formatINR(schedule.totalInterest))}</strong>
          </div>
          <div class="kpi-cell">
            <span>Total Repayable</span>
            <strong>${escapeHtml(formatINR(schedule.totalPayable))}</strong>
          </div>
          <div class="kpi-cell">
            <span>Paid Installments</span>
            <strong class="green">${schedule.paidCount} / ${schedule.rows.length}</strong>
          </div>
          <div class="kpi-cell">
            <span>Remaining Balance</span>
            <strong class="red">${escapeHtml(formatINR(schedule.remainingAmount))}</strong>
          </div>
          <div class="kpi-cell">
            <span>Next Due Date</span>
            <strong>${escapeHtml(schedule.nextDueDate || 'Settled')}</strong>
          </div>
        </div>

        <table class="schedule-table">
          <thead>
            <tr>
              <th class="center">#</th>
              <th class="center">Due Date</th>
              <th class="right">Opening Principal</th>
              <th class="right">Principal</th>
              <th class="right">Interest</th>
              <th class="right">Installment (EMI)</th>
              <th class="right">Closing Balance</th>
              <th class="center">Status</th>
            </tr>
          </thead>
          <tbody>
            ${scheduleRowsHtml}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="3" class="strong navy">GRAND TOTAL (${schedule.rows.length} INSTALLMENTS)</td>
              <td class="right mono strong">${escapeHtml(formatINR(schedule.totalPrincipal))}</td>
              <td class="right mono strong">${escapeHtml(formatINR(schedule.totalInterest))}</td>
              <td class="right mono strong navy">${escapeHtml(formatINR(schedule.totalPayable))}</td>
              <td class="right mono strong">₹0</td>
              <td class="center strong">${schedule.paidCount} Paid</td>
            </tr>
          </tfoot>
        </table>

        ${renderSignatureBlock(
          loan,
          'Note: Installment due dates reflect the sanctioned repayment calendar. Borrowers must obtain an official printed receipt for each payment.'
        )}
      </section>
    `
    : '';

  const delinquentList =
    language === 'ta'
      ? DELINQUENT_HANDLING_CHARGES.ta.map((d) => ({ ...d, langLabel: 'TA' }))
      : DELINQUENT_HANDLING_CHARGES.en.map((d) => ({ ...d, langLabel: 'EN' }));

  const clausesHtml = LOAN_TERMS_28_CLAUSES.map((clause) => {
    if (language === 'bilingual') {
      return `
        <div class="clause-card">
          <div class="clause-head">
            <span class="clause-num">${clause.number}</span>
            <div>
              <strong>${escapeHtml(clause.titleEn)}</strong>
              <span class="clause-title-ta"> / ${escapeHtml(clause.titleTa)}</span>
            </div>
          </div>
          <div class="clause-bilingual">
            <div>
              <span class="lang-tag">ENGLISH</span>
              <p>${escapeHtml(clause.textEn)}</p>
            </div>
            <div class="bilingual-divider">
              <span class="lang-tag">தமிழ்</span>
              <p>${escapeHtml(clause.textTa)}</p>
            </div>
          </div>
        </div>
      `;
    }
    const title = language === 'ta' ? clause.titleTa : clause.titleEn;
    const body = language === 'ta' ? clause.textTa : clause.textEn;
    return `
      <div class="clause-card">
        <div class="clause-head">
          <span class="clause-num">${clause.number}</span>
          <strong>${escapeHtml(title)}</strong>
        </div>
        <p class="clause-body">${escapeHtml(body)}</p>
      </div>
    `;
  }).join('');

  const declarations =
    language === 'ta' ? ELECTRONIC_RECORD_DECLARATIONS.ta : ELECTRONIC_RECORD_DECLARATIONS.en;
  const declarationsHtml = declarations
    .map(
      (dec) => `
      <div class="decl-item">
        <span class="decl-num">${dec.clauseNo}</span>
        <p>${escapeHtml(dec.text)}</p>
      </div>
    `
    )
    .join('');

  const termsSectionHtml = includeTerms
    ? `
      ${section === 'all' ? '<div class="page-break"></div>' : ''}
      <section class="print-section">
        ${renderDocumentHeader(
          loan,
          `ESSENTIAL T&C (${LOAN_TERMS_28_CLAUSES.length} CLAUSES)`,
          language === 'ta'
            ? `வணிக கடன் முக்கிய விதிகள் மற்றும் நிபந்தனைகள் (${LOAN_TERMS_28_CLAUSES.length} சட்டப்பூர்வ பிரிவுகள்)`
            : `Essential Terms & Conditions Applicable to Business Loan Facility (${LOAN_TERMS_28_CLAUSES.length} Clauses)`
        )}

        <div class="regulatory-box">
          <div class="reg-heading">
            ${
              language === 'ta'
                ? 'வணிக கடன் கட்டாய விதிகள் & தாமத கட்டண அட்டவணை:'
                : 'Mandatory Business Loan Operating Covenants & Handling Charges:'
            }
          </div>
          <p>
            <strong>1. Official Receipt Verification:</strong> Installment repayments are recognized solely against an
            official system-generated Goldenleaf Collection / Advance Receipt bearing Receipt Number.
          </p>
          <p>
            <strong>2. Pre-Closure &amp; NOC Protocol:</strong> Complete early closure follows the 3-step maker-checker
            cycle (CRO Request → Branch Manager Zero-Dues Check → Admin NOC Issuance).
          </p>
          <p>
            <strong>3. Governing Law &amp; Grievance Redressal:</strong> Governed by Indian Contract Act, 1872 and RBI
            Master Directions. Principal Nodal Officer contact: ${escapeHtml(
              SANCTION_TEMPLATE_METADATA.contactEmail
            )} / ${escapeHtml(SANCTION_TEMPLATE_METADATA.customerCareNo)}.
          </p>
        </div>

        <table class="schedule-table charges-table">
          <thead>
            <tr>
              <th class="center">Rule</th>
              <th>Handling / Notice Charge Schedule</th>
              <th class="right">Applicable Fee</th>
            </tr>
          </thead>
          <tbody>
            ${delinquentList
              .map(
                (item) => `
              <tr>
                <td class="center mono">${item.rule}</td>
                <td>${escapeHtml(item.description)}</td>
                <td class="right strong">${escapeHtml(item.fee)}</td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>

        <div class="section-label">
          ${
            language === 'ta'
              ? 'பிரிவு A: 28 சட்டப்பூர்வ கடன் விதிகள் மற்றும் நிபந்தனைகள்'
              : 'Section A: Standard Master Loan Terms & Conditions (Clauses 1 to 28)'
          }
        </div>
        <div class="clauses-wrap">
          ${clausesHtml}
        </div>

        <div class="section-label">
          ${
            language === 'ta'
              ? 'பிரிவு B: தகவல் தொழில்நுட்பச் சட்டம் 2000 - மின்னணு உறுதிமொழி'
              : 'Section B: Information Technology Act, 2000 Electronic Declarations'
          }
        </div>
        <div class="decl-box">
          ${declarationsHtml}
        </div>

        ${renderSignatureBlock(
          loan,
          'Declaration: I/We have read, understood in English/Tamil, and voluntarily accepted all 28 Terms & Conditions and the Repayment Schedule above.'
        )}
      </section>
    `
    : '';

  return `<!DOCTYPE html>
<html lang="${language === 'ta' ? 'ta' : 'en'}">
<head>
  <meta charset="UTF-8" />
  <title>Business Loan Document Pack - ${escapeHtml(loan.id)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 12mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      margin: 0;
      padding: 0;
      font-family: "Segoe UI", "Noto Sans Tamil", "Latha", "Nirmala UI", Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
      font-size: 10.5px;
      line-height: 1.45;
    }
    .print-section {
      width: 100%;
    }
    .page-break {
      page-break-before: always;
      break-before: page;
    }
    .doc-header {
      border-bottom: 2px solid #0B1F3A;
      padding-bottom: 8px;
      margin-bottom: 12px;
    }
    .doc-header-top {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
    }
    .brand-row {
      display: flex;
      align-items: center;
      gap: 7px;
    }
    .brand-dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: #D4AF37;
      display: inline-block;
    }
    .brand-title {
      margin: 0;
      font-size: 17px;
      font-weight: 900;
      color: #0B1F3A;
      letter-spacing: 0.3px;
    }
    .reg-line {
      margin: 3px 0 0 0;
      font-size: 9.5px;
      font-weight: 700;
      color: #475569;
    }
    .branch-line {
      margin: 2px 0 0 0;
      font-size: 9px;
      color: #64748B;
    }
    .doc-meta-box {
      border: 1px solid #CBD5E1;
      background: #F8FAFC;
      border-radius: 8px;
      padding: 6px 10px;
      text-align: right;
      flex-shrink: 0;
    }
    .doc-meta-badge {
      display: inline-block;
      background: #0B1F3A;
      color: #FFFFFF;
      font-family: "Courier New", monospace;
      font-weight: 700;
      font-size: 8.5px;
      padding: 2px 6px;
      border-radius: 4px;
      letter-spacing: 0.4px;
    }
    .doc-meta-id {
      margin-top: 3px;
      font-family: "Courier New", monospace;
      font-size: 11px;
      font-weight: 700;
      color: #0B1F3A;
    }
    .doc-meta-date {
      font-size: 9px;
      color: #64748B;
    }
    .doc-subtitle-bar {
      margin-top: 8px;
      padding-top: 6px;
      border-top: 1px solid #E2E8F0;
      text-align: center;
    }
    .doc-subtitle-bar h2 {
      margin: 0;
      font-size: 11.5px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: #0B1F3A;
    }
    .borrower-box {
      background: #F8FAFC;
      border: 1px solid #E2E8F0;
      border-radius: 8px;
      padding: 9px 12px;
      margin-bottom: 12px;
    }
    .borrower-box p {
      margin: 0;
    }
    .borrower-sub {
      margin-top: 4px !important;
      color: #475569;
      font-size: 9.8px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
    }
    thead {
      display: table-header-group;
    }
    tr {
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .matrix-table, .schedule-table {
      border: 1px solid #CBD5E1;
      margin-bottom: 12px;
    }
    .matrix-table th, .schedule-table th {
      background: #0B1F3A;
      color: #FFFFFF;
      font-size: 9px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      padding: 6px 8px;
      text-align: left;
      border: 1px solid #1E3A5F;
    }
    .matrix-table td, .schedule-table td {
      padding: 5.5px 8px;
      border: 1px solid #E2E8F0;
      font-size: 9.8px;
    }
    .matrix-table tbody tr:nth-child(even),
    .schedule-table tbody tr:nth-child(even) {
      background: #F8FAFC;
    }
    .schedule-table tfoot td {
      background: #FEF9E7;
      border-top: 2px solid #0B1F3A;
      padding: 6px 8px;
    }
    .right { text-align: right !important; }
    .center { text-align: center !important; }
    .mono { font-family: "Courier New", Courier, monospace; }
    .strong { font-weight: 700; }
    .navy { color: #0B1F3A; }
    .navy-lg { color: #0B1F3A; font-size: 11px; }
    .green { color: #047857; }
    .green-lg { color: #065F46; font-size: 11px; }
    .red { color: #B91C1C; }
    .emerald-bg { background: #ECFDF5 !important; }
    .kpi-strip {
      display: grid;
      grid-template-columns: repeat(6, 1fr);
      gap: 6px;
      margin-bottom: 10px;
    }
    .kpi-cell {
      border: 1px solid #CBD5E1;
      background: #F8FAFC;
      border-radius: 6px;
      padding: 6px 8px;
    }
    .kpi-cell span {
      display: block;
      font-size: 8px;
      font-weight: 700;
      text-transform: uppercase;
      color: #64748B;
    }
    .kpi-cell strong {
      display: block;
      margin-top: 2px;
      font-size: 10.5px;
      color: #0B1F3A;
    }
    .badge {
      display: inline-block;
      padding: 1.5px 6px;
      border-radius: 999px;
      font-size: 8.5px;
      font-weight: 700;
    }
    .badge-paid { background: #D1FAE5; color: #065F46; }
    .badge-overdue { background: #FEE2E2; color: #991B1B; }
    .badge-due { background: #FEF3C7; color: #92400E; }
    .badge-upcoming { background: #F1F5F9; color: #475569; }
    .regulatory-box {
      border: 1px solid #FCD34D;
      background: #FFFBEB;
      border-radius: 8px;
      padding: 8px 11px;
      margin-bottom: 12px;
      font-size: 9.5px;
      color: #1E293B;
    }
    .regulatory-box p { margin: 3px 0 0 0; }
    .reg-heading {
      font-weight: 800;
      text-transform: uppercase;
      color: #0B1F3A;
      font-size: 9.5px;
      letter-spacing: 0.3px;
    }
    .charges-table { margin-bottom: 14px; }
    .section-label {
      font-size: 10.5px;
      font-weight: 800;
      text-transform: uppercase;
      color: #0B1F3A;
      border-bottom: 1.5px solid #CBD5E1;
      padding-bottom: 4px;
      margin: 12px 0 8px 0;
    }
    .clauses-wrap {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin-bottom: 12px;
    }
    .clause-card {
      border: 1px solid #E2E8F0;
      border-radius: 6px;
      padding: 6px 9px;
      page-break-inside: avoid;
      break-inside: avoid;
      background: #FFFFFF;
    }
    .clause-head {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 9.8px;
      color: #0B1F3A;
      margin-bottom: 3px;
    }
    .clause-num {
      width: 16px;
      height: 16px;
      border-radius: 50%;
      background: #0B1F3A;
      color: #FFFFFF;
      font-size: 8.5px;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .clause-title-ta {
      font-weight: 600;
      color: #475569;
      font-size: 9.2px;
    }
    .clause-body {
      margin: 0 0 0 22px;
      font-size: 9.2px;
      color: #334155;
      text-align: justify;
    }
    .clause-bilingual {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      margin-left: 22px;
      font-size: 8.8px;
      color: #334155;
    }
    .clause-bilingual p { margin: 2px 0 0 0; }
    .bilingual-divider {
      border-left: 1px solid #E2E8F0;
      padding-left: 10px;
    }
    .lang-tag {
      font-size: 7.5px;
      font-weight: 800;
      color: #64748B;
      letter-spacing: 0.4px;
    }
    .decl-box {
      border: 1px solid #CBD5E1;
      background: #F8FAFC;
      border-radius: 8px;
      padding: 8px 10px;
      margin-bottom: 12px;
    }
    .decl-item {
      display: flex;
      align-items: flex-start;
      gap: 6px;
      margin-bottom: 5px;
      font-size: 9px;
      color: #334155;
    }
    .decl-item:last-child { margin-bottom: 0; }
    .decl-item p { margin: 0; }
    .decl-num {
      width: 14px;
      height: 14px;
      border-radius: 50%;
      background: #CBD5E1;
      color: #0F172A;
      font-size: 8px;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      margin-top: 1px;
    }
    .sig-note {
      font-size: 9px;
      font-style: italic;
      color: #475569;
      margin: 4px 0 8px 0;
    }
    .sig-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 14px;
      border-top: 2px solid #0B1F3A;
      padding-top: 10px;
      margin-top: 8px;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .sig-card {
      border: 1px solid #CBD5E1;
      background: #F8FAFC;
      border-radius: 8px;
      padding: 8px 10px;
      height: 110px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      text-align: center;
    }
    .sig-card-auth {
      border: 2px solid #0B1F3A;
      background: #FFFDF7;
    }
    .sig-role {
      font-size: 8px;
      font-weight: 700;
      text-transform: uppercase;
      color: #64748B;
    }
    .sig-role-auth { color: #0B1F3A; }
    .sig-line {
      border-bottom: 1px dashed #94A3B8;
      padding-bottom: 3px;
      font-size: 8.5px;
      color: #94A3B8;
      font-style: italic;
    }
    .sig-seal-wrap {
      display: flex;
      align-items: center;
      justify-content: center;
      margin: 2px 0;
    }
    .sig-seal-img {
      width: 66px;
      height: 66px;
      object-fit: contain;
    }
    .sig-name {
      font-size: 9.5px;
      font-weight: 700;
      color: #334155;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .sig-name-auth { color: #0B1F3A; }
  </style>
</head>
<body>
  ${sanctionSectionHtml}
  ${scheduleSectionHtml}
  ${termsSectionHtml}
</body>
</html>`;
}

/**
 * Opens an isolated print/Save-PDF window containing the requested Business Loan document sections.
 */
export function printBusinessLoanDocument(
  loan: BusinessLoanRecord,
  options: BusinessLoanPrintOptions = {}
): boolean {
  const html = buildBusinessLoanPrintHtml(loan, options);
  const printWindow = window.open('', '_blank', 'width=980,height=780');
  if (!printWindow) {
    window.print();
    return false;
  }

  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();

  const triggerPrint = () => {
    try {
      printWindow.focus();
      printWindow.print();
    } catch {
      window.print();
    }
  };

  if (printWindow.document.readyState === 'complete') {
    setTimeout(triggerPrint, 180);
  } else {
    printWindow.onload = () => setTimeout(triggerPrint, 180);
  }
  return true;
}
