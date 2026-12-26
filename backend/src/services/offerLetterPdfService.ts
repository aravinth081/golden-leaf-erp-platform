// ──────────────────────────────────────────────────
// Golden Leaf Finance — Automated Official Offer Letter PDF Service (A4 Multi-Page)
// Generates crisp, selectable-text A4 PDFs with Corporate Header, Clauses 1-10,
// Candidate Acceptance Block, QR Verification Reference, and Annexure A (CTC Breakdown)
// ──────────────────────────────────────────────────

import crypto from 'crypto';

export interface BackendCompanySignatoryConfig {
  companyName: string;
  registeredOfficeAddress: string;
  officialEmail: string;
  officialPhone?: string;
  officialWebsite?: string;
  cinNumber?: string;
  gstNumber?: string;
  rbiNbfcRegistration?: string;
  authorizedSignatoryName: string;
  authorizedSignatoryDesignation: string;
}

export interface BackendOfferSalaryAnnexure {
  baseMonthly: number;
  hraMonthly: number;
  specialAllowanceMonthly: number;
  conveyanceAllowanceMonthly: number;
  otherAllowancesMonthly: number;
  variableIncentiveMonthly: number;
  monthlyGross: number;
  employerPfMonthly: number;
  employerEsiMonthly: number;
  employeePfMonthly: number;
  employeeEsiMonthly: number;
  professionalTaxMonthly: number;
  totalDeductionsMonthly: number;
  netMonthlyTakeHome: number;
  annualCtc: number;
  salaryPaymentCycle: string;
}

export interface BackendOfferPdfPayload {
  offerReference: string;
  issueDate: string;
  validUntilDate: string;
  versionNo: number;
  employeeId: string;
  employeeName: string;
  candidateEmail: string;
  candidateMobile: string;
  candidateAddress: string;
  designation: string;
  department: string;
  branchName: string;
  workLocation: string;
  reportingManager: string;
  employmentTypeLabel: string;
  joiningDate: string;
  probationMonths: number;
  noticePeriodDays: number;
  verificationUrl: string;
  verificationCode: string;
  company: BackendCompanySignatoryConfig;
  annexure: BackendOfferSalaryAnnexure;
  adminAuthorizedBy: string;
  adminAuthorizedAt: string;
}

