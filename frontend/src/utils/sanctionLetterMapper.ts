// ──────────────────────────────────────────────────
// Golden Leaf Finance — Unified Loan Sanction Record Mapper
// Dynamically adapts the Master Sanction Letter / MID format across
// Gold Loans, Business Loans, Group Loans, and Credit Applications.
// ──────────────────────────────────────────────────

import type { SanctionLetterRecord } from '../types/sanctionLetter.types';
import type { CreditApplicant } from '../services/creditManagerService';
import type { BusinessLoanRecord } from '../types/businessLoan.types';
import type { GoldLoanRecord } from '../types/goldLoan.types';
import type { MonitoredLoan } from '../services/monitoringDataService';
import type { DetailedBranch } from '../services/branchService';
import { matchBranchId } from '../services/creditManagerService';
import { SANCTION_TEMPLATE_METADATA } from '../data/loanTermsData';

export interface DynamicSanctionClause {
  number: number;
  titleEn: string;
  titleTa: string;
  textEn: string;
  textTa: string;
}

function findBranch(branchIdOrName: string | undefined, branches: DetailedBranch[]): DetailedBranch | undefined {
  if (!branchIdOrName) return undefined;
  return branches.find(
    (b) =>
      matchBranchId(branchIdOrName, b.id) ||
      (b.code ? matchBranchId(branchIdOrName, b.code) : false) ||
      matchBranchId(branchIdOrName, b.name)
  );
}

function computeApproxApr(
  principal: number,
  upfrontFees: number,
  annualRate: number
): number {
  if (!principal || principal <= 0) return annualRate || 0;
  const feePct = (upfrontFees / principal) * 100;
  return Math.round((annualRate + feePct * 0.5) * 100) / 100;
}

function detectLoanCategoryFromProduct(product?: string, purpose?: string): 'gold' | 'business' | 'group' | 'standard' {
  const combined = `${product || ''} ${purpose || ''}`.toLowerCase();
  if (combined.includes('gold') || combined.includes('ornament') || combined.includes('jewel')) return 'gold';
  if (combined.includes('business') || combined.includes('vyapaar') || combined.includes('shop') || combined.includes('kirana')) return 'business';
  if (combined.includes('group') || combined.includes('jlg') || combined.includes('shg') || combined.includes('micro')) return 'group';
  return 'standard';
}

function formatFrequencyUnit(freq: BusinessLoanRecord['collectionFrequency'], count: number): string {
  const singular = count === 1;
  if (freq === 'Daily') return singular ? 'Day' : 'Days';
  if (freq === 'Weekly') return singular ? 'Week' : 'Weeks';
  if (freq === '15 Days') return singular ? '15-Day Cycle' : '15-Day Cycles';
  return singular ? 'Month' : 'Months';
}

/**
 * Builds the 10 Section-2 legal clauses dynamically populated for any loan.
 */
