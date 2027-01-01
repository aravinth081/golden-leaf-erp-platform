// ──────────────────────────────────────────────────
// Golden Leaf Finance — Business Loan Official Print & PDF HTML Template
// Self-contained A4 template: Sanction Letter & KFS + Repayment Schedule + 28 Terms & Conditions
// ──────────────────────────────────────────────────

import type { BusinessLoanRecord } from '../types/businessLoan.types';
import type { SanctionLetterRecord } from '../types/sanctionLetter.types';
import {
  ELECTRONIC_RECORD_DECLARATIONS,
  SANCTION_TEMPLATE_METADATA,
} from '../data/loanTermsData';
import {
  generateBusinessLoanSchedule,
  type BusinessInstallmentStatus,
  type BusinessLoanDocLanguage,
  type BusinessLoanDocumentSection,
} from './businessLoanSchedule';
import { OFFICIAL_SEAL_DATA_URL } from './officialSealDataUrl';
import { GOLDEN_LEAF_LOGO_DATA_URL } from './logoDataUrl';
import { getStoredBranches } from '../services/branchService';
import {
  buildDynamicSanctionTermsClauses,
  mapBusinessLoanToSanctionRecord,
} from './sanctionLetterMapper';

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

function renderSignatureBlock(
  loan: BusinessLoanRecord,
  headingNote?: string,
  mapped?: SanctionLetterRecord,
  language: BusinessLoanDocLanguage = 'en'
): string {
  const isTa = language === 'ta';
  const sanctionDate =
    mapped?.sanctionDate ||
    (loan.bmSanctionedAt ? loan.bmSanctionedAt.slice(0, 10) : String(loan.createdAt || '').slice(0, 10));
  const coApplicantName = mapped?.coApplicant1Name || loan.coApplicant?.fullName || (isTa ? 'இல்லை' : 'None');

  return `
    ${headingNote ? `<p class="sig-note">${escapeHtml(headingNote)}</p>` : ''}
    <div class="sig-grid">
      <div class="sig-card" style="text-align:center;">
        <div style="text-align:left;">
          <div class="sig-name">${isTa ? 'பெயர்' : 'Name'}: ${escapeHtml(loan.customerName)}</div>
          <div class="sig-meta">${isTa ? 'தேதி' : 'Date'}: ${escapeHtml(sanctionDate)}</div>
        </div>
        <div style="margin-top:34px;border-top:1px solid #475569;padding-top:5px;">
          <div class="sig-role" style="margin-bottom:0;">${isTa ? 'வாடிக்கையாளர்' : 'Customer'}</div>
        </div>
      </div>
      <div class="sig-card" style="text-align:center;">
        <div style="text-align:left;">
          <div class="sig-name">${isTa ? 'பெயர்' : 'Name'}: ${escapeHtml(coApplicantName)}</div>
          <div class="sig-meta">${isTa ? 'தேதி' : 'Date'}: ${escapeHtml(sanctionDate)}</div>
        </div>
        <div style="margin-top:34px;border-top:1px solid #475569;padding-top:5px;">
          <div class="sig-role" style="margin-bottom:0;">${isTa ? 'இணை விண்ணப்பதாரர்' : 'Co-applicant'}</div>
        </div>
      </div>
      <div class="sig-card sig-card-auth">
        <div class="sig-role sig-role-auth">${isTa ? 'கோல்டன் லீஃப் பைனான்ஸ் லிமிடெட் சார்பாக' : 'For Golden Leaf Finance Limited'}</div>
        <div class="sig-seal-wrap">
          <img class="sig-seal-img" src="${OFFICIAL_SEAL_DATA_URL}" alt="Golden Leaf Finance Official Seal" />
        </div>
        <div style="width:100%;border-top:1px solid #475569;padding-top:5px;">
          <div class="sig-role" style="margin-bottom:0;">${isTa ? 'அங்கீகரித்தவர்' : 'Authorised By'}</div>
          <div class="sig-meta">${isTa ? 'கோல்டன் லீஃப் பைனான்ஸ்' : 'Golden Leaf Finance'}</div>
        </div>
      </div>
    </div>
  `;
}

