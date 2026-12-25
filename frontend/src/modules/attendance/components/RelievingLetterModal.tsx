// ──────────────────────────────────────────────────
// Golden Leaf Finance — Sample Printable Template 2
// Official Relieving Letter & Experience Certificate
// Production-Ready • Section 9 Specification Compliant • Print-Optimized
// ──────────────────────────────────────────────────

import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Printer, ShieldCheck, Award, Lock, CheckCircle2 } from 'lucide-react';
import { type ResignationRecord } from '../../../types/resignation.types';
import {
  isResignationRelievedStatus,
  getWorkflowTypeForRecord,
} from '../../../services/resignationService';
import { OFFICIAL_SEAL_URL, OFFICIAL_SEAL_DATA_URL } from '../../../utils/officialSealDataUrl';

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
  if (!isOpen || !record) return null;

  // System Control Rule: Print button stays locked until final resignation approval is completed
  const wfType = getWorkflowTypeForRecord(record);
  const isAllStagesApproved = isResignationRelievedStatus(record.status);
  const approvalFlowSummary =
    wfType === 'HR_ONE_STEP'
      ? 'Admin final authorization (1-Step HR clearance)'
      : 'our four-stage approval process involving Stage 1, Stage 2 (HR), Stage 3 (Admin), and Stage 4 (HR Final)';

  const handlePrint = () => {
    if (!isAllStagesApproved) return;
    window.print();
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
              {/* 9.5 Strict System Control Rule */}
              {isAllStagesApproved ? (
                <button
                  onClick={handlePrint}
                  className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1.5 transition-colors shadow-xs min-h-[38px]"
                >
                  <Printer size={15} />
                  <span>Print Relieving Letter</span>
                </button>
              ) : (
                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-bold min-h-[38px]">
                  <Lock size={14} className="text-amber-700" />
                  <span>Printing Locked</span>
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
          <div className="p-6 sm:p-10 overflow-y-auto print:overflow-visible print:p-8 space-y-5 text-slate-900 leading-relaxed font-sans">
            {/* Header / Letterhead */}
            <div className="border-b-2 border-[#0B1F3A] pb-4 text-center space-y-2">
              <h1 className="text-2xl sm:text-[26px] font-black text-[#0B1F3A] tracking-[0.14em] uppercase">
                GOLDENLEAF FINANCE LIMITED
              </h1>
              <div className="w-24 h-0.5 bg-[#D4AF37] mx-auto" />
              <p className="text-[11px] font-extrabold text-[#0B1F3A] uppercase tracking-[0.18em]">
                Official Relieving Letter &amp; Experience Certificate
              </p>
            </div>

            {/* Balanced Two-Column Addressee & Reference Metadata Box */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center bg-slate-50/80 border border-slate-200 rounded-xl px-4 py-3.5 text-xs">
              <div className="space-y-0.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">To</div>
                <div className="text-[15px] font-extrabold text-[#0B1F3A] leading-tight">
                  {record.employeeName}
                </div>
                <div className="text-xs font-semibold text-slate-700">{record.designation}</div>
              </div>

              <div className="space-y-1 sm:border-l sm:border-slate-200 sm:pl-4 tabular-nums">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[11px] text-slate-500 font-medium">Letter Ref No.</span>
                  <span className="text-[11.5px] font-bold text-[#0B1F3A] tracking-tight">{letterRef}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[11px] text-slate-500 font-medium">Employee ID</span>
                  <span className="text-[11.5px] font-bold text-[#0B1F3A]">{record.employeeId}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[11px] text-slate-500 font-medium">Issue Date</span>
                  <span className="text-[11.5px] font-bold text-slate-900">{formattedIssueDate}</span>
                </div>
              </div>
            </div>

            {/* Subject & Formal Certification Paragraphs */}
            <div className="space-y-3.5 text-slate-800">
              <div className="text-[13px] font-bold text-[#0B1F3A] border-b border-slate-200 pb-2">
                Subject: Relieving Letter Cum Experience Certificate
              </div>

              <div className="space-y-3 font-serif text-[13.5px] leading-[1.7] text-slate-800 text-justify">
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
              </div>
            </div>

            {/* Employment Summary Table — Cleanly Aligned Labels & Right-Aligned Values/Numbers */}
            <div className="pt-1">
              <div className="text-[11px] font-black uppercase tracking-wider text-[#0B1F3A] mb-2 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#D4AF37]" />
                <span>Employment Summary</span>
              </div>
              <div className="border border-slate-300 rounded-xl overflow-hidden">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 font-bold uppercase text-[10.5px] tracking-wider border-b border-slate-300">
                      <th className="py-2.5 px-4 text-left border-r border-slate-200 w-[46%]">Particulars</th>
                      <th className="py-2.5 px-4 text-right w-[54%]">Verified Record</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 tabular-nums">
                    <tr>
                      <td className="py-2.5 px-4 font-medium text-slate-600 border-r border-slate-200">Employee ID</td>
                      <td className="py-2.5 px-4 text-right font-bold text-[#0B1F3A]">{record.employeeId}</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 font-medium text-slate-600 border-r border-slate-200">Last Held Designation</td>
                      <td className="py-2.5 px-4 text-right font-bold text-slate-900">{record.designation}</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 font-medium text-slate-600 border-r border-slate-200">Date of Joining</td>
                      <td className="py-2.5 px-4 text-right font-bold text-slate-900">{formattedJoiningDate}</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 font-medium text-slate-600 border-r border-slate-200">Last Working Day (LWD)</td>
                      <td className="py-2.5 px-4 text-right font-bold text-[#0B1F3A]">{formattedLwdDate}</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 font-medium text-slate-600 border-r border-slate-200">Notice Period</td>
                      <td className="py-2.5 px-4 text-right font-bold text-slate-900">{noticePeriodText}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <p className="text-[12.5px] font-serif text-slate-700 italic leading-relaxed">
              We appreciate your valuable contributions during your association with Goldenleaf Finance Limited and wish you every success in your future endeavors.
            </p>

            {/* Balanced Two-Column Footer & Official Seal */}
            <div className="pt-5 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-6 items-end text-xs">
              <div className="space-y-1.5 bg-slate-50 border border-slate-200 rounded-xl p-3.5 tabular-nums">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#0B1F3A]">
                  Certificate Verification
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-500 font-medium">Reference No.</span>
                  <span className="font-bold text-[#0B1F3A]">{letterRef}</span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-500 font-medium">Issue Date</span>
                  <span className="font-bold text-slate-800">{formattedIssueDate}</span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-500 font-medium">Clearance Status</span>
                  <span className="font-bold text-emerald-700">Approved &amp; Relieved</span>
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
                  Authorised By — Golden Leaf Finance
                </div>
                <div className="text-[10px] text-slate-500">Golden Leaf Finance (Official Seal)</div>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

export default RelievingLetterModal;