export function buildDynamicSanctionTermsClauses(doc: SanctionLetterRecord): DynamicSanctionClause[] {
  const coolingOffDays = doc.coolingOffDays ?? 15;
  const coolingOffFeeText =
    doc.coolingOffFeeText || 'proportionate processing and documentation charges disclosed in the KFS';
  const securityText =
    doc.securityDescription ||
    (doc.loanCategory === 'gold'
      ? 'Pledged gold ornaments held in Golden Leaf Safe Vault custody until full settlement.'
      : doc.loanCategory === 'business'
      ? 'Enterprise cash-flow & hypothecation of business stock/trade assets.'
      : doc.loanCategory === 'group'
      ? 'Unsecured Joint Liability Group (JLG) mutual guarantee.'
      : 'As stipulated in the Loan Particulars & Security Schedule.');
  const liabilityText =
    doc.groupOrCoBorrowerLiability ||
    (doc.loanCategory === 'group'
      ? `Joint and several JLG / Co-Borrower liability (${doc.coApplicant1Name || 'Group Members'}).`
      : doc.coApplicant1Name && doc.coApplicant1Name !== 'None' && doc.coApplicant1Name !== '—'
      ? `Joint and several liability with Co-applicant (${doc.coApplicant1Name}).`
      : 'Primary Borrower sole and continuing liability with registered Nominee record.');
  const carePhone = SANCTION_TEMPLATE_METADATA.customerCareNo;
  const careEmail = SANCTION_TEMPLATE_METADATA.contactEmail;
  const grievanceOfficer = doc.grievanceOfficerContact || 'Grievance Redressal Officer, Head Office Chennai';
  const jurisdictionCity = doc.jurisdictionCity || doc.place?.replace(/\s+GLFL$/i, '') || 'Chennai, Tamil Nadu';

  return [
    {
      number: 1,
      titleEn: 'Sanction, Purpose and End Use',
      titleTa: 'கடன் அனுமதி, நோக்கம் மற்றும் பயன்பாடு',
      textEn:
        'The loan shall not exceed the sanctioned amount and shall be used only for the approved purpose, never for speculative, capital market or unlawful activities.',
      textTa:
        'கடன் தொகை அனுமதிக்கப்பட்ட வரம்பிற்கு மிகாமல் இருக்க வேண்டும்; அங்கீகரிக்கப்பட்ட நோக்கத்திற்காக மட்டுமே பயன்படுத்தப்பட வேண்டும். ஊக வணிகம், பங்குச் சந்தை அல்லது சட்டவிரோத செயல்களுக்கு பயன்படுத்தக் கூடாது.',
    },
    {
      number: 2,
      titleEn: 'Disbursement and Cooling-off',
      titleTa: 'கடன் விநியோகம் மற்றும் ரத்து கால அவகாசம்',
      textEn: `The net amount shall be credited to the Borrower's bank account. The Borrower may exit within ${coolingOffDays} days of disbursement by repaying the principal and proportionate interest, plus ${coolingOffFeeText}.`,
      textTa: `நிகரத் தொகை கடன் பெறுபவரின் வங்கிக் கணக்கில் வரவு வைக்கப்படும். விநியோக நாளிலிருந்து ${coolingOffDays} நாட்களுக்குள் அசல், விகிதாச்சார வட்டி மற்றும் ${coolingOffFeeText} செலுத்தி கடனிலிருந்து வெளியேறலாம்.`,
    },
    {
      number: 3,
      titleEn: 'Repayment and Interest',
      titleTa: 'திருப்பிச் செலுத்துதல் மற்றும் வட்டி',
      textEn:
        'The Borrower shall pay each instalment on or before its due date. Interest is calculated as disclosed in the Key Facts Statement (KFS).',
      textTa:
        'கடன் பெறுபவர் ஒவ்வொரு தவணையையும் உரிய தேதிக்கு முன் அல்லது அன்று செலுத்த வேண்டும். முக்கிய தகவல் அறிக்கையில் (KFS) குறிப்பிடப்பட்டுள்ளபடி வட்டி கணக்கிடப்படும்.',
    },
    {
      number: 4,
      titleEn: 'Fees and Taxes',
      titleTa: 'கட்டணங்கள் மற்றும் வரிகள்',
      textEn:
        'Only the charges, taxes and levies disclosed in the KFS and this letter shall be payable.',
      textTa:
        'KFS மற்றும் இந்த அனுமதி கடிதத்தில் குறிப்பிடப்பட்டுள்ள கட்டணங்கள் மற்றும் வரிகள் மட்டுமே செலுத்தப்பட வேண்டும்.',
    },
    {
      number: 5,
      titleEn: 'Penal Charges',
      titleTa: 'தாமதக் கட்டணங்கள்',
      textEn:
        'Delayed payment attracts non-compounding penal charges on the overdue amount only. The Borrower shall keep sufficient balance for any payment mandate.',
      textTa:
        'தாமதமாக செலுத்தும் தவணைக்கு நிலுவைத் தொகையின் மீது மட்டுமே கூட்டு வட்டி இல்லாத தாமதக் கட்டணம் விதிக்கப்படும். வங்கி ஆணைகளுக்கு போதிய இருப்பு வைக்க வேண்டும்.',
    },
    {
      number: 6,
      titleEn: 'Prepayment and Closure',
      titleTa: 'முன்கூட்டிய அடைப்பு மற்றும் கணக்கு முடிவு',
      textEn:
        'The Borrower may prepay or foreclose subject to the Schedule. No prepayment penalty applies to microfinance loans. A No Objection / Loan Closure Certificate shall be issued after full repayment.',
      textTa:
        'அட்டவணையின்படி முன்கூட்டியே பகுதித் தொகை அல்லது முழு கடனையும் செலுத்தலாம். நுண்கடன்களுக்கு முன்கூட்டிய அடைப்புக் கட்டணம் இல்லை. முழு தொகை செலுத்தியதும் NOC சான்றிதழ் வழங்கப்படும்.',
    },
    {
      number: 7,
      titleEn: 'Security, Liability and Insurance',
      titleTa: 'பிணையம், பொறுப்பு மற்றும் காப்பீடு',
      textEn: `Security: ${securityText} Group or co-borrower liability: ${liabilityText} Insurance is optional and requires the Borrower's explicit consent.`,
      textTa: `பிணையம்: ${securityText} குழு / இணை-கடனாளர் பொறுப்பு: ${liabilityText} காப்பீடு கட்டாயமில்லை; வாடிக்கையாளர் சம்மதத்துடன் மட்டுமே வழங்கப்படும்.`,
    },
    {
      number: 8,
      titleEn: 'KYC and Borrower Covenants',
      titleTa: 'KYC மற்றும் கடன் பெறுபவர் உறுதிமொழிகள்',
      textEn:
        'The Borrower confirms that all KYC, income and business details are genuine and shall report any change within 30 days. Borrower and co-borrowers are jointly and severally liable for repayment.',
      textTa:
        'அனைத்து KYC, வருமான மற்றும் தொழில் விவரங்களும் உண்மையானவை என உறுதிப்படுத்துகிறோம்; மாற்றங்கள் ஏற்பட்டால் 30 நாட்களுக்குள் தெரிவிக்க வேண்டும். கடன் பெறுபவர் மற்றும் இணை விண்ணப்பதாரர்கள் கூட்டாகவும் தனித்தனியாகவும் பொறுப்பாவார்கள்.',
    },
    {
      number: 9,
      titleEn: 'Default, Credit Reporting and Recovery',
      titleTa: 'தவறுதல், கடன் அறிக்கை மற்றும் வசூல்',
      textEn:
        'Continued non-payment or material misrepresentation is an Event of Default. The Company may recall the loan, report to Credit Information Companies and recover dues only by lawful and fair means.',
      textTa:
        'தொடர்ந்து தவணை செலுத்தத் தவறுதல் அல்லது தவறான தகவல் அளித்தல் கடன் தவறுதலாகும். நிறுவனம் கடனை திரும்பப் பெறவும், கடன் தகவல் நிறுவனங்களுக்கு (CIC) அறிவிக்கவும், சட்டப்பூர்வ வழிகளில் மட்டுமே வசூலிக்கவும் உரிமை உண்டு.',
    },
    {
      number: 10,
      titleEn: 'Grievance Redressal and Jurisdiction',
      titleTa: 'குறைதீர்ப்பு மற்றும் சட்ட அதிகார வரம்பு',
      textEn: `Contact Customer Care (${carePhone} / ${careEmail}) or the Grievance Redressal Officer (${grievanceOfficer}). If unresolved within 30 days, the Borrower may approach the RBI Ombudsman under the Reserve Bank - Integrated Ombudsman Scheme. Courts at ${jurisdictionCity} have jurisdiction, subject to applicable law.`,
      textTa: `வாடிக்கையாளர் சேவை (${carePhone} / ${careEmail}) அல்லது குறைதீர்ப்பு அலுவலரை (${grievanceOfficer}) தொடர்பு கொள்ளலாம். 30 நாட்களுக்குள் தீர்வு கிடைக்காவிட்டால் RBI ஒருங்கிணைந்த குறைதீர்ப்பாளர் திட்டத்தின் கீழ் அணுகலாம். ${jurisdictionCity} நீதிமன்றங்கள் சட்ட அதிகார வரம்பிற்கு உட்பட்டவை.`,
    },
  ];
}

