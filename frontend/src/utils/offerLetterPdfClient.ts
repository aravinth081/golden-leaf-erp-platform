// ──────────────────────────────────────────────────
// Golden Leaf Finance — Official Offer Letter A4 PDF Client Generator
// Multi-Page A4 Official Document with Corporate Letterhead, Official Seal,
// Exact 10 Offer Clauses, Scannable Verification QR Code, Candidate Acceptance Block,
// and Payroll-Integrated Annexure A (Monthly & Annual CTC Breakdown).
// ──────────────────────────────────────────────────

import type jsPDFType from 'jspdf';
import QRCode from 'qrcode';
import { GOLDEN_LEAF_LOGO_DATA_URL } from './logoDataUrl';
import { OFFICIAL_SEAL_DATA_URL } from './officialSealDataUrl';
import type { CompanySignatoryConfig, OfferLetterRecord } from '../types/offerLetter.types';

type JsPDFDoc = InstanceType<typeof jsPDFType>;

function fmtInr(amount: number): string {
  const val = Math.round(Number(amount || 0));
  return `Rs. ${val.toLocaleString('en-IN')}`;
}

async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
      const digest = await globalThis.crypto.subtle.digest('SHA-256', buffer);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback deterministic digest if WebCrypto subtle unavailable
  }
  const bytes = new Uint8Array(buffer);
  let h1 = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i += Math.max(1, Math.floor(bytes.length / 512))) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 0x01000193);
  }
  return `glf-${(h1 >>> 0).toString(16).padStart(8, '0')}-${bytes.length}`;
}

