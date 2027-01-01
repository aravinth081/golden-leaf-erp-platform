// ──────────────────────────────────────────────────
// Golden Leaf Finance — Bilingual Offer Letter A4 Print & PDF HTML Template
// English & Tamil (தமிழ்) Offer Letter + 10 Clauses + Signatory + Official Seal + Annexure A CTC
// ──────────────────────────────────────────────────

import QRCode from 'qrcode';
import type { CompanySignatoryConfig, OfferLetterRecord } from '../types/offerLetter.types';
import type { AppDocLanguage } from './documentLanguage';
import { GOLDEN_LEAF_LOGO_DATA_URL } from './logoDataUrl';
import { OFFICIAL_SEAL_DATA_URL } from './officialSealDataUrl';
import { escapeBondHtml } from './bondPrintTemplate';
import { downloadHtmlStringAsA4Pdf, openHtmlPrintWindow } from './documentHtmlPdf';

function fmtInr(amount: number): string {
  return `₹${Math.round(Number(amount || 0)).toLocaleString('en-IN')}`;
}

export async function generateOfferQrDataUrl(
  offer: OfferLetterRecord,
  originUrl?: string
): Promise<string | undefined> {
  try {
    const verificationFullUrl = originUrl
      ? `${originUrl.replace(/\/$/, '')}${offer.verificationUrl}`
      : offer.verificationUrl;
    return await QRCode.toDataURL(verificationFullUrl, {
      width: 220,
      margin: 1,
      color: { dark: '#0B1F3A', light: '#FFFFFF' },
    });
  } catch {
    return undefined;
  }
}

