// ──────────────────────────────────────────────────
// Golden Leaf Finance — Sample Printable Template 2
// Official Relieving Letter & Experience Certificate
// Production-Ready • Section 9 Specification Compliant • Print-Optimized
// ──────────────────────────────────────────────────

import React, { useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Printer, Download, Loader2, Award, Lock } from 'lucide-react';
import { type ResignationRecord } from '../../../types/resignation.types';
import {
  isResignationRelievedStatus,
  getWorkflowTypeForRecord,
} from '../../../services/resignationService';
import { OFFICIAL_SEAL_URL, OFFICIAL_SEAL_DATA_URL } from '../../../utils/officialSealDataUrl';
import type { AppDocLanguage } from '../../../utils/documentLanguage';
import { DocumentLanguageToggle } from '../../../components/common/DocumentLanguageToggle';
import { downloadElementAsA4Pdf } from '../../../utils/documentHtmlPdf';

interface RelievingLetterModalProps {
  isOpen: boolean;
  onClose: () => void;
  record: ResignationRecord | null;
}

const formatLetterDate = (raw?: string): string => {
  if (!raw) return '—';
  const trimmed = raw.trim().slice(0, 10);
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const monthIdx = Number(m) - 1;
    if (monthIdx >= 0 && monthIdx < 12) {
      return `${d} ${months[monthIdx]} ${y}`;
    }
  }
  return raw;
};