function drawOfferHeader(
  doc: JsPDFDoc,
  company: CompanySignatoryConfig,
  offerRef: string,
  issueDate: string
): void {
  const pageWidth = doc.internal.pageSize.getWidth();
  // Navy top letterhead banner + metallic gold rule
  doc.setFillColor(11, 31, 58);
  doc.rect(0, 0, pageWidth, 27, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(0, 27, pageWidth, 1.3, 'F');

  try {
    doc.addImage(GOLDEN_LEAF_LOGO_DATA_URL, 'PNG', 14, 5, 16, 16);
  } catch {
    // Non-blocking fallback in minimal test DOM
  }

  doc.setTextColor(245, 208, 97);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.text(company.companyName.toUpperCase(), 34, 11.5);

  doc.setTextColor(226, 232, 240);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(company.registeredOfficeAddress, 34, 17);

  const metaParts = [
    company.officialEmail,
    company.officialPhone,
    company.officialWebsite,
    company.cinNumber ? `CIN: ${company.cinNumber}` : '',
    company.gstNumber ? `GSTIN: ${company.gstNumber}` : '',
    company.rbiNbfcRegistration ? `Reg: ${company.rbiNbfcRegistration}` : '',
  ].filter(Boolean);
  doc.setFontSize(7.5);
  doc.text(metaParts.join('  |  '), 34, 22);

  doc.setTextColor(245, 208, 97);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(offerRef, pageWidth - 14, 11.5, { align: 'right' });
  doc.setTextColor(226, 232, 240);
  doc.setFont('helvetica', 'normal');
  doc.text(`Issued: ${issueDate}`, pageWidth - 14, 17, { align: 'right' });
}

function drawOfferFooters(doc: JsPDFDoc, offer: OfferLetterRecord): void {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(214, 220, 230);
    doc.setLineWidth(0.3);
    doc.line(14, pageHeight - 13, pageWidth - 14, pageHeight - 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Confidential — Official Offer of Employment | Ref: ${offer.offerReference} | Verify Code: ${offer.verificationCode}`,
      14,
      pageHeight - 8
    );
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(11, 31, 58);
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - 14, pageHeight - 8, { align: 'right' });
  }
}

export async function generateOfficialOfferLetterPdf(
  offer: OfferLetterRecord,
  company: CompanySignatoryConfig,
  originUrl?: string
): Promise<{
  fileName: string;
  dataUrl: string;
  sha256: string;
  qrDataUrl?: string;
}> {
  const safeEmp = offer.employeeId.replace(/[^A-Za-z0-9_-]/g, '_');
  const safeRef = offer.offerReference.replace(/[^A-Z0-9_-]/g, '_');
  const fileName = `GLF_Offer_Letter_${safeEmp}_${safeRef}.pdf`;

  let doc: JsPDFDoc;
  let autoTable: (d: JsPDFDoc, opts: Record<string, unknown>) => void;
  try {
    const [{ default: JsPDFCtor }, { default: autoTableFn }] = await Promise.all([
      import('jspdf'),
      import('jspdf-autotable'),
    ]);
    doc = new JsPDFCtor({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    autoTable = autoTableFn as unknown as (d: JsPDFDoc, opts: Record<string, unknown>) => void;
  } catch {
    const minimalPdf = `%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Contents 4 0 R >> endobj\n4 0 obj << /Length 44 >> stream\nBT /F1 12 Tf 40 780 Td (${offer.offerReference}) Tj ET\nendstream endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n`;
    const bytes = new TextEncoder().encode(minimalPdf);
    const sha256 = await computeSha256Hex(bytes.buffer);
    const b64 = typeof btoa === 'function' ? btoa(minimalPdf) : Buffer.from(minimalPdf, 'utf8').toString('base64');
    return {
      fileName,
      dataUrl: `data:application/pdf;base64,${b64}`,
      sha256,
    };
  }
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 14;
  const contentW = pageWidth - marginX * 2;
  const issueDate = offer.issuedAt.slice(0, 10);

  const verificationFullUrl = originUrl
    ? `${originUrl.replace(/\/$/, '')}${offer.verificationUrl}`
    : offer.verificationUrl;

  let qrDataUrl: string | undefined;
  try {
    qrDataUrl = await QRCode.toDataURL(verificationFullUrl, {
      width: 220,
      margin: 1,
      color: { dark: '#0B1F3A', light: '#FFFFFF' },
    });
  } catch {
    qrDataUrl = undefined;
  }

  // ── PAGE 1: Letterhead, Candidate Details, Salutation & Clauses 1-7 ──
  drawOfferHeader(doc, company, offer.offerReference, issueDate);
  let y = 35;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(11, 31, 58);
  doc.text(`Offer Reference: ${offer.offerReference}`, marginX, y);
  doc.text(`Issue Date: ${issueDate}  (v${offer.versionNo})`, pageWidth - marginX, y, { align: 'right' });
  y += 5;

  // Candidate summary box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(220, 226, 236);
  doc.roundedRect(marginX, y, contentW, 24, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(11, 31, 58);
  doc.text(`To: ${offer.employeeName}`, marginX + 4, y + 6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(`Employee ID: ${offer.employeeId}   |   Branch: ${offer.branchName}`, marginX + 4, y + 11.5);
  doc.text(`Email: ${offer.candidateEmail}   |   Mobile: ${offer.candidateMobile}`, marginX + 4, y + 16.5);
  const addrWrapped = doc.splitTextToSize(`Residential Address: ${offer.candidateAddress || 'As per Onboarding KYC Record'}`, contentW - 8);
  doc.text(addrWrapped[0] || '', marginX + 4, y + 21.5);
  y += 31;

  // Subject
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(11, 31, 58);
  doc.text('SUBJECT: OFFER OF EMPLOYMENT — GOLDEN LEAF FINANCE', marginX, y);
  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.6);
  doc.line(marginX, y + 2, pageWidth - marginX, y + 2);
  y += 9;

  // Salutation & Intro
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`Dear ${offer.employeeName},`, marginX, y);
  y += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);
  const introText = `We are pleased to offer you employment with ${company.companyName} in the role of ${offer.designation} at our ${offer.branchName} branch, based on our recent evaluation and administrative approval. Your employment with the Company will be governed by the terms and conditions outlined below:`;
  const introLines = doc.splitTextToSize(introText, contentW);
  doc.text(introLines, marginX, y);
  y += introLines.length * 4.4 + 4;

  const empTypeLabel =
    offer.employmentType === 'consultant'
      ? 'Consultant'
      : offer.employmentType === 'intern'
      ? 'Intern'
      : 'Full-Time';

  const clauses1to7: Array<[string, string]> = [
    [
      '1. Position and Reporting',
      `You will be appointed as ${offer.designation} in the ${offer.department} department (${empTypeLabel}) and will report to ${offer.reportingManagerName}.`,
    ],
    [
      '2. Date of Joining and Work Location',
      `Your scheduled date of joining is ${offer.joiningDate}. Your primary work location will be ${offer.workLocation}. The Company reserves the right to transfer or assign you to another branch or operational location as required.`,
    ],
    [
      '3. Compensation and Benefits',
      `Your total annual Cost to Company (CTC) will be ${fmtInr(offer.salaryAnnexure.annualCtc)} per annum (Monthly Gross: ${fmtInr(offer.salaryAnnexure.monthlyGross)}), detailed in Annexure A. Statutory deductions including PF, ESI, Professional Tax, and Income Tax shall apply as per applicable laws.`,
    ],
    [
      '4. Probation Period',
      `You will serve a probation period of ${offer.probationMonths} months from the date of joining. Confirmation of employment will be subject to satisfactory performance and compliance review.`,
    ],
    [
      '5. Notice Period and Termination',
      `During probation or after confirmation, employment may be terminated by either party by providing ${offer.noticePeriodDays} days’ written notice or notice pay in accordance with Company policy.`,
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

  for (const [heading, body] of clauses1to7) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(11, 31, 58);
    doc.text(heading, marginX, y);
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(51, 65, 85);
    const wrapped = doc.splitTextToSize(body, contentW - 4);
    doc.text(wrapped, marginX + 3, y);
    y += wrapped.length * 4.2 + 3.8;
  }

  // ── PAGE 2: Clauses 8-10, Signatory & Official Seal, QR Verification, Candidate Acceptance ──
  doc.addPage();
  drawOfferHeader(doc, company, offer.offerReference, issueDate);
  let y2 = 36;

  const clauses8to10: Array<[string, string]> = [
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
      `This offer remains valid until ${offer.expiresAt}. Please confirm your acceptance through the authorized onboarding portal or by signing and returning this document before the expiry date.`,
    ],
  ];

  for (const [heading, body] of clauses8to10) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(11, 31, 58);
    doc.text(heading, marginX, y2);
    y2 += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(51, 65, 85);
    const wrapped = doc.splitTextToSize(body, contentW - 4);
    doc.text(wrapped, marginX + 3, y2);
    y2 += wrapped.length * 4.2 + 4;
  }

  y2 += 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.3);
  doc.setTextColor(11, 31, 58);
  doc.text('We welcome you to Golden Leaf Finance and look forward to a mutually rewarding association.', marginX, y2);
  y2 += 9;

  // Authorized Signatory + Seal + QR Verification Box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(marginX, y2, contentW, 46, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(11, 31, 58);
  doc.text(`For ${company.companyName}`, marginX + 6, y2 + 8);

  if (company.useOfficialSeal) {
    try {
      doc.addImage(OFFICIAL_SEAL_DATA_URL, 'PNG', marginX + 7, y2 + 11, 18, 18);
    } catch {
      // Non-blocking fallback
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(company.authorizedSignatoryName, marginX + 6, y2 + 34);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.3);
  doc.setTextColor(71, 85, 105);
  doc.text(company.authorizedSignatoryDesignation, marginX + 6, y2 + 38.5);
  doc.text(`Authorized By Admin: ${offer.adminAuthorizedBy}  |  Place: Corporate Head Office  |  Date: ${issueDate}`, marginX + 6, y2 + 43);

  // QR Verification Box inside right half
  doc.setDrawColor(11, 31, 58);
  doc.roundedRect(pageWidth - marginX - 58, y2 + 4, 53, 38, 1.5, 1.5, 'S');
  if (qrDataUrl) {
    try {
      doc.addImage(qrDataUrl, 'PNG', pageWidth - marginX - 55, y2 + 6, 24, 24);
    } catch {
      // Fallback text only
    }
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(11, 31, 58);
  doc.text('DIGITAL QR VERIFY', pageWidth - marginX - 28, y2 + 10);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.6);
  doc.setTextColor(51, 65, 85);
  doc.text(offer.verificationCode, pageWidth - marginX - 28, y2 + 15);
  doc.text('Scan to verify offer', pageWidth - marginX - 28, y2 + 21);
  doc.text('authenticity & status.', pageWidth - marginX - 28, y2 + 25);
  doc.text(`/verify-offer/...`, pageWidth - marginX - 55, y2 + 37);

  y2 += 56;

  // Candidate Acceptance & Declaration Box
  doc.setFillColor(255, 251, 235);
  doc.setDrawColor(212, 175, 55);
  doc.roundedRect(marginX, y2, contentW, 48, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(11, 31, 58);
  doc.text('CANDIDATE ACCEPTANCE AND DECLARATION', marginX + 6, y2 + 8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(30, 41, 59);
  const decl = `I, ${offer.employeeName}, accept the offer of employment with ${company.companyName} for the position of ${offer.designation} under the terms, conditions, and Annexure A compensation stated in Offer Reference ${offer.offerReference}.`;
  const declLines = doc.splitTextToSize(decl, contentW - 12);
  doc.text(declLines, marginX + 6, y2 + 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.text('Candidate Signature: ___________________________', marginX + 6, y2 + 34);
  doc.text('Date: _____________________', marginX + 115, y2 + 34);
  doc.setFont('helvetica', 'bold');
  doc.text(`Name: ${offer.employeeName}`, marginX + 6, y2 + 42);
  doc.text(`Employee ID: ${offer.employeeId}`, marginX + 115, y2 + 42);

  // ── PAGE 3: ANNEXURE A — COMPENSATION STRUCTURE (CTC BREAKDOWN) ──
  doc.addPage();
  drawOfferHeader(doc, company, offer.offerReference, issueDate);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(11, 31, 58);
  doc.text('ANNEXURE A — COMPENSATION STRUCTURE (CTC BREAKDOWN)', marginX, 37);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Employee: ${offer.employeeName} (${offer.employeeId})  |  Designation: ${offer.designation}  |  Branch: ${offer.branchName}`,
    marginX,
    43
  );

  const a = offer.salaryAnnexure;
  autoTable(doc, {
    startY: 48,
    margin: { left: marginX, right: marginX },
    head: [['Salary Component', 'Monthly (INR)', 'Annual (INR)']],
    body: [
      ['Basic Salary', fmtInr(a.baseMonthly), fmtInr(a.baseMonthly * 12)],
      ['House Rent Allowance (HRA)', fmtInr(a.hraMonthly), fmtInr(a.hraMonthly * 12)],
      ['Special Allowance', fmtInr(a.specialAllowanceMonthly), fmtInr(a.specialAllowanceMonthly * 12)],
      ['Conveyance Allowance', fmtInr(a.conveyanceAllowanceMonthly), fmtInr(a.conveyanceAllowanceMonthly * 12)],
      ['Other Allowances', fmtInr(a.otherAllowancesMonthly), fmtInr(a.otherAllowancesMonthly * 12)],
      ['Variable Incentives', fmtInr(a.variableIncentiveMonthly), fmtInr(a.variableIncentiveMonthly * 12)],
      ['Total Gross Salary', fmtInr(a.monthlyGross), fmtInr(a.monthlyGross * 12)],
      ['Employer Provident Fund (PF)', fmtInr(a.employerPfMonthly), fmtInr(a.employerPfMonthly * 12)],
      ['Employer ESI Contribution', fmtInr(a.employerEsiMonthly), fmtInr(a.employerEsiMonthly * 12)],
      ['Total Cost to Company (CTC)', fmtInr(Math.round(a.annualCtc / 12)), fmtInr(a.annualCtc)],
      ['Employee PF Deduction', fmtInr(a.employeePfMonthly), fmtInr(a.employeePfMonthly * 12)],
      ['Employee ESI Deduction', fmtInr(a.employeeEsiMonthly), fmtInr(a.employeeEsiMonthly * 12)],
      ['Professional Tax (PT)', fmtInr(a.professionalTaxMonthly), fmtInr(a.professionalTaxMonthly * 12)],
      ['Total Deductions', fmtInr(a.totalDeductionsMonthly), fmtInr(a.totalDeductionsMonthly * 12)],
      ['Estimated Net Monthly Take-Home', fmtInr(a.netMonthlyTakeHome), fmtInr(a.netMonthlyTakeHome * 12)],
    ],
    headStyles: { fillColor: [11, 31, 58], textColor: [255, 255, 255], fontSize: 9, fontStyle: 'bold' },
    styles: { fontSize: 8.6, cellPadding: 2.6, textColor: [30, 41, 59] },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
    },
    didParseCell: (hook: any) => {
      if (
        hook.section === 'body' &&
        (hook.row.index === 6 || hook.row.index === 9 || hook.row.index === 13 || hook.row.index === 14)
      ) {
        hook.cell.styles.fillColor = [241, 245, 249];
        hook.cell.styles.fontStyle = 'bold';
      }
    },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 195;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(220, 226, 236);
  doc.roundedRect(marginX, finalY + 8, contentW, 28, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(11, 31, 58);
  doc.text('Payroll Integration & Statutory Notes', marginX + 4, finalY + 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  doc.text(`• Payment Cycle: ${a.salaryPaymentCycle}`, marginX + 4, finalY + 20);
  doc.text('• Synchronized with Golden Leaf Finance Payroll Engine (Effective Date = Date of Joining).', marginX + 4, finalY + 25.5);
  doc.text('• TDS / Income Tax applies as per prevailing Indian Income Tax rules and employee declarations.', marginX + 4, finalY + 31);

  drawOfferFooters(doc, offer);

  const arrBuf = doc.output('arraybuffer');
  const sha256 = await computeSha256Hex(arrBuf);
  const dataUrl = doc.output('datauristring');

  return { fileName, dataUrl, sha256, qrDataUrl };
}