/**
 * Maps a Credit Manager applicant / Group Loan queue record to SanctionLetterRecord.
 */
export function mapCreditApplicantToSanctionRecord(
  app: CreditApplicant,
  branches: DetailedBranch[]
): Partial<SanctionLetterRecord> {
  const loanAmt = app.recommendedAmount || app.loanAmount || 0;
  const docCharges = Math.round(loanAmt * 0.02);
  const gst = Math.round(docCharges * 0.18);
  const lifeIns = Math.round(loanAmt * 0.008);
  const genIns = loanAmt > 0 ? 300 : 0;
  const totalDeductions = docCharges + gst + lifeIns + genIns;
  const net = Math.max(0, loanAmt - totalDeductions);
  const branch = findBranch(app.branchId, branches);
  const category = detectLoanCategoryFromProduct(app.loanProduct, app.loanPurpose);
  const isGroup = category === 'group';
  const tenureMonths = isGroup ? 12 : 24;
  const numberOfEmis = isGroup ? 50 : 24;
  const fixedRoi = 24.5;
  const city = branch?.city || 'Chennai';

  return {
    loanCategory: category,
    loanAccountNo: app.sanctionLetterNo || app.id,
    applicationFormNo: app.id,
    applicationDate: app.appliedDate || new Date().toLocaleDateString('en-GB'),
    sanctionDate: app.approvedAt ? app.approvedAt.slice(0, 10) : new Date().toLocaleDateString('en-GB'),
    place: branch ? `${branch.city.toUpperCase()} GLFL` : 'CHENNAI GLFL',
    branchName: branch ? branch.name : app.branchId || 'Branch Office',
    branchCode: branch?.code || app.branchId,

    applicantName: app.customerName,
    applicantPhone: app.phone || '—',
    applicantAddress: app.address || branch?.name || '—',
    applicantPan: app.panNumber || 'Not provided',
    applicantAadhaarMasked: app.aadhaarNumber || 'XXXX-XXXX-XXXX',

    coApplicant1Name: app.fatherOrSpouseName || 'None',
    coApplicant1Relation: 'Co-Borrower',
    coApplicant2Name: app.nomineeName || 'None',
    coApplicant2Relation: app.nomineeRelation || 'Nominee',

    loanProduct: app.loanProduct || (isGroup ? 'Group Microfinance Loan (JLG)' : 'Standard Loan / Vyapaar Vriddhi'),
    loanPurpose: app.loanPurpose || 'RETAIL TRADE & WORKING CAPITAL',
    fixedRoi,
    roiBasis: 'Fixed',
    aprPercent: computeApproxApr(loanAmt, docCharges + lifeIns + genIns, fixedRoi),
    gstRatePercent: 18,
    loanAmount: loanAmt,
    tenureMonths,
    tenureDisplay: isGroup ? '50 weeks' : `${tenureMonths} months`,
    numberOfEmis,
    tentativeEmiAmount: app.proposedEmi || (loanAmt > 0 ? Math.round(loanAmt / (isGroup ? 45 : 20)) : 0),

    documentationCharges: docCharges,
    gstOnCharges: gst,
    lifeInsurancePremium: lifeIns,
    generalInsurancePremium: genIns,
    stampDutyCharges: 0,
    totalChargesDeducted: totalDeductions,
    existingLoanForeclosureAmount: 0,
    netDisbursementAmount: net,

    repaymentMode: isGroup ? 'Centre Meeting Cash / UPI / NACH' : 'NACH (National Automated Clearing House)',
    repaymentFrequency: isGroup ? 'Weekly' : 'Monthly',
    emiDueDate: 3,
    dueDateText: isGroup ? 'Weekly Collection Day' : '3rd of every month',
    moratorium: 'NO (Not Applicable)',

    penalChargesText: '2% per month of the unpaid EMI or Rs. 300 whichever is higher',
    chequeBounceChargesText: '₹500 + GST (or 7.5% of unpaid EMI, min ₹400 / max ₹1,000)',
    swapChargesText: '₹500 + GST',
    foreclosureChargesText: isGroup
      ? 'Nil prepayment / foreclosure charges (Microfinance / JLG norm)'
      : '4% of principal outstanding + GST (Nil for Micro & Small loans)',
    foreclosureLockInDays: isGroup ? 0 : 180,
    partPaymentChargesText: isGroup ? 'Nil charges' : '4% of Principal Outstanding + GST',
    bounceNoticeFeeText: '₹750 + GST',
    undeliveredNoticeFeeText: '₹1,700 + GST',
    auctionNoticeFeeText: category === 'gold' ? '₹300 + GST' : 'Not applicable (Unsecured)',
    recallNoticeFeeText: '₹200 + GST',

    coolingOffDays: 15,
    coolingOffFeeText: 'proportionate processing & documentation charges',
    securityDescription: isGroup
      ? 'Unsecured Microfinance / Joint Liability Group (JLG) facility.'
      : 'Clean / Business Cash-Flow backed facility.',
    groupOrCoBorrowerLiability: isGroup
      ? `Joint & several JLG group liability (${app.fatherOrSpouseName || 'Co-Borrower'}).`
      : `Joint & several liability with Co-Applicant (${app.fatherOrSpouseName || 'Co-Borrower'}).`,
    grievanceOfficerContact: `${branch?.name || 'HO Chennai'} (${SANCTION_TEMPLATE_METADATA.contactEmail})`,
    jurisdictionCity: city,

    authorisedOfficerName: app.approvedBy?.split(' (')[0] || 'Authorized Signatory',
    authorisedOfficerEmpId: 'GLF-OFFICER',

    isElectronicallySigned: true,
    eSignTimestamp: `${app.appliedDate || new Date().toLocaleDateString('en-GB')} 04:30 PM`,
    eSignOtpReference: `OTP-${(app.customerId || app.id).replace(/[^0-9]/g, '').slice(0, 6) || 'SECURE'}`,
    eSignSignerName: app.customerName,
  };
}