export const RelievingLetterModal: React.FC<RelievingLetterModalProps> = ({
  isOpen,
  onClose,
  record,
}) => {
  const [language, setLanguage] = useState<AppDocLanguage>('en');
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const printAreaRef = useRef<HTMLDivElement>(null);

  if (!isOpen || !record) return null;

  const isTa = language === 'ta';
  // System Control Rule: Print button stays locked until final resignation approval is completed
  const wfType = getWorkflowTypeForRecord(record);
  const isAllStagesApproved = isResignationRelievedStatus(record.status);
  const approvalFlowSummary =
    wfType === 'HR_ONE_STEP'
      ? isTa
        ? 'நிர்வாகியின் இறுதி ஒப்புதல் (1-நிலை HR அனுமதி)'
        : 'Admin final authorization (1-Step HR clearance)'
      : isTa
        ? 'நான்கு-நிலை ஒப்புதல் செயல்முறை (நிலை 1, நிலை 2 HR, நிலை 3 Admin மற்றும் நிலை 4 HR இறுதி)'
        : 'our four-stage approval process involving Stage 1, Stage 2 (HR), Stage 3 (Admin), and Stage 4 (HR Final)';

  const handlePrint = () => {
    if (!isAllStagesApproved) return;
    window.print();
  };

  const handleDownloadPdf = async () => {
    if (!isAllStagesApproved || !printAreaRef.current) return;
    setIsDownloadingPdf(true);
    try {
      const safeId = (record.employeeId || 'RELIEVING').replace(/[^A-Za-z0-9_-]/g, '_');
      await downloadElementAsA4Pdf(
        printAreaRef.current,
        `Relieving_Letter_${safeId}${isTa ? '_TA' : ''}.pdf`,
        { singlePage: true }
      );
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const letterRef = record.stage3.officialRelievingLetterRefNo || 'GLF/HR/REL/2026/001';
  const rawIssueDate = record.stage3.approvedAt ? record.stage3.approvedAt.slice(0, 10) : record.finalLastWorkingDay;
  const formattedIssueDate = formatLetterDate(rawIssueDate);
  const formattedJoiningDate = formatLetterDate(record.dateOfJoining);
  const formattedLwdDate = formatLetterDate(record.finalLastWorkingDay);
  const formattedResignDate = formatLetterDate(record.resignationDate);
  const noticePeriodText =
    record.category === 'IMMEDIATE_EMERGENCY'
      ? `Approved Medical / Accident Waiver (Ref: ${record.emergencyMedicalRefNo || 'MED-REF'})`
      : `${record.roleNoticeRequirementDays} Working Days`;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 print:p-0 print:bg-white print:static print:z-auto">
        <motion.div
          initial={{ opacity: 0, scale: 0.98, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: 10 }}
          className="relative bg-white rounded-3xl w-full max-w-3xl shadow-2xl overflow-hidden max-h-[92dvh] flex flex-col print:max-w-none print:max-h-none print:shadow-none print:rounded-none font-sans text-xs"
        >
          {/* Top Bar (Hidden in Print) */}
          <div className="print:hidden px-4 sm:px-6 py-3.5 sm:py-4 bg-gray-50 border-b border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0 font-sans">
            <div className="flex items-center gap-2">
              <span className="p-2 rounded-xl bg-[#0B1F3A] text-[#D4AF37]">
                <Award size={18} />
              </span>
              <div>
                <h3 className="text-sm font-extrabold text-[#0B1F3A]">
                  Relieving Letter & Experience Certificate
                </h3>
                <p className="text-[11px] text-gray-500">
                  Ref: <strong>{letterRef}</strong> • Status:{' '}
                  {isAllStagesApproved ? (
                    <strong className="text-emerald-700">Final Clearance Approved (Unlocked)</strong>
                  ) : (
                    <strong className="text-amber-700">Pending Approval (Locked)</strong>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
              <DocumentLanguageToggle language={language} onChange={setLanguage} variant="light" />
              {/* 9.5 Strict System Control Rule */}
              {isAllStagesApproved ? (
                <>
                  <button
                    type="button"
                    disabled={isDownloadingPdf}
                    onClick={handleDownloadPdf}
                    className="px-3.5 py-2 rounded-xl bg-[#FAF8F3] hover:bg-[#F3EBD3] text-[#0B1F3A] border border-[#D4AF37]/60 text-xs font-bold flex items-center gap-1.5 transition-colors shadow-2xs min-h-[38px] cursor-pointer disabled:opacity-60"
                  >
                    {isDownloadingPdf ? <Loader2 size={14} className="animate-spin text-[#8C6808]" /> : <Download size={14} className="text-[#8C6808]" />}
                    <span>{isDownloadingPdf ? (isTa ? 'உருவாகிறது...' : 'Generating...') : isTa ? 'PDF பதிவிறக்கம்' : 'Download PDF'}</span>
                  </button>
                  <button
                    onClick={handlePrint}
                    className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1.5 transition-colors shadow-xs min-h-[38px] cursor-pointer"
                  >
                    <Printer size={15} />
                    <span>{isTa ? 'கடிதம் அச்சிடு' : 'Print Relieving Letter'}</span>
                  </button>
                </>
              ) : (
                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-bold min-h-[38px]">
                  <Lock size={14} className="text-amber-700" />
                  <span>{isTa ? 'அச்சிடுதல் பூட்டப்பட்டுள்ளது' : 'Printing Locked'}</span>
                </div>
              )}

              <button
                onClick={onClose}
                className="p-2 rounded-xl text-gray-400 hover:text-gray-700 hover:bg-gray-200 transition-colors cursor-pointer min-h-[38px] min-w-[38px] flex items-center justify-center"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Locked Watermark Notice if not all approved */}
          {!isAllStagesApproved && (
            <div className="print:hidden bg-amber-50 border-b border-amber-200 p-3 text-center text-xs text-amber-900 font-sans font-semibold">
              ⚠️ Security Lock Active: This certificate remains locked until {wfType === 'HR_ONE_STEP' ? 'Admin 1-Step Approval' : 'all 4 clearance stages (Stage 1 → HR → Admin → HR Final)'} are completed.
            </div>
          )}

          {/* Printable Document Body */}
          <div ref={printAreaRef} className="p-6 sm:p-10 overflow-y-auto print:overflow-visible print:p-8 space-y-5 text-slate-900 leading-relaxed font-sans">
            {/* Header / Letterhead */}
            <div className="border-b-2 border-[#0B1F3A] pb-4 text-center space-y-2">
              <h1 className="text-2xl sm:text-[26px] font-black text-[#0B1F3A] tracking-[0.14em] uppercase">
                {isTa ? 'கோல்டன் லீஃப் பைனான்ஸ் லிமிடெட்' : 'GOLDENLEAF FINANCE LIMITED'}
              </h1>
              <div className="w-24 h-0.5 bg-[#D4AF37] mx-auto" />
              <p className="text-[11px] font-extrabold text-[#0B1F3A] uppercase tracking-[0.18em]">
                {isTa
                  ? 'அதிகாரப்பூர்வ பணி விடுவிப்பு & அனுபவச் சான்றிதழ்'
                  : 'Official Relieving Letter & Experience Certificate'}
              </p>
            </div>

            {/* Balanced Two-Column Addressee & Reference Metadata Box */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center bg-slate-50/80 border border-slate-200 rounded-xl px-4 py-3.5 text-xs">
              <div className="space-y-0.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  {isTa ? 'பெறுநர்' : 'To'}
                </div>
                <div className="text-[15px] font-extrabold text-[#0B1F3A] leading-tight">
                  {record.employeeName}
                </div>
                <div className="text-xs font-semibold text-slate-700">{record.designation}</div>
              </div>

              <div className="space-y-1 sm:border-l sm:border-slate-200 sm:pl-4 tabular-nums">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[11px] text-slate-500 font-medium">
                    {isTa ? 'கடித எண்' : 'Letter Ref No.'}
                  </span>
                  <span className="text-[11.5px] font-bold text-[#0B1F3A] tracking-tight">{letterRef}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[11px] text-slate-500 font-medium">
                    {isTa ? 'பணியாளர் எண்' : 'Employee ID'}
                  </span>
                  <span className="text-[11.5px] font-bold text-[#0B1F3A]">{record.employeeId}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[11px] text-slate-500 font-medium">
                    {isTa ? 'வழங்கிய தேதி' : 'Issue Date'}
                  </span>
                  <span className="text-[11.5px] font-bold text-slate-900">{formattedIssueDate}</span>
                </div>
              </div>
            </div>

            {/* Subject & Formal Certification Paragraphs */}
            <div className="space-y-3.5 text-slate-800">
              <div className="text-[13px] font-bold text-[#0B1F3A] border-b border-slate-200 pb-2">
                {isTa
                  ? 'பொருள்: பணி விடுவிப்பு கடிதம் மற்றும் பணி அனுபவச் சான்றிதழ்'
                  : 'Subject: Relieving Letter Cum Experience Certificate'}
              </div>

              <div className="space-y-3 font-serif text-[13.5px] leading-[1.7] text-slate-800 text-justify">
                {isTa ? (
                  <>
                    <p>
                      இதன் மூலம் சான்றளிப்பதாவது: <strong className="font-sans font-bold text-[#0B1F3A]">{record.employeeName}</strong> (பணியாளர் எண்: <strong className="font-sans font-bold text-[#0B1F3A] tabular-nums">{record.employeeId}</strong>) கோல்டன் லீஃப் பைனான்ஸ் லிமிடெட் நிறுவனத்தில் <strong className="font-sans font-semibold text-slate-900">{record.designation}</strong> பதவியில் <strong className="font-sans font-semibold text-[#0B1F3A] tabular-nums">{formattedJoiningDate}</strong> முதல் <strong className="font-sans font-semibold text-[#0B1F3A] tabular-nums">{formattedLwdDate}</strong> வரை பணியாற்றினார்.
                    </p>
                    <p>
                      <strong className="font-sans font-semibold text-[#0B1F3A] tabular-nums">{formattedResignDate}</strong> தேதியிட்ட உங்கள் பணி விலகல் கடிதம் {approvalFlowSummary} மூலம் சரிபார்க்கப்பட்டு ஏற்றுக்கொள்ளப்பட்டது.
                    </p>
                    <p>
                      உங்கள் முன்னறிவிப்பு காலமான <strong className="font-sans font-semibold text-[#0B1F3A] tabular-nums">{noticePeriodText}</strong> மற்றும் அனைத்து பொறுப்புகள், ஆவணங்களை ஒப்படைத்ததைத் தொடர்ந்து, <strong className="font-sans font-semibold text-[#0B1F3A] tabular-nums">{formattedLwdDate}</strong> பணி நேர முடிவில் பணியிலிருந்து அதிகாரப்பூர்வமாக விடுவிக்கப்படுகிறீர்கள்.
                    </p>
                  </>
                ) : (
                  <>
                    <p>
                      This is to certify that{' '}
                      <strong className="font-sans font-bold text-[#0B1F3A]">{record.employeeName}</strong>{' '}
                      (Employee ID:{' '}
                      <strong className="font-sans font-bold text-[#0B1F3A] tabular-nums">{record.employeeId}</strong>)
                      was employed with Goldenleaf Finance Limited as a{' '}
                      <strong className="font-sans font-semibold text-slate-900">{record.designation}</strong>{' '}
                      from{' '}
                      <strong className="font-sans font-semibold text-[#0B1F3A] tabular-nums">{formattedJoiningDate}</strong>{' '}
                      to{' '}
                      <strong className="font-sans font-semibold text-[#0B1F3A] tabular-nums">{formattedLwdDate}</strong>.
                    </p>

                    <p>
                      With reference to your resignation dated{' '}
                      <strong className="font-sans font-semibold text-[#0B1F3A] tabular-nums">{formattedResignDate}</strong>,
                      we hereby inform you that your resignation has been duly verified and accepted through{' '}
                      {approvalFlowSummary}.
                    </p>

                    <p>
                      Having completed your required notice period of{' '}
                      <strong className="font-sans font-semibold text-[#0B1F3A] tabular-nums">
                        {noticePeriodText}
                      </strong>{' '}
                      and handed over all company responsibilities, customer portfolios, and field materials, you are officially relieved from your duties at the close of working hours on{' '}
                      <strong className="font-sans font-semibold text-[#0B1F3A] tabular-nums">{formattedLwdDate}</strong>.
                    </p>
                  </>
                )}
              </div>
            </div>

            {/* Employment Summary Table — Cleanly Aligned Labels & Right-Aligned Values/Numbers */}
            <div className="pt-1">
              <div className="text-[11px] font-black uppercase tracking-wider text-[#0B1F3A] mb-2 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#D4AF37]" />
                <span>{isTa ? 'பணி விவர சுருக்கம்' : 'Employment Summary'}</span>
              </div>
              <div className="border border-slate-300 rounded-xl overflow-hidden">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 font-bold uppercase text-[10.5px] tracking-wider border-b border-slate-300">
                      <th className="py-2.5 px-4 text-left border-r border-slate-200 w-[46%]">
                        {isTa ? 'விவரங்கள்' : 'Particulars'}
                      </th>
                      <th className="py-2.5 px-4 text-right w-[54%]">
                        {isTa ? 'சரிபார்க்கப்பட்ட பதிவு' : 'Verified Record'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 tabular-nums">
                    <tr>
                      <td className="py-2.5 px-4 font-medium text-slate-600 border-r border-slate-200">
                        {isTa ? 'பணியாளர் எண்' : 'Employee ID'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-bold text-[#0B1F3A]">{record.employeeId}</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 font-medium text-slate-600 border-r border-slate-200">
                        {isTa ? 'இறுதிப் பதவி' : 'Last Held Designation'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-bold text-slate-900">{record.designation}</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 font-medium text-slate-600 border-r border-slate-200">
                        {isTa ? 'பணியில் சேர்ந்த தேதி' : 'Date of Joining'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-bold text-slate-900">{formattedJoiningDate}</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 font-medium text-slate-600 border-r border-slate-200">
                        {isTa ? 'இறுதிப் பணி நாள் (LWD)' : 'Last Working Day (LWD)'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-bold text-[#0B1F3A]">{formattedLwdDate}</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 font-medium text-slate-600 border-r border-slate-200">
                        {isTa ? 'முன்னறிவிப்பு காலம்' : 'Notice Period'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-bold text-slate-900">{noticePeriodText}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <p className="text-[12.5px] font-serif text-slate-700 italic leading-relaxed">
              {isTa
                ? 'கோல்டன் லீஃப் பைனான்ஸ் லிமிடெட் நிறுவனத்தில் உங்கள் சிறந்த பங்களிப்பிற்கு நன்றி; உங்கள் எதிர்கால முயற்சிகளில் வெற்றி பெற வாழ்த்துகிறோம்.'
                : 'We appreciate your valuable contributions during your association with Goldenleaf Finance Limited and wish you every success in your future endeavors.'}
            </p>

            {/* Balanced Two-Column Footer & Official Seal */}
            <div className="pt-5 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-6 items-end text-xs">
              <div className="space-y-1.5 bg-slate-50 border border-slate-200 rounded-xl p-3.5 tabular-nums">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#0B1F3A]">
                  {isTa ? 'சான்றிதழ் சரிபார்ப்பு' : 'Certificate Verification'}
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-500 font-medium">{isTa ? 'குறிப்பு எண்' : 'Reference No.'}</span>
                  <span className="font-bold text-[#0B1F3A]">{letterRef}</span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-500 font-medium">{isTa ? 'வழங்கிய தேதி' : 'Issue Date'}</span>
                  <span className="font-bold text-slate-800">{formattedIssueDate}</span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-500 font-medium">{isTa ? 'நிலை' : 'Clearance Status'}</span>
                  <span className="font-bold text-emerald-700">
                    {isTa ? 'அங்கீகரிக்கப்பட்டது & விடுவிக்கப்பட்டது' : 'Approved & Relieved'}
                  </span>
                </div>
              </div>

              <div className="space-y-1 text-center w-60 sm:justify-self-end mx-auto sm:mx-0">
                <img
                  src={OFFICIAL_SEAL_URL}
                  onError={(e) => {
                    if (e.currentTarget.src !== OFFICIAL_SEAL_DATA_URL) {
                      e.currentTarget.src = OFFICIAL_SEAL_DATA_URL;
                    }
                  }}
                  alt="Golden Leaf Finance Official Seal"
                  className="w-24 h-24 object-contain mx-auto mb-1 pointer-events-none select-none drop-shadow-xs"
                />
                <div className="pb-1 border-b border-slate-400 flex items-center justify-center font-bold text-[#0B1F3A]">
                  {record.stage3.approvedBy || 'Authorized Signatory'}
                </div>
                <div className="font-bold text-[#0B1F3A] uppercase tracking-wide text-[11px] pt-1">
                  {isTa ? 'அங்கீகரித்தவர் — கோல்டன் லீஃப் பைனான்ஸ்' : 'Authorised By — Golden Leaf Finance'}
                </div>
                <div className="text-[10px] text-slate-500">
                  {isTa ? 'கோல்டன் லீஃப் பைனான்ஸ் (அதிகாரப்பூர்வ முத்திரை)' : 'Golden Leaf Finance (Official Seal)'}
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

export default RelievingLetterModal;