export function buildOfferLetterPrintHtml(
  offer: OfferLetterRecord,
  company: CompanySignatoryConfig,
  language: AppDocLanguage = 'en',
  qrDataUrl?: string
): string {
  const isTa = language === 'ta';
  const issueDate = offer.issuedAt ? offer.issuedAt.slice(0, 10) : new Date().toISOString().slice(0, 10);
  const empTypeLabel =
    offer.employmentType === 'consultant'
      ? isTa
        ? 'ஆலோசகர் (Consultant)'
        : 'Consultant'
      : offer.employmentType === 'intern'
        ? isTa
          ? 'பயிற்சியாளர் (Intern)'
          : 'Intern'
        : isTa
          ? 'முழு நேரப் பணியாளர் (Full-Time)'
          : 'Full-Time';

  const clauses: Array<[string, string]> = isTa
    ? [
        [
          '1. பதவி மற்றும் அறிக்கையிடல்',
          `நீங்கள் ${offer.department} துறையில் ${offer.designation} (${empTypeLabel}) பதவியில் நியமிக்கப்படுகிறீர்கள்; உங்கள் மேலாளர் ${offer.reportingManagerName} அவர்களுக்கு அறிக்கை செய்வீர்கள்.`,
        ],
        [
          '2. பணியில் சேரும் தேதி மற்றும் பணி இடம்',
          `நீங்கள் பணியில் சேர வேண்டிய தேதி ${offer.joiningDate}. உங்கள் முதன்மை பணி இடம் ${offer.workLocation}. நிறுவனத் தேவைக்கு ஏற்ப வேறு கிளைக்கு இடமாற்றம் செய்ய நிறுவனத்திற்கு முழு உரிமை உண்டு.`,
        ],
        [
          '3. ஊதியம் மற்றும் சலுகைகள்',
          `உங்கள் மொத்த ஆண்டு ஊதியம் (CTC) ${fmtInr(offer.salaryAnnexure.annualCtc)} (மாதாந்திர மொத்த ஊதியம்: ${fmtInr(offer.salaryAnnexure.monthlyGross)}), விவரங்கள் இணைப்பு A-ல் கொடுக்கப்பட்டுள்ளன. சட்டப்பூர்வ PF, ESI, தொழில் வரி மற்றும் வருமான வரி பிடித்தங்கள் விதிப்படி பொருந்தும்.`,
        ],
        [
          '4. தகுதிகாண் காலம் (Probation Period)',
          `பணியில் சேர்ந்த தேதியிலிருந்து ${offer.probationMonths} மாதங்கள் தகுதிகாண் காலமாக இருக்கும். பணித்திறன் மற்றும் விதிமுறை மதிப்பீட்டின் அடிப்படையில் பணி உறுதி செய்யப்படும்.`,
        ],
        [
          '5. முன்னறிவிப்பு காலம் மற்றும் பணி விலகல்',
          `தகுதிகாண் காலத்திலோ அல்லது பணி உறுதிசெய்யப்பட்ட பிறகோ, இரு தரப்பினரும் ${offer.noticePeriodDays} நாட்கள் எழுத்துப்பூர்வ முன்னறிவிப்பு அல்லது அதற்குரிய ஊதியம் வழங்கி பணியை முடித்துக் கொள்ளலாம்.`,
        ],
        [
          '6. பின்னணி மற்றும் KYC சரிபார்ப்பு',
          'இந்த நியமனக் கடிதம் மற்றும் தொடர் பணியமர்வு உங்கள் அடையாள ஆவணங்கள், முகவரிச் சான்று, கல்விச் சான்றிதழ்கள் மற்றும் பின்னணி சரிபார்ப்பு வெற்றிகரமாக முடிவதை அடிப்படையாகக் கொண்டது.',
        ],
        [
          '7. இரகசியத்தன்மை மற்றும் நடத்தை விதிகள்',
          'வாடிக்கையாளர் தகவல்கள், கடன் தரவுகள், நிதிப் பரிவர்த்தனைகள் மற்றும் நிறுவன இரகசியங்களைப் பணிக் காலத்திலும் அதற்குப் பிறகும் முழுமையாகப் பாதுகாக்க வேண்டும்.',
        ],
        [
          '8. நலன் முரண்பாடு இன்மை',
          'பணிக் காலத்தில் உங்கள் முழு பணி நேரத்தையும் நிறுவனத்திற்கே அர்ப்பணிக்க வேண்டும்; முன் எழுத்துப்பூர்வ அனுமதியின்றி போட்டித் தொழில் அல்லது பிற பணிகளில் ஈடுபடக்கூடாது.',
        ],
        [
          '9. சேரும் போது சமர்ப்பிக்க வேண்டிய ஆவணங்கள்',
          'பணியில் சேரும் நாளிலோ அதற்கு முன்போ ஆதார், PAN, முகவரிச் சான்று, கல்விச் சான்றிதழ்கள், அனுபவச் சான்று, வங்கிக் கணக்கு விவரம் மற்றும் பாஸ்போர்ட் புகைப்படங்களைச் சமர்ப்பிக்கவும்.',
        ],
        [
          '10. நியமனக் கடிதத்தின் செல்லுபடி காலம்',
          `இந்த நியமனக் கடிதம் ${offer.expiresAt} வரை செல்லுபடியாகும். காலாவதி தேதிக்கு முன் இணையதளம் மூலமாகவோ கையொப்பமிட்டோ உங்கள் சம்மதத்தைத் தெரிவிக்கவும்.`,
        ],
      ]
    : [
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

  const a = offer.salaryAnnexure;
  const annexureRows: Array<{ label: string; m: number; y: number; bold?: boolean; hl?: string }> = [
    { label: isTa ? 'அடிப்படை ஊதியம் (Basic)' : 'Basic Salary', m: a.baseMonthly, y: a.baseMonthly * 12 },
    { label: isTa ? 'வீட்டு வாடகைப் படி (HRA)' : 'House Rent Allowance (HRA)', m: a.hraMonthly, y: a.hraMonthly * 12 },
    { label: isTa ? 'சிறப்புப் படி (Special Allowance)' : 'Special Allowance', m: a.specialAllowanceMonthly, y: a.specialAllowanceMonthly * 12 },
    { label: isTa ? 'பயணப் படி (Conveyance)' : 'Conveyance Allowance', m: a.conveyanceAllowanceMonthly, y: a.conveyanceAllowanceMonthly * 12 },
    { label: isTa ? 'பிற படிகள் (Other Allowances)' : 'Other Allowances', m: a.otherAllowancesMonthly, y: a.otherAllowancesMonthly * 12 },
    { label: isTa ? 'ஊக்கத்தொகை (Variable Incentives)' : 'Variable Incentives', m: a.variableIncentiveMonthly, y: a.variableIncentiveMonthly * 12 },
    { label: isTa ? 'மொத்த ஊதியம் (Total Gross Salary)' : 'Total Gross Salary', m: a.monthlyGross, y: a.monthlyGross * 12, bold: true, hl: '#F1F5F9' },
    { label: isTa ? 'நிறுவன PF பங்களிப்பு' : 'Employer Provident Fund (PF)', m: a.employerPfMonthly, y: a.employerPfMonthly * 12 },
    { label: isTa ? 'நிறுவன ESI பங்களிப்பு' : 'Employer ESI Contribution', m: a.employerEsiMonthly, y: a.employerEsiMonthly * 12 },
    { label: isTa ? 'மொத்த நிறுவனச் செலவு (Total CTC)' : 'Total Cost to Company (CTC)', m: Math.round(a.annualCtc / 12), y: a.annualCtc, bold: true, hl: '#ECFDF5' },
    { label: isTa ? 'பணியாளர் PF பிடித்தம்' : 'Employee PF Deduction', m: a.employeePfMonthly, y: a.employeePfMonthly * 12 },
    { label: isTa ? 'பணியாளர் ESI பிடித்தம்' : 'Employee ESI Deduction', m: a.employeeEsiMonthly, y: a.employeeEsiMonthly * 12 },
    { label: isTa ? 'தொழில் வரி (Professional Tax)' : 'Professional Tax (PT)', m: a.professionalTaxMonthly, y: a.professionalTaxMonthly * 12 },
    { label: isTa ? 'மொத்த பிடித்தங்கள்' : 'Total Deductions', m: a.totalDeductionsMonthly, y: a.totalDeductionsMonthly * 12, bold: true, hl: '#FFF1F2' },
    { label: isTa ? 'மாதாந்திர நிகர கைக்கு கிடைக்கும் ஊதியம்' : 'Estimated Net Monthly Take-Home', m: a.netMonthlyTakeHome, y: a.netMonthlyTakeHome * 12, bold: true, hl: '#FFFBEB' },
  ];

  const metaParts = [
    company.officialEmail,
    company.officialPhone,
    company.officialWebsite,
    company.cinNumber ? `CIN: ${company.cinNumber}` : '',
    company.gstNumber ? `GSTIN: ${company.gstNumber}` : '',
    company.rbiNbfcRegistration ? `Reg: ${company.rbiNbfcRegistration}` : '',
  ].filter(Boolean);

  return `<!DOCTYPE html>
<html lang="${isTa ? 'ta' : 'en'}">
<head>
  <meta charset="UTF-8" />
  <title>${escapeBondHtml(offer.offerReference)} - ${escapeBondHtml(offer.employeeName)}</title>
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body {
      margin: 0;
      padding: 0;
      font-family: ${
        isTa
          ? "'Noto Sans Tamil', 'Nirmala UI', 'Latha', 'Segoe UI', Arial, sans-serif"
          : "'Inter', 'Segoe UI', Arial, sans-serif"
      };
      color: #0F172A;
      background: #ffffff;
      font-size: ${isTa ? '10.5px' : '11px'};
      line-height: 1.5;
    }
    .offer-wrap { padding: 14px 20px; background: #ffffff; }
    .letterhead {
      background: #0B1F3A;
      color: #ffffff;
      border-bottom: 3px solid #D4AF37;
      border-radius: 8px 8px 0 0;
      padding: 12px 16px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
    }
    .lh-left { display: flex; align-items: center; gap: 12px; }
    .lh-logo { width: 42px; height: 42px; background: #fff; border-radius: 6px; padding: 3px; object-fit: contain; }
    .lh-title { margin: 0; font-size: 15px; font-weight: 800; color: #F5D061; letter-spacing: 0.4px; }
    .lh-sub { margin: 2px 0 0 0; font-size: 9px; color: #E2E8F0; }
    .lh-right { text-align: right; font-size: 9.5px; }
    .lh-ref { color: #F5D061; font-weight: 800; font-family: monospace; }
    .meta-strip {
      display: flex; justify-content: space-between; font-size: 10px; font-weight: 700; color: #0B1F3A;
      margin: 10px 0 8px 0;
    }
    .cand-box {
      background: #F8FAFC; border: 1px solid #CBD5E1; border-radius: 8px; padding: 10px 12px; margin-bottom: 12px; font-size: 10px;
    }
    .subject-line {
      font-size: 12px; font-weight: 800; color: #0B1F3A; border-bottom: 2px solid #D4AF37; padding-bottom: 4px; margin-bottom: 10px;
    }
    .clause-item { margin-bottom: 8px; text-align: justify; }
    .clause-item strong { color: #0B1F3A; display: block; font-size: 10.5px; }
    .auth-qr-box {
      margin-top: 12px; background: #F8FAFC; border: 1px solid #CBD5E1; border-radius: 8px; padding: 12px;
      display: flex; justify-content: space-between; align-items: center; gap: 14px; page-break-inside: avoid;
    }
    .seal-img { width: 64px; height: 64px; object-fit: contain; margin: 4px 0; }
    .qr-box {
      border: 1px solid #0B1F3A; border-radius: 6px; padding: 8px; background: #ffffff;
      display: flex; align-items: center; gap: 8px; min-width: 195px;
    }
    .accept-box {
      margin-top: 12px; background: #FFFBEB; border: 1.5px solid #D4AF37; border-radius: 8px; padding: 12px;
      page-break-inside: avoid;
    }
    .sig-line-row { display: flex; justify-content: space-between; margin-top: 26px; font-size: 10px; }
    .page-break { page-break-before: always; break-before: page; margin-top: 16px; border-top: 1px dashed #CBD5E1; padding-top: 14px; }
    table.ctc-table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 10px; }
    table.ctc-table th { background: #0B1F3A; color: #ffffff; padding: 7px 10px; text-align: left; }
    table.ctc-table th.num, table.ctc-table td.num { text-align: right; font-family: monospace; }
    table.ctc-table td { border-bottom: 1px solid #E2E8F0; padding: 6px 10px; }
    .notes-box { margin-top: 12px; background: #F8FAFC; border: 1px solid #CBD5E1; border-radius: 8px; padding: 10px 12px; font-size: 9.5px; color: #475569; }
    @media print { .page-break { border-top: none; padding-top: 0; margin-top: 0; } }
  </style>
</head>
<body>
  <div class="offer-wrap">
    <div class="letterhead">
      <div class="lh-left">
        <img class="lh-logo" src="${GOLDEN_LEAF_LOGO_DATA_URL}" alt="Logo" />
        <div>
          <h1 class="lh-title">${escapeBondHtml(isTa ? 'கோல்டன் லீஃப் பைனான்ஸ் லிமிடெட்' : company.companyName.toUpperCase())}</h1>
          <p class="lh-sub">${escapeBondHtml(company.registeredOfficeAddress)}</p>
          <p class="lh-sub">${escapeBondHtml(metaParts.join(' | '))}</p>
        </div>
      </div>
      <div class="lh-right">
        <div class="lh-ref">${escapeBondHtml(offer.offerReference)}</div>
        <div>${isTa ? 'தேதி' : 'Issued'}: ${escapeBondHtml(issueDate)}</div>
      </div>
    </div>

    <div class="meta-strip">
      <span>${isTa ? 'நியமனக் குறிப்பு எண்' : 'Offer Reference'}: ${escapeBondHtml(offer.offerReference)}</span>
      <span>${isTa ? 'வழங்கிய தேதி' : 'Issue Date'}: ${escapeBondHtml(issueDate)} (v${offer.versionNo})</span>
    </div>

    <div class="cand-box">
      <div style="font-weight:800;color:#0B1F3A;font-size:11px;margin-bottom:3px;">${isTa ? 'பெறுநர்:' : 'To:'} ${escapeBondHtml(offer.employeeName)}</div>
      <div>${isTa ? 'பணியாளர் எண்' : 'Employee ID'}: <strong>${escapeBondHtml(offer.employeeId)}</strong> &nbsp;|&nbsp; ${isTa ? 'கிளை' : 'Branch'}: <strong>${escapeBondHtml(offer.branchName)}</strong></div>
      <div>${isTa ? 'மின்னஞ்சல்' : 'Email'}: ${escapeBondHtml(offer.candidateEmail)} &nbsp;|&nbsp; ${isTa ? 'கைபேசி' : 'Mobile'}: ${escapeBondHtml(offer.candidateMobile)}</div>
      <div>${isTa ? 'முகவரி' : 'Address'}: ${escapeBondHtml(offer.candidateAddress || (isTa ? 'பதிவில் உள்ள முகவரி' : 'As per Onboarding KYC Record'))}</div>
    </div>

    <div class="subject-line">
      ${isTa ? 'பொருள்: பணி நியமனக் கடிதம் — கோல்டன் லீஃப் பைனான்ஸ்' : 'SUBJECT: OFFER OF EMPLOYMENT — GOLDEN LEAF FINANCE'}
    </div>

    <p style="margin:0 0 6px 0;font-weight:700;color:#0B1F3A;">
      ${isTa ? `அன்புள்ள ${escapeBondHtml(offer.employeeName)},` : `Dear ${escapeBondHtml(offer.employeeName)},`}
    </p>
    <p style="margin:0 0 10px 0;text-align:justify;">
      ${
        isTa
          ? `${escapeBondHtml(company.companyName)} நிறுவனத்தின் ${escapeBondHtml(offer.branchName)} கிளையில் ${escapeBondHtml(offer.designation)} பதவியில் உங்களைப் பணியமர்த்துவதில் மகிழ்ச்சி அடைகிறோம். உங்கள் பணி நியமனம் கீழ்க்கண்ட விதிமுறைகளுக்கு உட்பட்டது:`
          : `We are pleased to offer you employment with ${escapeBondHtml(company.companyName)} in the role of ${escapeBondHtml(offer.designation)} at our ${escapeBondHtml(offer.branchName)} branch, based on our recent evaluation and administrative approval. Your employment with the Company will be governed by the terms and conditions outlined below:`
      }
    </p>

    ${clauses
      .map(
        ([h, b]) => `
      <div class="clause-item">
        <strong>${escapeBondHtml(h)}</strong>
        <span>${escapeBondHtml(b)}</span>
      </div>
    `
      )
      .join('')}

    <div class="auth-qr-box">
      <div>
        <div style="font-weight:800;color:#0B1F3A;">${isTa ? `${escapeBondHtml(company.companyName)} சார்பாக` : `For ${escapeBondHtml(company.companyName)}`}</div>
        ${company.useOfficialSeal ? `<img class="seal-img" src="${OFFICIAL_SEAL_DATA_URL}" alt="Official Seal" />` : ''}
        <div style="font-weight:800;color:#0B1F3A;">${escapeBondHtml(company.authorizedSignatoryName)}</div>
        <div style="font-size:9.5px;color:#475569;">${escapeBondHtml(company.authorizedSignatoryDesignation)}</div>
        <div style="font-size:9px;color:#64748B;">${isTa ? 'அங்கீகரித்தவர்' : 'Authorized By Admin'}: ${escapeBondHtml(offer.adminAuthorizedBy)} | ${isTa ? 'தேதி' : 'Date'}: ${escapeBondHtml(issueDate)}</div>
      </div>
      <div class="qr-box">
        ${qrDataUrl ? `<img src="${qrDataUrl}" alt="QR" style="width:60px;height:60px;object-fit:contain;" />` : ''}
        <div style="font-size:8.5px;line-height:1.35;">
          <strong style="color:#0B1F3A;display:block;">${isTa ? 'டிஜிட்டல் QR சரிபார்ப்பு' : 'DIGITAL QR VERIFY'}</strong>
          <span style="font-family:monospace;font-weight:700;">${escapeBondHtml(offer.verificationCode)}</span>
          <span style="display:block;color:#475569;">${isTa ? 'நம்பகத்தன்மையை சரிபார்க்க ஸ்கேன் செய்யவும்' : 'Scan to verify authenticity & status.'}</span>
        </div>
      </div>
    </div>

    <div class="accept-box">
      <div style="font-weight:800;color:#0B1F3A;margin-bottom:4px;">
        ${isTa ? 'விண்ணப்பதாரர் ஒப்புதல் மற்றும் உறுதிமொழி' : 'CANDIDATE ACCEPTANCE AND DECLARATION'}
      </div>
      <p style="margin:0;text-align:justify;">
        ${
          isTa
            ? `நான், ${escapeBondHtml(offer.employeeName)}, பணி நியமனக் குறிப்பு ${escapeBondHtml(offer.offerReference)}-ல் குறிப்பிடப்பட்டுள்ள விதிமுறைகள், நிபந்தனைகள் மற்றும் இணைப்பு A ஊதிய விவரங்களின்படி ${escapeBondHtml(company.companyName)} நிறுவனத்தில் ${escapeBondHtml(offer.designation)} பதவியை ஏற்றுக்கொள்கிறேன்.`
            : `I, ${escapeBondHtml(offer.employeeName)}, accept the offer of employment with ${escapeBondHtml(company.companyName)} for the position of ${escapeBondHtml(offer.designation)} under the terms, conditions, and Annexure A compensation stated in Offer Reference ${escapeBondHtml(offer.offerReference)}.`
        }
      </p>
      <div class="sig-line-row">
        <div>${isTa ? 'விண்ணப்பதாரர் கையொப்பம்' : 'Candidate Signature'}: _______________________</div>
        <div>${isTa ? 'தேதி' : 'Date'}: _______________</div>
      </div>
      <div class="sig-line-row" style="margin-top:8px;font-weight:700;">
        <div>${isTa ? 'பெயர்' : 'Name'}: ${escapeBondHtml(offer.employeeName)}</div>
        <div>${isTa ? 'பணியாளர் எண்' : 'Employee ID'}: ${escapeBondHtml(offer.employeeId)}</div>
      </div>
    </div>

    <div class="page-break">
      <div style="font-size:13px;font-weight:800;color:#0B1F3A;margin-bottom:2px;">
        ${isTa ? 'இணைப்பு A — ஊதிய அமைப்பு விவரம் (CTC BREAKDOWN)' : 'ANNEXURE A — COMPENSATION STRUCTURE (CTC BREAKDOWN)'}
      </div>
      <div style="font-size:9.5px;color:#475569;margin-bottom:8px;">
        ${isTa ? 'பணியாளர்' : 'Employee'}: <strong>${escapeBondHtml(offer.employeeName)}</strong> (${escapeBondHtml(offer.employeeId)}) &nbsp;|&nbsp; ${isTa ? 'பதவி' : 'Designation'}: <strong>${escapeBondHtml(offer.designation)}</strong> &nbsp;|&nbsp; ${isTa ? 'கிளை' : 'Branch'}: <strong>${escapeBondHtml(offer.branchName)}</strong>
      </div>
      <table class="ctc-table">
        <thead>
          <tr>
            <th>${isTa ? 'ஊதியக் கூறு' : 'Salary Component'}</th>
            <th class="num">${isTa ? 'மாதாந்திரம் (₹)' : 'Monthly (INR)'}</th>
            <th class="num">${isTa ? 'ஆண்டுத் தொகை (₹)' : 'Annual (INR)'}</th>
          </tr>
        </thead>
        <tbody>
          ${annexureRows
            .map(
              (r) => `
            <tr style="${r.hl ? `background:${r.hl};` : ''}${r.bold ? 'font-weight:800;' : ''}">
              <td>${escapeBondHtml(r.label)}</td>
              <td class="num">${escapeBondHtml(fmtInr(r.m))}</td>
              <td class="num">${escapeBondHtml(fmtInr(r.y))}</td>
            </tr>
          `
            )
            .join('')}
        </tbody>
      </table>
      <div class="notes-box">
        <strong style="color:#0B1F3A;display:block;margin-bottom:3px;">
          ${isTa ? 'ஊதியம் மற்றும் சட்டப்பூர்வ குறிப்புகள்' : 'Payroll Integration & Statutory Notes'}
        </strong>
        <div>• ${isTa ? 'ஊதிய சுழற்சி' : 'Payment Cycle'}: ${escapeBondHtml(a.salaryPaymentCycle)}</div>
        <div>• ${
          isTa
            ? 'கோல்டன் லீஃப் பைனான்ஸ் ஊதிய அமைப்புடன் இணைக்கப்பட்டுள்ளது (பணியில் சேரும் தேதியிலிருந்து அமலாகும்).'
            : 'Synchronized with Golden Leaf Finance Payroll Engine (Effective Date = Date of Joining).'
        }</div>
        <div>• ${
          isTa
            ? 'வருமான வரி / TDS விதிகள் நடைமுறையில் உள்ள இந்திய வரிச் சட்டங்களின்படி பொருந்தும்.'
            : 'TDS / Income Tax applies as per prevailing Indian Income Tax rules and employee declarations.'
        }</div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

export async function downloadBilingualOfferLetterPdf(
  offer: OfferLetterRecord,
  company: CompanySignatoryConfig,
  language: AppDocLanguage,
  originUrl?: string
): Promise<void> {
  const safeEmp = offer.employeeId.replace(/[^A-Za-z0-9_-]/g, '_');
  const safeRef = offer.offerReference.replace(/[^A-Z0-9_-]/g, '_');
  if (language === 'en' && offer.pdfDataUrl) {
    const link = document.createElement('a');
    link.href = offer.pdfDataUrl;
    link.download = offer.pdfFileName || `GLF_Offer_Letter_${safeEmp}_${safeRef}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return;
  }
  const qr = await generateOfferQrDataUrl(offer, originUrl);
  const html = buildOfferLetterPrintHtml(offer, company, language, qr);
  const fileName = `GLF_Offer_Letter_${safeEmp}_${safeRef}_${language.toUpperCase()}.pdf`;
  await downloadHtmlStringAsA4Pdf(html, fileName, { singlePage: false });
}

export async function printBilingualOfferLetter(
  offer: OfferLetterRecord,
  company: CompanySignatoryConfig,
  language: AppDocLanguage,
  originUrl?: string
): Promise<void> {
  const qr = await generateOfferQrDataUrl(offer, originUrl);
  const html = buildOfferLetterPrintHtml(offer, company, language, qr);
  openHtmlPrintWindow(html);
}