function escapePdfText(input: string): string {
  return String(input || '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function formatInr(val: number): string {
  const num = Math.round(Number(val || 0));
  return `INR ${num.toLocaleString('en-IN')}`;
}

function wrapText(text: string, maxChars: number): string[] {
  const words = String(text || '').trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w;
    } else if (current.length + 1 + w.length <= maxChars) {
      current += ` ${w}`;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

interface PageBuilder {
  cmds: string[];
}

function drawText(
  page: PageBuilder,
  x: number,
  y: number,
  text: string,
  opts?: { size?: number; bold?: boolean; color?: [number, number, number] }
) {
  const size = opts?.size ?? 10;
  const font = opts?.bold ? '/F2' : '/F1';
  const [r, g, b] = opts?.color ?? [0.1, 0.14, 0.22];
  page.cmds.push(`BT ${font} ${size} Tf ${r} ${g} ${b} rg 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${escapePdfText(text)}) Tj ET`);
}

function drawRect(
  page: PageBuilder,
  x: number,
  y: number,
  w: number,
  h: number,
  fill?: [number, number, number],
  stroke?: [number, number, number]
) {
  if (fill) {
    page.cmds.push(`${fill[0]} ${fill[1]} ${fill[2]} rg ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
  }
  if (stroke) {
    page.cmds.push(`0.7 w ${stroke[0]} ${stroke[1]} ${stroke[2]} RG ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S`);
  }
}

function drawHeaderAndFooter(
  page: PageBuilder,
  payload: BackendOfferPdfPayload,
  pageNo: number,
  totalPages: number
) {
  // Navy Top Header Bar + Gold Accent Rule (A4 width = 595.28pt, height = 841.89pt)
  drawRect(page, 0, 772, 595.28, 70, [0.043, 0.122, 0.227]);
  drawRect(page, 0, 769, 595.28, 3, [0.831, 0.686, 0.216]);

  drawText(page, 40, 816, payload.company.companyName.toUpperCase(), {
    size: 14,
    bold: true,
    color: [0.96, 0.82, 0.38],
  });
  drawText(page, 40, 801, payload.company.registeredOfficeAddress, {
    size: 8.5,
    color: [0.88, 0.91, 0.96],
  });
  const contactParts = [
    payload.company.officialEmail,
    payload.company.officialPhone,
    payload.company.officialWebsite,
    payload.company.cinNumber ? `CIN: ${payload.company.cinNumber}` : '',
    payload.company.rbiNbfcRegistration ? `Reg: ${payload.company.rbiNbfcRegistration}` : '',
  ].filter(Boolean);
  drawText(page, 40, 787, contactParts.join('  |  '), {
    size: 8,
    color: [0.82, 0.86, 0.92],
  });

  // Footer Bar
  drawRect(page, 40, 44, 515.28, 0.8, [0.85, 0.87, 0.91]);
  drawText(
    page,
    40,
    30,
    `Confidential — Official Offer of Employment | Ref: ${payload.offerReference} | Verify: ${payload.verificationCode}`,
    { size: 7.5, color: [0.42, 0.46, 0.54] }
  );
  drawText(page, 505, 30, `Page ${pageNo} of ${totalPages}`, {
    size: 7.5,
    bold: true,
    color: [0.25, 0.3, 0.38],
  });
}

function buildSingleStreamPdf(pages: PageBuilder[]): Buffer {
  // Objects:
  // 1: Catalog
  // 2: Pages
  // 3: Font F1 (Helvetica)
  // 4: Font F2 (Helvetica-Bold)
  // 5..: Page + Content pairs
  const objects: string[] = [];
  objects.push('<< /Type /Catalog /Pages 2 0 R >>');

  const pageObjIds: number[] = [];
  const startId = 5;
  for (let i = 0; i < pages.length; i++) {
    pageObjIds.push(startId + i * 2);
  }
  objects.push(`<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`);
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');

  for (let i = 0; i < pages.length; i++) {
    const contentId = startId + i * 2 + 1;
    const streamData = pages[i].cmds.join('\n');
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    objects.push(`<< /Length ${Buffer.byteLength(streamData, 'utf8')} >>\nstream\n${streamData}\nendstream`);
  }

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

export function generateOfficialOfferLetterPdfBuffer(payload: BackendOfferPdfPayload): {
  fileName: string;
  buffer: Buffer;
  base64: string;
  sha256: string;
} {
  const page1: PageBuilder = { cmds: [] };
  const page2: PageBuilder = { cmds: [] };
  const page3: PageBuilder = { cmds: [] };

  // ── PAGE 1: Letterhead, Candidate Block, Clauses 1-7 ──
  drawHeaderAndFooter(page1, payload, 1, 3);
  let y = 746;

  drawText(page1, 40, y, `Offer Reference: ${payload.offerReference}`, { size: 9.5, bold: true });
  drawText(page1, 395, y, `Issue Date: ${payload.issueDate}`, { size: 9.5, bold: true });
  y -= 15;
  drawText(page1, 40, y, `Employee ID: ${payload.employeeId}`, { size: 9, color: [0.3, 0.35, 0.45] });
  drawText(page1, 395, y, `Version: v${payload.versionNo}`, { size: 9, color: [0.3, 0.35, 0.45] });
  y -= 22;

  drawRect(page1, 40, y - 58, 515, 64, [0.975, 0.98, 0.99], [0.85, 0.88, 0.93]);
  drawText(page1, 52, y - 10, `To: ${payload.employeeName}`, { size: 10, bold: true });
  drawText(page1, 52, y - 24, `Residential Address: ${payload.candidateAddress || 'As per Onboarding KYC Record'}`, { size: 8.8 });
  drawText(page1, 52, y - 38, `Email: ${payload.candidateEmail}   |   Mobile: ${payload.candidateMobile}`, { size: 8.8 });
  drawText(page1, 52, y - 51, `Branch: ${payload.branchName}   |   Department: ${payload.department}`, { size: 8.8 });
  y -= 78;

  drawText(page1, 40, y, 'SUBJECT: OFFER OF EMPLOYMENT — GOLDEN LEAF FINANCE', {
    size: 11,
    bold: true,
    color: [0.043, 0.122, 0.227],
  });
  drawRect(page1, 40, y - 5, 515, 1.2, [0.831, 0.686, 0.216]);
  y -= 24;

  drawText(page1, 40, y, `Dear ${payload.employeeName},`, { size: 9.5, bold: true });
  y -= 16;

  const introLines = wrapText(
    `We are pleased to offer you employment with ${payload.company.companyName} in the role of ${payload.designation} at our ${payload.branchName} branch, based on our recent evaluation and administrative approval. Your employment with the Company will be governed by the terms and conditions outlined below:`,
    95
  );
  for (const line of introLines) {
    drawText(page1, 40, y, line, { size: 9.2 });
    y -= 13;
  }
  y -= 6;

  const clausesPage1: Array<[string, string]> = [
    [
      '1. Position and Reporting',
      `You will be appointed as ${payload.designation} in the ${payload.department} department (${payload.employmentTypeLabel}) and will report to ${payload.reportingManager}.`,
    ],
    [
      '2. Date of Joining and Work Location',
      `Your scheduled date of joining is ${payload.joiningDate}. Your primary work location will be ${payload.workLocation}. The Company reserves the right to transfer or assign you to another branch or operational location as required.`,
    ],
    [
      '3. Compensation and Benefits',
      `Your total annual Cost to Company (CTC) will be ${formatInr(payload.annexure.annualCtc)} per annum (Monthly Gross: ${formatInr(payload.annexure.monthlyGross)}), detailed in Annexure A. Statutory deductions including PF, ESI, Professional Tax, and Income Tax shall apply as per applicable laws.`,
    ],
    [
      '4. Probation Period',
      `You will serve a probation period of ${payload.probationMonths} months from the date of joining. Confirmation of employment will be subject to satisfactory performance and compliance review.`,
    ],
    [
      '5. Notice Period and Termination',
      `During probation or after confirmation, employment may be terminated by either party by providing ${payload.noticePeriodDays} days' written notice or notice pay in accordance with Company policy.`,
    ],
    [
      '6. Background and KYC Verification',
      'This offer and continued employment are contingent upon successful completion and verification of your identity documents, address proof, educational credentials, previous employment records, and background verification.',
    ],
    [
      '7. Confidentiality and Code of Conduct',
      'You shall maintain strict confidentiality of customer records, loan data, financial transactions, internal systems, and Company information at all times during and after employment.',
    ],
  ];

  for (const [heading, body] of clausesPage1) {
    drawText(page1, 40, y, heading, { size: 9.5, bold: true, color: [0.043, 0.122, 0.227] });
    y -= 13;
    for (const line of wrapText(body, 96)) {
      drawText(page1, 48, y, line, { size: 8.9 });
      y -= 12;
    }
    y -= 6;
  }

  // ── PAGE 2: Clauses 8-10, Signatory, Acceptance, QR Verification ──
  drawHeaderAndFooter(page2, payload, 2, 3);
  let y2 = 742;

  const clausesPage2: Array<[string, string]> = [
    [
      '8. Conflict of Interest',
      'During your employment, you shall devote your full working time to the Company and shall not engage in any competing business or conflicting external employment without prior written approval.',
    ],
    [
      '9. Documents Required at Joining',
      'Please submit originals and self-attested copies of Aadhaar, PAN, Address Proof, Educational Certificates, Experience/Relieving Letters (if applicable), Bank Account details, and Passport-size photographs on or before joining.',
    ],
    [
      '10. Offer Validity',
      `This offer remains valid until ${payload.validUntilDate}. Please confirm your acceptance through the authorized onboarding portal or by signing and returning this document before the expiry date.`,
    ],
  ];

  for (const [heading, body] of clausesPage2) {
    drawText(page2, 40, y2, heading, { size: 9.5, bold: true, color: [0.043, 0.122, 0.227] });
    y2 -= 13;
    for (const line of wrapText(body, 96)) {
      drawText(page2, 48, y2, line, { size: 8.9 });
      y2 -= 12;
    }
    y2 -= 8;
  }

  y2 -= 8;
  for (const line of wrapText('We welcome you to Golden Leaf Finance and look forward to a mutually rewarding association.', 95)) {
    drawText(page2, 40, y2, line, { size: 9.2, bold: true });
    y2 -= 14;
  }

  // Authorized Signatory + Seal Verification Stamp Block
  y2 -= 14;
  drawRect(page2, 40, y2 - 115, 515, 118, [0.99, 0.992, 0.998], [0.82, 0.85, 0.9]);
  drawText(page2, 54, y2 - 16, `For ${payload.company.companyName}`, {
    size: 10,
    bold: true,
    color: [0.043, 0.122, 0.227],
  });
  drawText(page2, 54, y2 - 58, payload.company.authorizedSignatoryName, { size: 9.5, bold: true });
  drawText(page2, 54, y2 - 72, payload.company.authorizedSignatoryDesignation, { size: 8.8 });
  drawText(page2, 54, y2 - 86, `Admin Authorization: ${payload.adminAuthorizedBy}`, { size: 8.2, color: [0.35, 0.4, 0.48] });
  drawText(page2, 54, y2 - 100, `Place & Issue Date: Corporate Head Office | ${payload.issueDate}`, { size: 8.2 });

  // Official Company Seal Emblem & QR Token Summary on Right
  drawRect(page2, 360, y2 - 102, 180, 88, [0.96, 0.97, 0.99], [0.043, 0.122, 0.227]);
  drawText(page2, 370, y2 - 28, 'OFFICIAL INSTITUTIONAL SEAL', {
    size: 7.5,
    bold: true,
    color: [0.043, 0.122, 0.227],
  });
  drawText(page2, 370, y2 - 42, payload.company.companyName, { size: 8, bold: true });
  drawText(page2, 370, y2 - 57, `QR Code Ref: ${payload.verificationCode}`, { size: 7.5, color: [0.2, 0.25, 0.35] });
  drawText(page2, 370, y2 - 71, 'Scan / Visit Verification Link:', { size: 7.2, color: [0.4, 0.45, 0.52] });
  drawText(page2, 370, y2 - 83, payload.verificationUrl.slice(0, 40), { size: 6.8, color: [0.043, 0.122, 0.227] });

  y2 -= 138;
  // Candidate Acceptance & Declaration Block
  drawRect(page2, 40, y2 - 135, 515, 132, [0.995, 0.988, 0.96], [0.831, 0.686, 0.216]);
  drawText(page2, 54, y2 - 18, 'CANDIDATE ACCEPTANCE AND DECLARATION', {
    size: 10,
    bold: true,
    color: [0.043, 0.122, 0.227],
  });
  const declLines = wrapText(
    `I, ${payload.employeeName}, accept the offer of employment with ${payload.company.companyName} for the position of ${payload.designation} under the terms, conditions, and Annexure A compensation stated in this Offer Letter (${payload.offerReference}).`,
    92
  );
  let dy = y2 - 36;
  for (const dl of declLines) {
    drawText(page2, 54, dy, dl, { size: 8.8 });
    dy -= 13;
  }
  drawText(page2, 54, y2 - 96, 'Candidate Signature: __________________________', { size: 9 });
  drawText(page2, 330, y2 - 96, 'Date: ____________________', { size: 9 });
  drawText(page2, 54, y2 - 116, `Name: ${payload.employeeName}`, { size: 9, bold: true });
  drawText(page2, 330, y2 - 116, `Employee ID: ${payload.employeeId}`, { size: 9, bold: true });

  // ── PAGE 3: ANNEXURE A — COMPENSATION STRUCTURE (CTC BREAKDOWN) ──
  drawHeaderAndFooter(page3, payload, 3, 3);
  let y3 = 744;

  drawText(page3, 40, y3, 'ANNEXURE A — COMPENSATION STRUCTURE (CTC BREAKDOWN)', {
    size: 11.5,
    bold: true,
    color: [0.043, 0.122, 0.227],
  });
  y3 -= 15;
  drawText(
    page3,
    40,
    y3,
    `Employee: ${payload.employeeName} (${payload.employeeId})  |  Designation: ${payload.designation}  |  Ref: ${payload.offerReference}`,
    { size: 8.8, color: [0.3, 0.36, 0.44] }
  );
  y3 -= 22;

  const a = payload.annexure;
  const rows: Array<[string, string, string, boolean?]> = [
    ['Basic Salary', formatInr(a.baseMonthly), formatInr(a.baseMonthly * 12)],
    ['House Rent Allowance (HRA)', formatInr(a.hraMonthly), formatInr(a.hraMonthly * 12)],
    ['Special Allowance', formatInr(a.specialAllowanceMonthly), formatInr(a.specialAllowanceMonthly * 12)],
    ['Conveyance Allowance', formatInr(a.conveyanceAllowanceMonthly), formatInr(a.conveyanceAllowanceMonthly * 12)],
    ['Other Allowances', formatInr(a.otherAllowancesMonthly), formatInr(a.otherAllowancesMonthly * 12)],
    ['Variable Incentives (Target / Performance)', formatInr(a.variableIncentiveMonthly), formatInr(a.variableIncentiveMonthly * 12)],
    ['Total Gross Salary (Monthly / Annual)', formatInr(a.monthlyGross), formatInr(a.monthlyGross * 12), true],
    ['Employer Provident Fund (PF Contribution)', formatInr(a.employerPfMonthly), formatInr(a.employerPfMonthly * 12)],
    ['Employer ESI Contribution', formatInr(a.employerEsiMonthly), formatInr(a.employerEsiMonthly * 12)],
    ['Total Cost to Company (CTC)', formatInr(a.annualCtc / 12), formatInr(a.annualCtc), true],
    ['Employee PF Deduction', formatInr(a.employeePfMonthly), formatInr(a.employeePfMonthly * 12)],
    ['Employee ESI Deduction', formatInr(a.employeeEsiMonthly), formatInr(a.employeeEsiMonthly * 12)],
    ['Professional Tax (PT)', formatInr(a.professionalTaxMonthly), formatInr(a.professionalTaxMonthly * 12)],
    ['Total Statutory Deductions', formatInr(a.totalDeductionsMonthly), formatInr(a.totalDeductionsMonthly * 12), true],
    ['Estimated Net Monthly Take-Home Salary', formatInr(a.netMonthlyTakeHome), formatInr(a.netMonthlyTakeHome * 12), true],
  ];

  // Table header
  drawRect(page3, 40, y3 - 20, 515, 22, [0.043, 0.122, 0.227]);
  drawText(page3, 50, y3 - 13, 'Salary Component', { size: 9, bold: true, color: [1, 1, 1] });
  drawText(page3, 330, y3 - 13, 'Monthly (INR)', { size: 9, bold: true, color: [1, 1, 1] });
  drawText(page3, 445, y3 - 13, 'Annual (INR)', { size: 9, bold: true, color: [1, 1, 1] });
  y3 -= 22;

  for (let i = 0; i < rows.length; i++) {
    const [label, monthly, annual, highlight] = rows[i];
    const fill: [number, number, number] = highlight
      ? [0.95, 0.965, 0.99]
      : i % 2 === 0
      ? [1, 1, 1]
      : [0.985, 0.988, 0.994];
    drawRect(page3, 40, y3 - 20, 515, 20, fill, [0.87, 0.89, 0.93]);
    drawText(page3, 50, y3 - 13, label, { size: 8.8, bold: Boolean(highlight) });
    drawText(page3, 330, y3 - 13, monthly, { size: 8.8, bold: Boolean(highlight) });
    drawText(page3, 445, y3 - 13, annual, { size: 8.8, bold: Boolean(highlight) });
    y3 -= 20;
  }

  y3 -= 24;
  drawRect(page3, 40, y3 - 92, 515, 92, [0.975, 0.98, 0.99], [0.85, 0.88, 0.92]);
  drawText(page3, 52, y3 - 16, 'Payroll & Statutory Schedule Notes:', { size: 9, bold: true, color: [0.043, 0.122, 0.227] });
  drawText(page3, 52, y3 - 32, `• Salary Payment Cycle: ${a.salaryPaymentCycle || 'Monthly (Credit on 1st Working Day)'}`, { size: 8.5 });
  drawText(page3, 52, y3 - 46, '• TDS / Income Tax is deducted at source strictly per prevailing statutory slabs and declarations.', { size: 8.5 });
  drawText(page3, 52, y3 - 60, '• Variable incentives are governed by Branch / Company achievement metrics and active employment status.', { size: 8.5 });
  drawText(page3, 52, y3 - 74, `• Authorised Payroll & Admin Record: ${payload.offerReference} | Verified SHA-256 Protected Document`, { size: 8.5 });

  const buffer = buildSingleStreamPdf([page1, page2, page3]);
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const safeEmp = payload.employeeId.replace(/[^A-Za-z0-9_-]/g, '_');
  const safeRef = payload.offerReference.replace(/[^A-Za-z0-9_-]/g, '_');
  const fileName = `GLF_Offer_Letter_${safeEmp}_${safeRef}.pdf`;

  return {
    fileName,
    buffer,
    base64: buffer.toString('base64'),
    sha256,
  };
}