/**
 * Maps a BusinessLoanRecord dynamically to the unified SanctionLetterRecord format.
 */
export function mapBusinessLoanToSanctionRecord(
  loan: BusinessLoanRecord,
  branches: DetailedBranch[]
): Partial<SanctionLetterRecord> {
  const branch = findBranch(loan.branchId || loan.branchName, branches);
  const city = branch?.city || 'Chennai';
  const freqUnit = formatFrequencyUnit(loan.collectionFrequency, loan.tenureUnits);
  const totalInst = loan.totalInstallmentsCount || loan.tenureUnits || 1;
  const approxMonths =
    loan.collectionFrequency === 'Daily'
      ? Math.max(1, Math.round(loan.tenureUnits / 30))
      : loan.collectionFrequency === 'Weekly'
      ? Math.max(1, Math.round(loan.tenureUnits / 4))
      : loan.collectionFrequency === '15 Days'
      ? Math.max(1, Math.round(loan.tenureUnits / 2))
      : loan.tenureUnits;

  const docAndProcCharges =
    loan.combinedProcessingDocFeeAmount ??
    ((loan.processingFeeAmount || 0) + (loan.documentChargesAmount || 0));
  const gstCharges = loan.applicableTaxAmount || 0;
  const insurance = loan.insuranceChargesAmount || 0;
  const totalDeducted = loan.totalUpfrontDeductions || docAndProcCharges + gstCharges + insurance;

  return {
    loanCategory: 'business',
    loanAccountNo: loan.id,
    applicationFormNo: loan.id,
    applicationDate: String(loan.createdAt || '').slice(0, 10) || new Date().toLocaleDateString('en-GB'),
    sanctionDate: loan.bmSanctionedAt
      ? loan.bmSanctionedAt.slice(0, 10)
      : String(loan.createdAt || '').slice(0, 10) || new Date().toLocaleDateString('en-GB'),
    place: `${city.toUpperCase()} GLFL`,
    branchName: branch?.name || loan.branchName || 'Branch Office',
    branchCode: branch?.code || loan.branchId,

    applicantName: loan.customerName,
    applicantPhone: loan.primaryMobile,
    applicantAddress: `${loan.shopAddress || loan.residentialAddress}${loan.pinCode ? ` - ${loan.pinCode}` : ''}`,
    applicantPan: loan.panNumber || 'Not provided',
    applicantAadhaarMasked: loan.aadhaarNumber || 'XXXX-XXXX-XXXX',

    coApplicant1Name: loan.coApplicant?.fullName || loan.fatherOrSpouseName || 'None',
    coApplicant1Relation: loan.coApplicant?.relationship || 'Co-Applicant / Guarantor',
    coApplicant2Name: 'None',
    coApplicant2Relation: '—',

    loanProduct: `Business Loan — ${loan.businessCategory}`,
    loanPurpose: `${loan.businessName} (${loan.businessCategory})`,
    fixedRoi: loan.interestRateAnnual || 24,
    roiBasis: loan.interestType === 'REDUCING' ? 'Reducing' : 'Fixed Flat',
    aprPercent: computeApproxApr(loan.sanctionedAmount, totalDeducted, loan.interestRateAnnual || 24),
    gstRatePercent: 0,
    loanAmount: loan.sanctionedAmount,
    tenureMonths: approxMonths,
    tenureDisplay: `${loan.tenureUnits} ${freqUnit}`,
    numberOfEmis: totalInst,
    tentativeEmiAmount: loan.exactEmiPerPeriod,
    totalPayableAmount: loan.totalRepayableAmount,

    documentationCharges: docAndProcCharges,
    gstOnCharges: gstCharges,
    lifeInsurancePremium: insurance,
    generalInsurancePremium: 0,
    stampDutyCharges: 0,
    totalChargesDeducted: totalDeducted,
    existingLoanForeclosureAmount: 0,
    netDisbursementAmount: loan.netDisbursementAmount,

    repaymentMode: `${loan.disbursementMode || 'NEFT'} / Official CRO Printed Receipt & UPI`,
    repaymentFrequency: loan.collectionFrequency,
    emiDueDate: 3,
    dueDateText: `${loan.installmentStartDate || 'Scheduled'} to ${loan.installmentEndDate || 'End'} (${loan.collectionFrequency})`,
    moratorium: 'NO (Not Applicable)',

    penalChargesText: '2% per month of the unpaid instalment or ₹300 whichever is higher',
    chequeBounceChargesText: '₹500 + GST',
    swapChargesText: '₹500 + GST',
    foreclosureChargesText: 'Nil to 4% of principal outstanding subject to zero-dues Admin NOC clearance',
    foreclosureLockInDays: 90,
    partPaymentChargesText: 'As per Business Loan Pre-Closure Schedule',
    bounceNoticeFeeText: '₹750 + GST',
    undeliveredNoticeFeeText: '₹1,700 + GST',
    auctionNoticeFeeText: 'Not applicable (Unsecured Business Loan)',
    recallNoticeFeeText: '₹200 + GST',

    coolingOffDays: 15,
    coolingOffFeeText: 'proportionate processing & documentation fees',
    securityDescription: `Business enterprise cash-flow & trade stock at ${loan.businessName} (${loan.premisesType}).`,
    groupOrCoBorrowerLiability: `Joint & several liability with Co-Applicant ${loan.coApplicant?.fullName || '—'} (${loan.coApplicant?.relationship || 'Guarantor'}).`,
    grievanceOfficerContact: `Customer Care ${SANCTION_TEMPLATE_METADATA.customerCareNo} (${SANCTION_TEMPLATE_METADATA.contactEmail})`,
    jurisdictionCity: city,

    loanSpecificDetails: [
      { label: 'Enterprise / Shop Name', value: loan.businessName },
      { label: 'Disbursement Bank & A/C', value: `${loan.customerBankName} • ${loan.customerBankAccountNo} (${loan.customerBankIfsc})` },
      { label: 'Disbursement Mode / UTR', value: loan.adminDisbursementUtr ? `${loan.disbursementMode || 'NEFT'} • ${loan.adminDisbursementUtr}` : `${loan.disbursementMode || 'NEFT'} • Pending` },
      { label: 'Total Repayable (Principal + Interest)', value: `₹${Math.round(loan.totalRepayableAmount || 0).toLocaleString('en-IN')}.00` },
    ],

    authorisedOfficerName: loan.bmSanctionedBy || loan.cmReviewedBy || 'Authorized Signatory',
    authorisedOfficerEmpId: loan.originatingCroId || 'GLF-BM',
    creditManagerName: loan.cmReviewedBy,
    branchManagerName: loan.bmSanctionedBy,

    isElectronicallySigned: true,
    eSignTimestamp: loan.bmSanctionedAt || loan.createdAt,
    eSignOtpReference: `OTP-${loan.id.replace(/[^0-9]/g, '').slice(-6) || 'BIZ99'}`,
    eSignSignerName: loan.customerName,
  };
}