function renderDocumentHeader(
  loan: BusinessLoanRecord,
  badgeText: string,
  subtitle: string,
  language: BusinessLoanDocLanguage = 'en'
): string {
  const isTa = language === 'ta';
  const sanctionDate = loan.bmSanctionedAt
    ? loan.bmSanctionedAt.slice(0, 10)
    : loan.createdAt
    ? String(loan.createdAt).slice(0, 10)
    : new Date().toISOString().slice(0, 10);

  return `
    <header class="doc-header">
      <div class="master-banner">
        <div class="master-logo">
          <img src="${GOLDEN_LEAF_LOGO_DATA_URL}" alt="Golden Leaf Finance Logo" />
        </div>
        <div class="master-company">
          <h1 class="brand-title">${isTa ? 'கோல்டன் லீஃப் பைனான்ஸ் லிமிடெட்' : 'GOLDEN LEAF FINANCE LIMITED'}</h1>
          <p class="reg-line">Email: <strong>${escapeHtml(SANCTION_TEMPLATE_METADATA.contactEmail)}</strong></p>
          <p class="branch-line">
            ${escapeHtml(loan.branchName)} | ${escapeHtml(SANCTION_TEMPLATE_METADATA.companyRegEn)}
          </p>
        </div>
        <div class="master-ref">
          <div class="doc-meta-badge">${escapeHtml(badgeText)}</div>
          <div class="doc-meta-id">${isTa ? 'கணக்கு எண்' : 'A/C'}: ${escapeHtml(loan.id)}</div>
          <div class="doc-meta-date">${isTa ? 'தேதி' : 'Date'}: ${escapeHtml(sanctionDate)}</div>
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
  const branches = getStoredBranches();
  const mapped = mapBusinessLoanToSanctionRecord(loan, branches) as SanctionLetterRecord;
  const dynamicClauses = buildDynamicSanctionTermsClauses(mapped);

  const isTa = language === 'ta';
  const includeSanction = section === 'all' || section === 'sanction';
  const includeSchedule = section === 'all' || section === 'schedule';
  const includeTerms = section === 'all' || section === 'terms';

  const sanctionSectionHtml = includeSanction
    ? `
      <section class="print-section">
        ${renderDocumentHeader(
          loan,
          isTa ? 'கடன் அனுமதி குறிப்பு' : 'LOAN SANCTION REFERENCE',
          isTa
            ? 'கட்டண அட்டவணை மற்றும் கடன் அனுமதி கடிதம் / மிக முக்கியமான ஆவணம் (MID)'
            : 'SCHEDULE OF CHARGES CUM SANCTION LETTER / MOST IMPORTANT DOCUMENT (MID)',
          language
        )}

        <div class="borrower-box">
          <p>
            <strong>${isTa ? `${escapeHtml(mapped.applicantName)} அவர்களுக்குப் பொருந்தும் விதிகள்` : `Terms applicable to ${escapeHtml(mapped.applicantName)}`}</strong>
            (${isTa ? 'விண்ணப்ப எண்' : 'Application No'}: <strong>${escapeHtml(mapped.applicationFormNo)}</strong>)
          </p>
          <p class="borrower-sub">
            <strong>${isTa ? 'ஒழுங்குமுறை அறிவிப்பு மற்றும் விருப்ப காப்பீடு:' : 'Regulatory Notice and Voluntary Insurance:'}</strong> ${
              isTa
                ? 'காப்பீடு கட்டாயமில்லை; வாடிக்கையாளர்கள் தானாக முன்வந்து தேர்வு செய்தால் மட்டுமே வழங்கப்படும். கடன் ரத்து செய்யப்பட்டால், இணைக்கப்பட்ட காப்பீடும் காப்பீட்டு நிறுவனத்தின் விதிப்படி ரத்து செய்யப்படும். RBI/IRDAI விதிகளின்படி அனுமதிக்கப்பட்ட சேவைக் கட்டணத்தை கோல்டன் லீஃப் பைனான்ஸ் பெறலாம்.'
                : "Insurance is not mandatory and is offered only to borrowers who voluntarily opt for it. If the loan is cancelled, the linked policy will be cancelled as per the insurer's terms. Golden Leaf Finance may receive facilitation fees as permitted under applicable RBI/IRDAI guidelines."
            }
          </p>
        </div>

        <div class="section-label">${isTa ? 'பிரிவு 1: கடன் விவரங்கள் மற்றும் கட்டண அட்டவணை' : 'SECTION 1: LOAN PARTICULARS AND SCHEDULE OF CHARGES'}</div>

        <table class="matrix-table">
          <thead>
            <tr>
              <th style="width:60%;">${isTa ? 'கடன் விவரங்கள் & கட்டணப் பட்டியல்' : 'Loan Details &amp; Charge Particulars'}</th>
              <th class="right" style="width:40%;color:#F5D061;">${isTa ? 'விவரங்கள் / தொகை (₹)' : 'Particulars / Amount (INR)'}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td colspan="2" style="background:#FAF8F3;font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;color:#0B1F3A;border-left:4px solid #D4AF37;">${isTa ? 'கடன் விவரங்கள்' : 'Loan Details'}</td>
            </tr>
            <tr>
              <td>${isTa ? 'விண்ணப்பதாரர் பெயர்' : 'Name of Applicant'}</td>
              <td class="right strong">${escapeHtml(mapped.applicantName)}</td>
            </tr>
            <tr>
              <td>${isTa ? 'இணை விண்ணப்பதாரர் 1' : 'Co-applicant 1'}</td>
              <td class="right strong">${escapeHtml(mapped.coApplicant1Name || (isTa ? 'இல்லை' : 'None'))}</td>
            </tr>
            <tr>
              <td>${isTa ? 'இணை விண்ணப்பதாரர் 2' : 'Co-applicant 2'}</td>
              <td class="right strong">${escapeHtml(mapped.coApplicant2Name || (isTa ? 'இல்லை' : 'None'))}</td>
            </tr>
            <tr>
              <td>${isTa ? 'கடன் கணக்கு எண்' : 'Loan Account Number'}</td>
              <td class="right mono strong">${escapeHtml(mapped.loanAccountNo)}</td>
            </tr>
            <tr>
              <td>${isTa ? 'கடன் திட்டம்' : 'Loan Product / Scheme'}</td>
              <td class="right strong">${escapeHtml(mapped.loanProduct)}</td>
            </tr>
            <tr>
              <td>${isTa ? 'கடன் காலம்' : 'Tenure'}</td>
              <td class="right strong">${escapeHtml(mapped.tenureDisplay || `${mapped.tenureMonths} months`)}</td>
            </tr>
            <tr>
              <td>${isTa ? 'திரும்பச் செலுத்தும் முறை' : 'Repayment Frequency'}</td>
              <td class="right strong">${escapeHtml(mapped.repaymentFrequency)}</td>
            </tr>
            <tr>
              <td>${isTa ? 'தவணைகளின் எண்ணிக்கை' : 'No. of Instalments'}</td>
              <td class="right mono strong">${escapeHtml(mapped.numberOfEmis)}</td>
            </tr>
            <tr>
              <td>${isTa ? 'தவணைத் தொகை (EMI)' : 'Instalment Amount (EMI)'}</td>
              <td class="right strong navy">${escapeHtml(formatINR(mapped.tentativeEmiAmount))}.00</td>
            </tr>
            <tr>
              <td>${isTa ? 'கடனின் நோக்கம்' : 'Loan Purpose'}</td>
              <td class="right strong">${escapeHtml(mapped.loanPurpose)}</td>
            </tr>
            <tr>
              <td colspan="2" style="background:#FAF8F3;font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;color:#0B1F3A;border-left:4px solid #0B1F3A;">${isTa ? 'வட்டி விகிதம் மற்றும் கட்டணங்கள்' : 'Rate and Charges'}</td>
            </tr>
            <tr>
              <td>${isTa ? `வட்டி விகிதம் (${escapeHtml(mapped.roiBasis || 'Fixed')}, குறைந்தபட்ச இருப்பு)` : `Rate of Interest (${escapeHtml(mapped.roiBasis || 'Fixed')}, reducing balance)`}</td>
              <td class="right strong green">${escapeHtml(mapped.fixedRoi)}% ${isTa ? 'ஆண்டுக்கு' : 'p.a.'}</td>
            </tr>
            <tr>
              <td>${isTa ? 'ஆண்டு சதவீத விகிதம் (APR)' : 'Annual Percentage Rate (APR)'}</td>
              <td class="right strong navy">${escapeHtml(mapped.aprPercent ?? mapped.fixedRoi)}% ${isTa ? 'ஆண்டுக்கு' : 'p.a.'}</td>
            </tr>
            <tr>
              <td class="strong navy">${isTa ? 'அனுமதிக்கப்பட்ட கடன் தொகை (A)' : 'Loan Amount Sanctioned (A)'}</td>
              <td class="right strong green">${escapeHtml(formatINR(mapped.loanAmount))}.00</td>
            </tr>
            <tr>
              <td>${isTa ? 'ஆவண மற்றும் பதிவு கட்டணங்கள்' : 'Documentation and Enrolment Charges'}</td>
              <td class="right mono">${escapeHtml(formatINR(mapped.documentationCharges))}.00</td>
            </tr>
            <tr>
              <td>${isTa ? `ஆவண கட்டணத்தின் மீதான GST (${escapeHtml(mapped.gstRatePercent ?? 0)}%)` : `GST on Documentation (${escapeHtml(mapped.gstRatePercent ?? 0)}%)`}</td>
              <td class="right mono">${escapeHtml(formatINR(mapped.gstOnCharges))}.00</td>
            </tr>
            <tr>
              <td>${isTa ? 'ஆயுள் காப்பீட்டுத் தொகை (விருப்பம்)' : 'Life Insurance Premium (optional)'}</td>
              <td class="right mono">${escapeHtml(formatINR(mapped.lifeInsurancePremium))}.00</td>
            </tr>
            <tr>
              <td>${isTa ? 'பொதுக் காப்பீட்டுத் தொகை (விருப்பம்)' : 'General Insurance Premium (optional)'}</td>
              <td class="right mono">${escapeHtml(formatINR(mapped.generalInsurancePremium))}.00</td>
            </tr>
            <tr>
              <td>${isTa ? 'முத்திரைத்தாள் கட்டணம்' : 'Stamp Duty'}</td>
              <td class="right mono">${escapeHtml(formatINR(mapped.stampDutyCharges))}.00</td>
            </tr>
            <tr>
              <td class="kfs-rose-row strong red">${isTa ? 'மொத்த பிடித்தம் செய்யப்பட்ட கட்டணங்கள் (B)' : 'Total Charges Deducted (B)'}</td>
              <td class="kfs-rose-row right strong red mono">${escapeHtml(formatINR(mapped.totalChargesDeducted))}.00</td>
            </tr>
            <tr>
              <td>${isTa ? 'பழைய கடன் முன்-முடிப்புத் தொகை (C)' : 'Foreclosure of Existing Loan (C)'}</td>
              <td class="right mono">${escapeHtml(formatINR(mapped.existingLoanForeclosureAmount))}.00</td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <td class="emerald-bg strong" style="border-top:2px solid #059669;color:#064E3B;text-transform:uppercase;">${isTa ? 'வழங்கப்படும் நிகர கடன் தொகை (A − B − C)' : 'Net Disbursement Payable (A &minus; B &minus; C)'}</td>
              <td class="right emerald-bg strong green-lg mono" style="border-top:2px solid #059669;white-space:nowrap;">${escapeHtml(formatINR(mapped.netDisbursementAmount))}.00</td>
            </tr>
          </tfoot>
        </table>

        <table class="matrix-table">
          <thead>
            <tr>
              <th style="width: 40%;">${isTa ? 'பிற கட்டணங்கள் மற்றும் கடன் விதிகள்' : 'OTHER CHARGES AND LOAN TERMS — Term'}</th>
              <th>${isTa ? 'விவரங்கள்' : 'Details'}</th>
            </tr>
          </thead>
          <tbody>
            <tr><td class="strong">${isTa ? 'திரும்பச் செலுத்தும் முறை' : 'Repayment Mode'}</td><td>${escapeHtml(mapped.repaymentMode)}</td></tr>
            <tr><td class="strong">${isTa ? 'தவணைத் தேதி' : 'Due Date'}</td><td>${escapeHtml(mapped.dueDateText || (isTa ? 'அட்டவணைப்படி' : 'As per schedule'))}</td></tr>
            <tr><td class="strong">${isTa ? 'தாமதத்திற்கான அபராதக் கட்டணம்' : 'Penal Charges for Delay'}</td><td>${escapeHtml(mapped.penalChargesText)}${isTa ? ' (நிலுவைத் தொகைக்கு மட்டும்)' : ', on the overdue amount only'}</td></tr>
            <tr><td class="strong">${isTa ? 'காசோலை மறுப்பு கட்டணம்' : 'Cheque / Mandate Bounce'}</td><td>${escapeHtml(mapped.chequeBounceChargesText)}</td></tr>
            <tr><td class="strong">${isTa ? 'காசோலை / ECS மாற்றக் கட்டணம்' : 'Cheque / ECS Swap'}</td><td>${escapeHtml(mapped.swapChargesText)}</td></tr>
            <tr><td class="strong">${isTa ? 'லாக்-இன் காலம்' : 'Lock-in Period'}</td><td>${escapeHtml(mapped.foreclosureLockInDays)} ${isTa ? 'நாட்கள்' : 'Days'}</td></tr>
            <tr><td class="strong">${isTa ? 'முன்கூட்டியே கடன் முடிப்பு & பகுதி செலுத்துதல்' : 'Foreclosure and Part-payment'}</td><td>${escapeHtml(mapped.foreclosureChargesText)}</td></tr>
            <tr><td class="strong">${isTa ? 'நிலுவை அறிவிப்பு (நேரடி)' : 'Overdue notice delivered, no publication'}</td><td>${escapeHtml(mapped.bounceNoticeFeeText || '₹750 + GST')}</td></tr>
            <tr><td class="strong">${isTa ? 'நிலுவை அறிவிப்பு (பத்திரிகை)' : 'Overdue notice undelivered, publication needed'}</td><td>${escapeHtml(mapped.undeliveredNoticeFeeText || '₹1,700 + GST')}</td></tr>
            <tr><td class="strong">${isTa ? 'ஏல அறிவிப்பு (அடமான கடன்கள்)' : 'Auction notice (secured loans only)'}</td><td>${escapeHtml(mapped.auctionNoticeFeeText || (isTa ? 'பொருந்தாது' : 'Not applicable'))}</td></tr>
            <tr><td class="strong">${isTa ? 'கடன் திரும்பப் பெறும் அறிவிப்பு' : 'Loan recall notice'}</td><td>${escapeHtml(mapped.recallNoticeFeeText || '₹200 + GST')}</td></tr>
          </tbody>
        </table>

        <div class="regulatory-box">
          <strong>${isTa ? 'சட்டப்பூர்வ குறிப்பு:' : 'Statutory Note:'}</strong> ${
            isTa
              ? `வெற்று காசோலைகளை வழங்க வேண்டாம். அனைத்து காசோலைகளும் <strong>கோல்டன் லீஃப் பைனான்ஸ் லிமிடெட்</strong> பெயரில் "Account Payee Only" எனக் குறிப்பிட்டு கடன் கணக்கு எண் <strong class="mono">${escapeHtml(mapped.loanAccountNo)}</strong> எழுதி வழங்கப்பட வேண்டும்.`
              : `Do not issue blank cheques. All cheques must be Account Payee only, in favour of <strong>Golden Leaf Finance Limited</strong>, quoting Loan Account No. <strong class="mono">${escapeHtml(mapped.loanAccountNo)}</strong>.`
          }
        </div>

        <div class="auth-seal-strip">
          <div>
            <div class="strong navy">${isTa ? 'கோல்டன் லீஃப் பைனான்ஸ் லிமிடெட் மூலம் அனுமதிக்கப்பட்டு அங்கீகரிக்கப்பட்டது' : 'SANCTIONED AND AUTHORISED BY GOLDEN LEAF FINANCE LIMITED'}</div>
            <div style="margin-top:4px;">${isTa ? 'அங்கீகரிக்கப்பட்ட அதிகாரி' : 'Authorised Signatory'}: <strong>${escapeHtml(mapped.authorisedOfficerName)}</strong> &nbsp;|&nbsp; ${isTa ? 'பணியாளர் எண்' : 'Emp ID'}: <strong class="mono">${escapeHtml(mapped.authorisedOfficerEmpId)}</strong> &nbsp;|&nbsp; ${isTa ? 'கையொப்பம்' : 'Signature'}: _________________</div>
          </div>
          <img class="sig-seal-img" src="${OFFICIAL_SEAL_DATA_URL}" alt="Golden Leaf Finance Official Seal" />
        </div>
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
          isTa ? 'திரும்பச் செலுத்தும் அட்டவணை' : 'REPAYMENT SCHEDULE',
          isTa
            ? `தவணை திரும்பச் செலுத்தும் அட்டவணை (${loan.collectionFrequency} • ${schedule.rows.length} தவணைகள்)`
            : `Amortized Installment Repayment Schedule (${loan.collectionFrequency} • ${schedule.rows.length} Installments)`,
          language
        )}

        <div class="kpi-strip">
          <div class="kpi-cell">
            <span>${isTa ? 'கடன் அசல்' : 'Loan Principal'}</span>
            <strong>${escapeHtml(formatINR(schedule.totalPrincipal))}</strong>
          </div>
          <div class="kpi-cell">
            <span>${isTa ? 'மொத்த வட்டி' : 'Total Interest'}</span>
            <strong>${escapeHtml(formatINR(schedule.totalInterest))}</strong>
          </div>
          <div class="kpi-cell">
            <span>${isTa ? 'மொத்த திருப்பிச் செலுத்தல்' : 'Total Repayable'}</span>
            <strong>${escapeHtml(formatINR(schedule.totalPayable))}</strong>
          </div>
          <div class="kpi-cell">
            <span>${isTa ? 'செலுத்திய தவணைகள்' : 'Paid Installments'}</span>
            <strong class="green">${schedule.paidCount} / ${schedule.rows.length}</strong>
          </div>
          <div class="kpi-cell">
            <span>${isTa ? 'மீதமுள்ள தொகை' : 'Remaining Balance'}</span>
            <strong class="red">${escapeHtml(formatINR(schedule.remainingAmount))}</strong>
          </div>
          <div class="kpi-cell">
            <span>${isTa ? 'அடுத்த தவணைத் தேதி' : 'Next Due Date'}</span>
            <strong>${escapeHtml(schedule.nextDueDate || (isTa ? 'முடிந்தது' : 'Settled'))}</strong>
          </div>
        </div>

        <table class="schedule-table">
          <thead>
            <tr>
              <th class="center">#</th>
              <th class="center">${isTa ? 'தவணைத் தேதி' : 'Due Date'}</th>
              <th class="right">${isTa ? 'ஆரம்ப அசல்' : 'Opening Principal'}</th>
              <th class="right">${isTa ? 'அசல்' : 'Principal'}</th>
              <th class="right">${isTa ? 'வட்டி' : 'Interest'}</th>
              <th class="right">${isTa ? 'தவணை (EMI)' : 'Installment (EMI)'}</th>
              <th class="right">${isTa ? 'மீதி அசல்' : 'Closing Balance'}</th>
              <th class="center">${isTa ? 'நிலை' : 'Status'}</th>
            </tr>
          </thead>
          <tbody>
            ${scheduleRowsHtml}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="3" class="strong navy">${isTa ? `மொத்தம் (${schedule.rows.length} தவணைகள்)` : `GRAND TOTAL (${schedule.rows.length} INSTALLMENTS)`}</td>
              <td class="right mono strong">${escapeHtml(formatINR(schedule.totalPrincipal))}</td>
              <td class="right mono strong">${escapeHtml(formatINR(schedule.totalInterest))}</td>
              <td class="right mono strong navy">${escapeHtml(formatINR(schedule.totalPayable))}</td>
              <td class="right mono strong">₹0</td>
              <td class="center strong">${schedule.paidCount} ${isTa ? 'செலுத்தப்பட்டது' : 'Paid'}</td>
            </tr>
          </tfoot>
        </table>

        ${renderSignatureBlock(
          loan,
          isTa
            ? 'குறிப்பு: தவணைத் தேதிகள் அனுமதிக்கப்பட்ட கால அட்டவணையைப் பின்பற்றுகின்றன. ஒவ்வொரு கட்டணத்திற்கும் அதிகாரப்பூர்வ ரசீது பெறவும்.'
            : 'Note: Installment due dates reflect the sanctioned repayment calendar. Borrowers must obtain an official printed receipt for each payment.',
          mapped,
          language
        )}
      </section>
    `
    : '';

  const clausesHtml = dynamicClauses.map((clause) => {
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
        <span class="decl-num">(${dec.clauseNo})</span>
        <p>${escapeHtml(dec.text)}</p>
      </div>
    `
    )
    .join('');

  const explainedLang =
    language === 'ta' ? 'Tamil (தமிழ்)' : language === 'bilingual' ? 'English & Tamil' : 'English';

  const termsSectionHtml = includeTerms
    ? `
      ${section === 'all' ? '<div class="page-break"></div>' : ''}
      <section class="print-section">
        <div class="section-label">${isTa ? 'பிரிவு 2: கடன் அனுமதி விதிகள் மற்றும் நிபந்தனைகள்' : 'SECTION 2: SANCTION TERMS AND CONDITIONS'}</div>
        <p style="margin:4px 0 8px 0; color:#475569; font-size:9.5px;">${isTa ? 'இந்திய ஒப்பந்தச் சட்டம், 1872 மற்றும் பொருந்தக்கூடிய ரிசர்வ் வங்கி வழிகாட்டுதல்களுக்கு உட்பட்டது.' : 'Governed by the Indian Contract Act, 1872 and applicable RBI directions.'}</p>
        <p style="margin:0 0 8px 0;"><strong>${isTa ? `அன்புள்ள ${escapeHtml(mapped.applicantName)},` : `Dear ${escapeHtml(mapped.applicantName)},`}</strong><br/>${
          isTa
            ? `உங்கள் கடன் விண்ணப்பம் <strong>${escapeHtml(mapped.applicationFormNo)}</strong> அடிப்படையில், கீழ்க்கண்ட நிபந்தனைகளுக்கு உட்பட்டு கோல்டன் லீஃப் பைனான்ஸ் லிமிடெட் உங்கள் கடனை அனுமதிக்கிறது.`
            : `With reference to your loan application <strong>${escapeHtml(mapped.applicationFormNo)}</strong>, Golden Leaf Finance Limited is pleased to sanction your loan on the following terms.`
        }</p>

        <div class="clauses-wrap">
          ${clausesHtml}
        </div>

        <div class="section-label" style="margin-top:10px;">${isTa ? 'பிரிவு 3: மின்னணு உறுதிமொழிகள் (IT ACT, 2000)' : 'SECTION 3: ELECTRONIC DECLARATIONS (IT ACT, 2000)'}</div>
        <div class="decl-box">
          ${declarationsHtml}
        </div>

        <div class="section-label" style="margin-top:10px;">${isTa ? 'ஒப்புதல் (ACKNOWLEDGEMENT)' : 'ACKNOWLEDGEMENT'}</div>
        ${renderSignatureBlock(
          loan,
          isTa
            ? `கையொப்பமிடுவதற்கு முன் கவனமாகப் படிக்கவும். இந்த அனுமதி கடிதம் மற்றும் KFS நகலைப் பெற்று, ${explainedLang} மொழியில் விளக்கப்பட்டு புரிந்துகொண்டதை உறுதிப்படுத்துகிறேன்/றோம்.`
            : `Please read carefully before signing. I/We confirm receiving a copy of this Sanction Letter and the KFS, explained to me/us in ${explainedLang}.`,
          mapped,
          language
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
    .kfs-summary-strip {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
      margin-bottom: 10px;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .kfs-tile {
      border: 1px solid #CBD5E1;
      background: #FAF8F3;
      border-radius: 6px;
      padding: 6px 9px;
    }
    .kfs-tile-rose {
      border-color: #FECDD3;
      background: #FFF1F2;
    }
    .kfs-tile-emerald {
      border: 1.5px solid #10B981;
      background: #ECFDF5;
    }
    .kfs-tile span {
      display: block;
      font-size: 8px;
      font-weight: 700;
      text-transform: uppercase;
      color: #64748B;
      letter-spacing: 0.3px;
    }
    .kfs-tile strong {
      display: block;
      margin-top: 2px;
      font-size: 11px;
      color: #0B1F3A;
    }
    .kfs-card {
      border: 1px solid #CBD5E1;
      border-radius: 6px;
      overflow: hidden;
      margin-bottom: 10px;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .kfs-card-head {
      background: #FAF8F3;
      border-bottom: 1px solid #CBD5E1;
      padding: 6px 10px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 9.2px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      color: #0B1F3A;
    }
    .kfs-head-gold { border-left: 4px solid #D4AF37; }
    .kfs-head-navy { border-left: 4px solid #0B1F3A; }
    .kfs-profile-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
    }
    .kfs-profile-cell {
      padding: 5.5px 10px;
      border-bottom: 1px solid #E2E8F0;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      font-size: 9.6px;
    }
    .kfs-profile-cell:nth-child(even) {
      border-left: 1px solid #E2E8F0;
    }
    .kfs-profile-cell span { color: #64748B; }
    .kfs-cell-alt { background: #F8FAFC; }
    .kfs-ledger-table th {
      background: #F1F5F9;
      color: #475569;
      font-size: 8.6px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.35px;
      padding: 5.5px 10px;
      text-align: left;
      border-bottom: 1px solid #CBD5E1;
    }
    .kfs-ledger-table td {
      padding: 5px 10px;
      border-bottom: 1px solid #E2E8F0;
      font-size: 9.6px;
    }
    .kfs-ledger-table tbody tr:nth-child(even) { background: #F8FAFC; }
    .kfs-ivory-row { background: #FAF8F3 !important; }
    .kfs-rose-row { background: #FFF1F2 !important; }
    .kfs-ledger-table tfoot td {
      border-top: 2px solid #059669;
      padding: 6.5px 10px;
      font-size: 10px;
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
    .master-banner {
      display: grid;
      grid-template-columns: 74px 1fr 195px;
      border: 1.5px solid #0B1F3A;
      border-radius: 8px;
      overflow: hidden;
      align-items: stretch;
    }
    .master-logo {
      padding: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
      border-right: 1px solid #CBD5E1;
      background: #FFFFFF;
    }
    .master-logo img {
      width: 52px;
      height: 52px;
      object-fit: contain;
    }
    .master-company {
      padding: 8px 12px;
      background: #FAF8F3;
      border-right: 1px solid #CBD5E1;
    }
    .master-ref {
      padding: 8px 10px;
      background: #0B1F3A;
      color: #FFFFFF;
      display: flex;
      flex-direction: column;
      justify-content: center;
    }
    .master-ref .doc-meta-badge { color: #F5D061; background: transparent; padding: 0; }
    .master-ref .doc-meta-id { color: #FFFFFF; }
    .master-ref .doc-meta-date { color: #E2E8F0; }
    .dual-tables {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      margin-bottom: 10px;
    }
    .auth-seal-strip {
      border: 1px solid #CBD5E1;
      border-radius: 8px;
      padding: 8px 12px;
      background: #FAF8F3;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-top: 8px;
    }
    .sig-meta { font-size: 9px; color: #475569; margin: 4px 0; }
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