/**
 * Maps a GoldLoanRecord dynamically to the unified SanctionLetterRecord format.
 */
export function mapGoldLoanToSanctionRecord(
  loan: GoldLoanRecord,
  branches: DetailedBranch[]
): Partial<SanctionLetterRecord> {
  const branch = findBranch(loan.branchId || loan.branchName, branches);
  const city = branch?.city || 'Chennai';
  const isBullet = loan.repaymentScheme.toLowerCase().includes('bullet');
  const numInstalments = isBullet ? 1 : loan.tenureMonths || 12;
  const ornamentList = loan.items.map((i) => `${i.ornamentType} (${i.caratPurity})`).join(', ') || 'Gold Ornaments';
  const appraiserFee = loan.appraiserFeeAmount || 0;
  const processingFee = loan.processingFeeAmount || 0;
  const taxAmt = loan.applicableTaxAmount || 0;
  const docFee = appraiserFee + processingFee + taxAmt;
  const netDisb =
    loan.netDisbursedAmount > 0
      ? loan.netDisbursedAmount
      : Math.max(0, loan.sanctionedLoanAmount - docFee);

  return {
    loanCategory: 'gold',
    loanAccountNo: loan.id,
    applicationFormNo: loan.tamperProofPacketSerialNo || loan.id,
    applicationDate: String(loan.createdAt || '').slice(0, 10) || new Date().toLocaleDateString('en-GB'),
    sanctionDate: loan.adminApprovedAt
      ? loan.adminApprovedAt.slice(0, 10)
      : String(loan.createdAt || '').slice(0, 10) || new Date().toLocaleDateString('en-GB'),
    place: `${city.toUpperCase()} GLFL`,
    branchName: branch?.name || loan.branchName || 'Branch Office',
    branchCode: branch?.code || loan.branchId,

    applicantName: loan.customerName,
    applicantPhone: loan.customerMobile || '—',
    applicantAddress: loan.customerAddress || branch?.name || '—',
    applicantPan: loan.panNumber || 'Not provided',
    applicantAadhaarMasked: loan.aadhaarNumber || 'XXXX-XXXX-XXXX',

    coApplicant1Name: loan.nomineeName || 'None',
    coApplicant1Relation: loan.nomineeRelationship || 'Nominee',
    coApplicant2Name: 'None',
    coApplicant2Relation: '—',

    loanProduct: `Gold Loan — ${loan.repaymentScheme}`,
    loanPurpose: `Gold Jewellery Pledge (${ornamentList})`,
    fixedRoi: loan.interestRateAnnual || 12,
    roiBasis: 'Fixed / Reducing Simple Interest',
    aprPercent: computeApproxApr(loan.sanctionedLoanAmount, docFee, loan.interestRateAnnual || 12),
    gstRatePercent: 0,
    loanAmount: loan.sanctionedLoanAmount,
    tenureMonths: loan.tenureMonths || 12,
    tenureDisplay: `${loan.tenureMonths || 12} months`,
    numberOfEmis: numInstalments,
    tentativeEmiAmount: isBullet ? loan.sanctionedLoanAmount : loan.monthlyInterestAmount,

    documentationCharges: appraiserFee + processingFee,
    gstOnCharges: taxAmt,
    lifeInsurancePremium: 0,
    generalInsurancePremium: 0,
    stampDutyCharges: 0,
    totalChargesDeducted: docFee,
    existingLoanForeclosureAmount: 0,
    netDisbursementAmount: netDisb,

    repaymentMode: 'Branch Vault Counter Cash / UPI / NEFT Transfer',
    repaymentFrequency: loan.repaymentScheme,
    emiDueDate: 3,
    dueDateText: isBullet ? `Maturity Date: ${loan.maturityDate}` : `Monthly Interest Servicing (Maturity: ${loan.maturityDate})`,
    moratorium: 'NO (Not Applicable)',

    penalChargesText: '2% p.a. additional penal charge on overdue interest/principal',
    chequeBounceChargesText: '₹400 + GST (if bank cheque presented)',
    swapChargesText: 'Not applicable',
    foreclosureChargesText: 'Nil prepayment / release charge upon paying principal & pro-rata interest',
    foreclosureLockInDays: 0,
    partPaymentChargesText: 'Nil part-release / partial principal repayment charge',
    bounceNoticeFeeText: '₹750 + GST',
    undeliveredNoticeFeeText: '₹1,700 + GST',
    auctionNoticeFeeText: '₹300 + GST',
    recallNoticeFeeText: '₹200 + GST',

    coolingOffDays: 15,
    coolingOffFeeText: 'appraiser verification charge (packet sealed in Dual-Custody Vault)',
    securityDescription: `Pledged gold ornaments (${loan.totalQuantity} pc(s), Gross ${loan.totalGrossWeightGrams}g / Net ${loan.totalNetWeightGrams}g, Packet ${loan.tamperProofPacketSerialNo}) stored in Dual-Custody Safe Vault.`,
    groupOrCoBorrowerLiability: `Primary Borrower pledge liability with registered Nominee (${loan.nomineeName || '—'}, ${loan.nomineeRelationship || 'Nominee'}).`,
    grievanceOfficerContact: `Customer Care ${SANCTION_TEMPLATE_METADATA.customerCareNo} (${SANCTION_TEMPLATE_METADATA.contactEmail})`,
    jurisdictionCity: city,

    loanSpecificDetails: [
      { label: 'Pledged Ornaments', value: ornamentList },
      { label: 'Gold Weight (Gross / Net)', value: `${loan.totalGrossWeightGrams}g Gross / ${loan.totalNetWeightGrams}g Net (${loan.totalQuantity} Items)` },
      { label: 'Vault & Packet Serial', value: `${loan.tamperProofPacketSerialNo} • ${loan.safeVaultLocation?.safeNumber || 'SAFE-01'} / ${loan.safeVaultLocation?.rackCabinet || 'RACK-A'}` },
      { label: 'Disposal / UTR Reference', value: loan.adminUtrReference || 'Pending Disposal' },
    ],

    authorisedOfficerName:
      loan.adminApprovedByName ||
      loan.dualCustodySignoff?.branchManagerName ||
      loan.dualCustodySignoff?.creditManagerName ||
      'Authorized Signatory',
    authorisedOfficerEmpId: loan.referringEmployeeId || 'GLF-GOLD-APPRAISER',

    isElectronicallySigned: true,
    eSignTimestamp: loan.adminApprovedAt || loan.createdAt,
    eSignOtpReference: `OTP-${loan.id.replace(/[^0-9]/g, '').slice(-6) || 'GOLD'}`,
    eSignSignerName: loan.customerName,
  };
}

/**
 * Extended shape accepting MonitoredLoan plus optional runtime group/center/officer metadata.
 */
export type MonitoredLoanInput = MonitoredLoan & {
  groupName?: string;
  centerName?: string;
  agentName?: string;
  agentId?: string;
  totalWeeks?: number;
  paidWeeks?: number;
};

/**
 * Maps a generic MonitoredLoan (Group / Ledger active loans) to SanctionLetterRecord.
 */
export function mapMonitoredLoanToSanctionRecord(
  loan: MonitoredLoanInput,
  branches: DetailedBranch[]
): Partial<SanctionLetterRecord> {
  const branch = findBranch(loan.branchId || loan.branchName, branches);
  const city = branch?.city || 'Chennai';
  const category = detectLoanCategoryFromProduct(loan.planName, loan.groupName);
  const isGroup = category === 'group' || Boolean(loan.groupName) || /group|jlg/i.test(loan.planName || '');
  const principal = loan.principalAmount || 0;
  const docCharges = Math.round(principal * 0.02);
  const gst = Math.round(docCharges * 0.18);
  const totalDed = docCharges + gst;
  const totalWeeks = loan.tenorWeeks ?? loan.totalWeeks ?? 50;
  const completedWeeks = loan.weeksCompleted ?? loan.paidWeeks ?? 0;
  const frequency = loan.repaymentFrequency || 'Weekly';

  return {
    loanCategory: isGroup ? 'group' : category,
    loanAccountNo: loan.id,
    applicationFormNo: loan.id,
    applicationDate: loan.startDate || new Date().toLocaleDateString('en-GB'),
    sanctionDate: loan.startDate || new Date().toLocaleDateString('en-GB'),
    place: `${city.toUpperCase()} GLFL`,
    branchName: branch?.name || loan.branchName || 'Branch Office',
    branchCode: branch?.code || loan.branchId,

    applicantName: loan.customerName,
    applicantPhone: '—',
    applicantAddress: loan.centerName ? `${loan.centerName}, ${loan.branchName || city}` : loan.branchName || city,
    applicantPan: 'On KYC File',
    applicantAadhaarMasked: 'XXXX-XXXX-XXXX',

    coApplicant1Name: loan.groupName ? `Group Member (${loan.groupName})` : 'None',
    coApplicant1Relation: isGroup ? 'JLG / Group Co-Borrower' : 'Co-Borrower',
    coApplicant2Name: 'None',
    coApplicant2Relation: '—',

    loanProduct: loan.planName || (isGroup ? 'Group Microfinance Loan (JLG)' : 'Standard Loan'),
    loanPurpose: loan.groupName ? `Group Income Generation (${loan.groupName})` : 'Income Generation / Working Capital',
    fixedRoi: 24.0,
    roiBasis: 'Fixed',
    aprPercent: computeApproxApr(principal, totalDed, 24.0),
    gstRatePercent: 18,
    loanAmount: principal,
    tenureMonths: Math.max(1, Math.round(totalWeeks / 4)),
    tenureDisplay: `${totalWeeks} weeks`,
    numberOfEmis: totalWeeks,
    tentativeEmiAmount: loan.weeklyAmount || 0,

    documentationCharges: docCharges,
    gstOnCharges: gst,
    lifeInsurancePremium: 0,
    generalInsurancePremium: 0,
    stampDutyCharges: 0,
    totalChargesDeducted: totalDed,
    existingLoanForeclosureAmount: 0,
    netDisbursementAmount: Math.max(0, principal - totalDed),

    repaymentMode: loan.disbursementMode || 'Centre Collection Cash / UPI / Printed Receipt',
    repaymentFrequency: frequency,
    emiDueDate: 3,
    dueDateText: `${frequency} Instalment (${completedWeeks}/${totalWeeks} weeks tracked)`,
    moratorium: 'NO (Not Applicable)',

    penalChargesText: '2% per month of unpaid instalment or ₹300 whichever is higher',
    chequeBounceChargesText: '₹400 + GST',
    swapChargesText: '₹500 + GST',
    foreclosureChargesText: 'Nil foreclosure penalty (Microfinance / JLG norm)',
    foreclosureLockInDays: 0,
    partPaymentChargesText: 'Nil charges',
    bounceNoticeFeeText: '₹750 + GST',
    undeliveredNoticeFeeText: '₹1,700 + GST',
    auctionNoticeFeeText: 'Not applicable (Unsecured Group Loan)',
    recallNoticeFeeText: '₹200 + GST',

    coolingOffDays: 15,
    coolingOffFeeText: 'proportionate processing & documentation fees',
    securityDescription: isGroup
      ? `Joint Liability Group (${loan.groupName || 'Center Group'}) mutual guarantee.`
      : 'Standard Borrower & Co-Borrower undertaking.',
    groupOrCoBorrowerLiability: loan.groupName
      ? `Joint & several liability under ${loan.groupName} (${loan.centerName || branch?.name || 'Branch'}).`
      : 'Borrower & Co-Borrower joint liability.',
    grievanceOfficerContact: `Customer Care ${SANCTION_TEMPLATE_METADATA.customerCareNo} (${SANCTION_TEMPLATE_METADATA.contactEmail})`,
    jurisdictionCity: city,

    loanSpecificDetails: [
      ...(loan.centerName ? [{ label: 'Center Name', value: loan.centerName }] : []),
      ...(loan.groupName ? [{ label: 'Collection Group', value: loan.groupName }] : []),
      ...(loan.agentName ? [{ label: 'Assigned CRO', value: loan.agentName }] : []),
      ...(loan.disbursementUtr ? [{ label: 'Disbursement UTR', value: loan.disbursementUtr }] : []),
    ],

    authorisedOfficerName: 'Branch Manager / Authorized Signatory',
    authorisedOfficerEmpId: loan.agentId || 'GLF-OFFICER',
    isElectronicallySigned: true,
    eSignTimestamp: loan.startDate,
    eSignOtpReference: `OTP-${loan.id.replace(/[^0-9]/g, '').slice(-6) || 'GRP'}`,
    eSignSignerName: loan.customerName,
  };
}
