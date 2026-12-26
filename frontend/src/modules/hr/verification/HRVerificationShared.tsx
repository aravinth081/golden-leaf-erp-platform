// ──────────────────────────────────────────────────
// Golden Leaf Finance — HR Shared Cross-Verification Modals & Viewers
// • Verification Status Badges & Checklist Decision Controls
// • Customer Read-Only Detail Modal (No Financial Fields)
// • Cross-Verification Workflow Modal + Audit History Timeline
// • Business Loan Photo & Document Viewer (Zoom In/Out, Full-Screen, PDF, Individual Verify)
// ──────────────────────────────────────────────────

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  X,
  Phone,
  MapPin,
  User,
  Users,
  ShieldCheck,
  FileText,
  ZoomIn,
  ZoomOut,
  Maximize2,
  RotateCcw,
  ImageOff,
  FileWarning,
  History,
  Check,
  Eye,
  MessageSquare,
} from 'lucide-react';
import type {
  ChecklistItemDecision,
  CrossVerificationActionType,
  CrossVerificationChecklist,
  CrossVerificationLoanType,
  CrossVerificationStatus,
  HRCrossVerificationRecord,
  HRUploadedDocumentItem,
} from '../../../types/hrCrossVerification.types';
import {
  computeCrossVerificationStatus,
  createDefaultChecklist,
  submitHRCrossVerification,
} from '../../../services/hrCrossVerificationService';
import { useAuthStore, useUIStore } from '../../../store';

export const VERIFICATION_STATUS_OPTIONS: CrossVerificationStatus[] = [
  'Pending Verification',
  'Partially Verified',
  'Cross-Verified',
  'Correction Required',
];

export const VerificationStatusBadge: React.FC<{ status: CrossVerificationStatus }> = ({
  status,
}) => {
  const meta = {
    'Cross-Verified': {
      cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      dot: 'bg-emerald-500',
    },
    'Partially Verified': {
      cls: 'bg-blue-50 text-blue-700 border-blue-200',
      dot: 'bg-blue-500',
    },
    'Correction Required': {
      cls: 'bg-rose-50 text-rose-700 border-rose-200',
      dot: 'bg-rose-500',
    },
    'Pending Verification': {
      cls: 'bg-amber-50 text-amber-800 border-amber-200',
      dot: 'bg-amber-500',
    },
  }[status];

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold whitespace-nowrap ${meta.cls}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
      <span>{status}</span>
    </span>
  );
};

export interface HRCustomerTarget {
  loanType: CrossVerificationLoanType;
  recordId: string;
  groupId?: string;
  groupName?: string;
  branchId: string;
  branchName: string;
  customerId?: string;
  customerName: string;
  customerPhone: string;
  nomineeName: string;
  nomineePhone: string;
  nomineeRelation?: string;
  residentialAddress: string;
  shopAddress?: string;
  businessName?: string;
  shopPhotoUrl?: string;
  homePhotoUrl?: string;
  documents?: HRUploadedDocumentItem[];
  verificationRecord: HRCrossVerificationRecord;
}

const DecisionButtonGroup: React.FC<{
  value: ChecklistItemDecision;
  onChange: (next: ChecklistItemDecision) => void;
}> = ({ value, onChange }) => (
  <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100 p-1 shrink-0">
    <button
      type="button"
      onClick={() => onChange('VERIFIED')}
      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
        value === 'VERIFIED'
          ? 'bg-emerald-600 text-white shadow-xs'
          : 'text-slate-600 hover:bg-white'
      }`}
    >
      Verified
    </button>
    <button
      type="button"
      onClick={() => onChange('MISMATCH')}
      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
        value === 'MISMATCH' || value === 'CORRECTION_REQUIRED'
          ? 'bg-rose-600 text-white shadow-xs'
          : 'text-slate-600 hover:bg-white'
      }`}
    >
      Mismatch
    </button>
    <button
      type="button"
      onClick={() => onChange('PENDING')}
      className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
        value === 'PENDING'
          ? 'bg-amber-500 text-white shadow-xs'
          : 'text-slate-500 hover:bg-white'
      }`}
    >
      Pending
    </button>
  </div>
);

/**
 * Modal 1: Read-Only Customer & Nominee Details (Zero Financial Information)
 */
export const HRCustomerDetailModal: React.FC<{
  target: HRCustomerTarget | null;
  onClose: () => void;
  onOpenVerify: (target: HRCustomerTarget) => void;
  onOpenMedia?: (target: HRCustomerTarget) => void;
}> = ({ target, onClose, onOpenVerify, onOpenMedia }) => {
  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [target, onClose]);

  if (!target || typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Customer Cross-Verification Details"
        onClick={onClose}
        className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-950/65 backdrop-blur-sm cursor-pointer font-sans"
      >
        <motion.div
          onClick={(e) => e.stopPropagation()}
          initial={{ scale: 0.96, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.96, opacity: 0 }}
          className="bg-white rounded-2xl border border-slate-200 w-[min(95vw,640px)] max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl cursor-default"
        >
          <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] px-5 py-4 border-b-2 border-[#D4AF37]/80 flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#F5D061]">
                Read-Only Customer Profile • {target.loanType.replace('_', ' ')}
              </div>
              <h3 className="text-sm sm:text-base font-bold text-white truncate">
                {target.customerName}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              aria-label="Close customer details"
            >
              <X size={16} />
            </button>
          </div>

          <div className="p-5 sm:p-6 space-y-4 overflow-y-auto custom-scrollbar text-xs flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#FAF8F3] border border-[#E6D5A7] rounded-xl px-4 py-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#7A5A0B] block">
                  Branch &amp; Record Reference
                </span>
                <span className="font-bold text-[#0B1F3A] text-xs">
                  {target.branchName} ({target.branchId}) &bull; {target.recordId}
                </span>
                {target.groupName && (
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    Group: <strong>{target.groupName}</strong> ({target.groupId})
                  </div>
                )}
              </div>
              <VerificationStatusBadge status={target.verificationRecord.status} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-2">
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#0B1F3A] flex items-center gap-1.5 pb-1.5 border-b border-slate-100">
                  <User size={13} className="text-[#D4AF37]" />
                  <span>Customer Details</span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10.5px] block">Customer Full Name</span>
                  <span className="font-bold text-[#0B1F3A] text-xs">{target.customerName}</span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10.5px] block">Customer Phone Number</span>
                  <span className="font-manrope font-semibold tabular-nums text-[#0B1F3A] inline-flex items-center gap-1">
                    <Phone size={11} className="text-[#D4AF37]" />
                    {target.customerPhone}
                  </span>
                </div>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-2">
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#0B1F3A] flex items-center gap-1.5 pb-1.5 border-b border-slate-100">
                  <Users size={13} className="text-[#D4AF37]" />
                  <span>Nominee Details</span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10.5px] block">Nominee Full Name</span>
                  <span className="font-bold text-[#0B1F3A] text-xs">
                    {target.nomineeName}
                    {target.nomineeRelation ? ` (${target.nomineeRelation})` : ''}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10.5px] block">Nominee Phone Number</span>
                  <span className="font-manrope font-semibold tabular-nums text-[#0B1F3A] inline-flex items-center gap-1">
                    <Phone size={11} className="text-[#D4AF37]" />
                    {target.nomineePhone}
                  </span>
                </div>
              </div>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-1.5">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#0B1F3A] flex items-center gap-1.5">
                <MapPin size={13} className="text-[#D4AF37]" />
                <span>Complete Residential Address</span>
              </div>
              <p className="text-slate-700 font-medium leading-relaxed">{target.residentialAddress}</p>
              {target.businessName && (
                <p className="text-[11px] text-slate-500 pt-1">
                  Business / Shop: <strong className="text-[#0B1F3A]">{target.businessName}</strong>
                  {target.shopAddress ? ` — ${target.shopAddress}` : ''}
                </p>
              )}
            </div>

            {target.verificationRecord.remarks && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                  Latest HR Verification Remarks
                </span>
                <p className="text-slate-700 font-medium">{target.verificationRecord.remarks}</p>
              </div>
            )}

            <div className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5">
              Original customer details are read-only for HR. Cross-verification does not approve, sanction, or disburse any loan.
            </div>
          </div>

          <div className="px-5 py-3.5 bg-[#FAF8F3]/70 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2 shrink-0">
            {target.loanType === 'BUSINESS_LOAN' && onOpenMedia && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenMedia(target);
                }}
                className="h-9 px-3.5 rounded-xl bg-white hover:bg-slate-100 text-[#0B1F3A] border border-slate-200 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Eye size={14} className="text-[#D4AF37]" />
                <span>Photos &amp; Documents</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenVerify(target);
              }}
              className="h-9 px-4 rounded-xl bg-[#0B1F3A] hover:bg-[#163864] text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ShieldCheck size={14} className="text-[#D4AF37]" />
              <span>Cross-Verify Customer</span>
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>,
    document.body
  );
};

/**
 * Modal 2: Cross-Verification Checklist, Actions, Remarks & Audit History
 */
export const HRCrossVerificationModal: React.FC<{
  target: HRCustomerTarget | null;
  initialAction?: CrossVerificationActionType;
  onClose: () => void;
  onUpdated: (record: HRCrossVerificationRecord) => void;
}> = ({ target, initialAction, onClose, onUpdated }) => {
  const user = useAuthStore((s) => s.user);
  const { addToast } = useUIStore();

  const [checklist, setChecklist] = useState<CrossVerificationChecklist>(() =>
    createDefaultChecklist(target?.loanType || 'GROUP_LOAN')
  );
  const [remarks, setRemarks] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!target) return;
    setChecklist(
      target.verificationRecord?.checklist || createDefaultChecklist(target.loanType)
    );
    setRemarks(target.verificationRecord?.remarks || '');
  }, [target, initialAction]);

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [target, onClose]);

  if (!target || typeof document === 'undefined') return null;

  const livePreviewStatus = computeCrossVerificationStatus(target.loanType, checklist);

  const executeSubmit = (action: CrossVerificationActionType) => {
    if (!user) return;
    if (
      (action === 'REQUEST_CORRECTION' || action === 'MARK_MISMATCH') &&
      !remarks.trim()
    ) {
      addToast({
        type: 'warning',
        title: 'Remarks Required',
        message: 'Please enter verification remarks before flagging a mismatch or requesting correction.',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const updated = submitHRCrossVerification(
        {
          loanType: target.loanType,
          recordId: target.recordId,
          groupId: target.groupId,
          groupName: target.groupName,
          branchId: target.branchId,
          branchName: target.branchName,
          customerId: target.customerId,
          customerName: target.customerName,
          checklist,
          action,
          remarks,
        },
        user
      );

      addToast({
        type: 'success',
        title: 'Cross-Verification Saved',
        message: `${target.customerName} updated to "${updated.status}". Original loan/customer records unchanged.`,
      });
      onUpdated(updated);
      onClose();
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Verification Update Blocked',
        message: err?.message || 'Unable to save cross-verification record.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return createPortal(
    <AnimatePresence>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Customer Cross-Verification Checklist"
        onClick={onClose}
        className="fixed inset-0 z-[105] flex items-center justify-center p-3 sm:p-4 bg-slate-950/65 backdrop-blur-sm cursor-pointer font-sans"
      >
        <motion.div
          onClick={(e) => e.stopPropagation()}
          initial={{ scale: 0.96, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.96, opacity: 0 }}
          className="bg-white rounded-2xl border border-slate-200 w-[min(96vw,740px)] max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl cursor-default"
        >
          <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] px-5 py-4 border-b-2 border-[#D4AF37]/80 flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#F5D061]">
                HR Cross-Verification Workflow &bull; {target.loanType.replace('_', ' ')}
              </div>
              <h3 className="text-sm sm:text-base font-bold text-white truncate">
                {target.customerName} ({target.recordId})
              </h3>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <VerificationStatusBadge status={livePreviewStatus} />
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                aria-label="Close verification modal"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-4 overflow-y-auto custom-scrollbar text-xs flex-1">
            {/* Customer Summary Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#FAF8F3] border border-[#E6D5A7] rounded-xl p-3.5">
              <div>
                <div className="text-[10px] font-bold uppercase text-[#7A5A0B]">Customer &amp; Phone</div>
                <div className="font-bold text-[#0B1F3A]">{target.customerName}</div>
                <div className="text-slate-600 font-manrope tabular-nums">{target.customerPhone}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-[#7A5A0B]">Nominee &amp; Phone</div>
                <div className="font-bold text-[#0B1F3A]">
                  {target.nomineeName}
                  {target.nomineeRelation ? ` (${target.nomineeRelation})` : ''}
                </div>
                <div className="text-slate-600 font-manrope tabular-nums">{target.nomineePhone}</div>
              </div>
              <div className="sm:col-span-2 pt-1 border-t border-[#E6D5A7]/60">
                <div className="text-[10px] font-bold uppercase text-[#7A5A0B]">Residential Address</div>
                <div className="text-slate-700 font-medium">{target.residentialAddress}</div>
              </div>
            </div>

            {/* Verification Checklist */}
            <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
              <div className="px-4 py-2.5 bg-slate-50 font-bold text-[#0B1F3A] text-[11px] uppercase tracking-wider">
                Customer &amp; Nominee Verification Checklist
              </div>

              {[
                { key: 'customerNameVerified' as const, label: 'Customer Name Verified' },
                { key: 'customerPhoneVerified' as const, label: 'Customer Phone Number Verified' },
                { key: 'nomineeNameVerified' as const, label: 'Nominee Name Verified' },
                { key: 'nomineePhoneVerified' as const, label: 'Nominee Phone Number Verified' },
                { key: 'residentialAddressVerified' as const, label: 'Residential Address Verified' },
              ].map((item) => (
                <div
                  key={item.key}
                  className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-white"
                >
                  <span className="font-semibold text-[#0B1F3A]">{item.label}</span>
                  <DecisionButtonGroup
                    value={checklist[item.key]}
                    onChange={(next) => setChecklist((prev) => ({ ...prev, [item.key]: next }))}
                  />
                </div>
              ))}

              {target.loanType === 'BUSINESS_LOAN' && (
                <>
                  <div className="px-4 py-2.5 bg-[#FAF8F3] font-bold text-[#7A5A0B] text-[11px] uppercase tracking-wider">
                    Business Loan Photo &amp; Document Checklist
                  </div>
                  <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-white">
                    <span className="font-semibold text-[#0B1F3A]">Shop Photo Verified</span>
                    <DecisionButtonGroup
                      value={checklist.shopPhotoVerified || 'PENDING'}
                      onChange={(next) =>
                        setChecklist((prev) => ({ ...prev, shopPhotoVerified: next }))
                      }
                    />
                  </div>
                  <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-white">
                    <span className="font-semibold text-[#0B1F3A]">Home Photo Verified</span>
                    <DecisionButtonGroup
                      value={checklist.homePhotoVerified || 'PENDING'}
                      onChange={(next) =>
                        setChecklist((prev) => ({ ...prev, homePhotoVerified: next }))
                      }
                    />
                  </div>
                  <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-white">
                    <span className="font-semibold text-[#0B1F3A]">Uploaded Documents Verified</span>
                    <DecisionButtonGroup
                      value={checklist.uploadedDocumentsVerified || 'PENDING'}
                      onChange={(next) =>
                        setChecklist((prev) => ({ ...prev, uploadedDocumentsVerified: next }))
                      }
                    />
                  </div>
                </>
              )}
            </div>

            {/* Remarks */}
            <div>
              <label className="block font-bold text-[#0B1F3A] mb-1.5 flex items-center gap-1.5">
                <MessageSquare size={13} className="text-[#D4AF37]" />
                <span>Verification Remarks (Required for Mismatch / Correction Request)</span>
              </label>
              <textarea
                rows={3}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Enter verification notes, phone call confirmation, or mismatch/correction instructions..."
                className="w-full p-3 rounded-xl border border-slate-200 focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/20 outline-none resize-none text-xs text-[#0B1F3A]"
              />
            </div>

            {/* Verification History */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 font-bold text-[#0B1F3A] text-[11px] uppercase tracking-wider flex items-center gap-1.5">
                <History size={13} className="text-[#D4AF37]" />
                <span>Verification History ({target.verificationRecord.history.length})</span>
              </div>
              {target.verificationRecord.history.length === 0 ? (
                <div className="p-4 text-center text-slate-400">
                  No verification actions logged yet for this record.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-48 overflow-y-auto custom-scrollbar">
                  {target.verificationRecord.history.map((h) => (
                    <div key={h.id} className="px-4 py-2.5 space-y-1 bg-white">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-[#0B1F3A]">
                          {h.verifiedBy} ({h.hrEmployeeId})
                        </span>
                        <span className="text-[10.5px] text-slate-500 font-manrope tabular-nums">
                          {h.verificationDate} &bull; {h.verificationTime}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600">
                        <span className="font-semibold">{h.previousStatus}</span> &rarr;{' '}
                        <span className="font-bold text-[#0B1F3A]">{h.currentStatus}</span>
                      </div>
                      {h.remarks && (
                        <div className="text-[11px] text-slate-500 italic">“{h.remarks}”</div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="px-5 py-3.5 bg-[#FAF8F3]/80 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => executeSubmit('MARK_MISMATCH')}
                className="h-9 px-3.5 rounded-xl bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <AlertTriangle size={13} />
                <span>Mark as Mismatch</span>
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => executeSubmit('REQUEST_CORRECTION')}
                className="h-9 px-3.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Clock size={13} />
                <span>Request Correction</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => executeSubmit('SUBMIT_CROSS_VERIFICATION')}
                className="h-9 px-4 rounded-xl bg-white hover:bg-slate-100 text-[#0B1F3A] border border-slate-300 font-bold text-xs cursor-pointer disabled:opacity-50"
              >
                Submit Cross-Verification
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => executeSubmit('MARK_VERIFIED')}
                className="h-9 px-4 rounded-xl bg-[#0B1F3A] hover:bg-[#163864] text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 size={14} className="text-[#D4AF37]" />
                <span>Mark as Verified</span>
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>,
    document.body
  );
};

/**
 * Modal 3: Business Loan Photo & Document Viewer (Zoom, Full-Screen, PDF & Image Preview, Individual Verification)
 */
export const HRBusinessPhotoAndDocumentModal: React.FC<{
  target: HRCustomerTarget | null;
  initialFocus?: 'photos' | 'documents';
  onClose: () => void;
  onUpdated: (record: HRCrossVerificationRecord) => void;
}> = ({ target, initialFocus = 'photos', onClose, onUpdated }) => {
  const user = useAuthStore((s) => s.user);
  const { addToast } = useUIStore();
  const [activeSection, setActiveSection] = useState<'photos' | 'documents'>(initialFocus);
  const [fullscreenMedia, setFullscreenMedia] = useState<{
    title: string;
    url: string;
    type: 'IMAGE' | 'PDF';
  } | null>(null);
  const [zoomScale, setZoomScale] = useState<number>(1);
  const [previewDoc, setPreviewDoc] = useState<HRUploadedDocumentItem | null>(null);

  useEffect(() => {
    if (!target) return;
    setActiveSection(initialFocus);
    setZoomScale(1);
    setFullscreenMedia(null);
    const firstWithFile = target.documents?.find((d) => d.fileUrl) || target.documents?.[0] || null;
    setPreviewDoc(firstWithFile);
  }, [target, initialFocus]);

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (fullscreenMedia) setFullscreenMedia(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [target, fullscreenMedia, onClose]);

  if (!target || typeof document === 'undefined') return null;

  const docs = target.documents || [];
  const currentChecklist =
    target.verificationRecord?.checklist || createDefaultChecklist('BUSINESS_LOAN');

  const handlePhotoDecision = (kind: 'SHOP' | 'HOME', decision: ChecklistItemDecision) => {
    if (!user) return;
    try {
      const nextChecklist: CrossVerificationChecklist = {
        ...currentChecklist,
        ...(kind === 'SHOP' ? { shopPhotoVerified: decision } : { homePhotoVerified: decision }),
      };
      const updated = submitHRCrossVerification(
        {
          loanType: 'BUSINESS_LOAN',
          recordId: target.recordId,
          branchId: target.branchId,
          branchName: target.branchName,
          customerId: target.customerId,
          customerName: target.customerName,
          checklist: nextChecklist,
          action: 'PHOTO_VERIFIED',
          remarks:
            decision === 'MISMATCH'
              ? `${kind === 'SHOP' ? 'Shop Photo' : 'Home Photo'} flagged as mismatch by HR`
              : `${kind === 'SHOP' ? 'Shop Photo' : 'Home Photo'} marked ${decision}`,
        },
        user
      );
      addToast({
        type: 'success',
        title: `${kind === 'SHOP' ? 'Shop' : 'Home'} Photo Updated`,
        message: `Individual photo verification saved as ${decision}.`,
      });
      onUpdated(updated);
    } catch (err: any) {
      addToast({ type: 'error', title: 'Error', message: err?.message });
    }
  };

  const handleDocumentDecision = (doc: HRUploadedDocumentItem, decision: ChecklistItemDecision) => {
    if (!user) return;
    try {
      const nextDocMap = {
        ...(currentChecklist.individualDocumentStatuses || {}),
        [doc.id]: decision,
      };
      const allNonMissing = docs.filter((d) => d.category === 'DOCUMENT' && d.fileUrl);
      const allVerified =
        allNonMissing.length > 0 && allNonMissing.every((d) => nextDocMap[d.id] === 'VERIFIED');
      const anyMismatch = Object.values(nextDocMap).some(
        (v) => v === 'MISMATCH' || v === 'CORRECTION_REQUIRED'
      );

      const nextChecklist: CrossVerificationChecklist = {
        ...currentChecklist,
        individualDocumentStatuses: nextDocMap,
        uploadedDocumentsVerified: anyMismatch
          ? 'MISMATCH'
          : allVerified
          ? 'VERIFIED'
          : 'PENDING',
      };

      const updated = submitHRCrossVerification(
        {
          loanType: 'BUSINESS_LOAN',
          recordId: target.recordId,
          branchId: target.branchId,
          branchName: target.branchName,
          customerId: target.customerId,
          customerName: target.customerName,
          checklist: nextChecklist,
          action: 'DOCUMENT_VERIFIED',
          remarks: `${doc.name} marked ${decision} by HR`,
        },
        user
      );
      addToast({
        type: 'success',
        title: 'Document Verification Saved',
        message: `${doc.name}: ${decision}`,
      });
      onUpdated(updated);
    } catch (err: any) {
      addToast({ type: 'error', title: 'Error', message: err?.message });
    }
  };

  return createPortal(
    <AnimatePresence>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Business Loan Photo and Document Viewer"
        onClick={onClose}
        className="fixed inset-0 z-[105] flex items-center justify-center p-3 sm:p-4 bg-slate-950/65 backdrop-blur-sm cursor-pointer font-sans"
      >
        <motion.div
          onClick={(e) => e.stopPropagation()}
          initial={{ scale: 0.96, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.96, opacity: 0 }}
          className="bg-white rounded-2xl border border-slate-200 w-[min(96vw,960px)] max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl cursor-default"
        >
          <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] px-5 py-4 border-b-2 border-[#D4AF37]/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#F5D061]">
                Business Loan Photo &amp; Document Viewer &bull; {target.recordId}
              </div>
              <h3 className="text-sm sm:text-base font-bold text-white truncate">
                {target.customerName} {target.businessName ? `— ${target.businessName}` : ''}
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-xl bg-white/10 p-1">
                <button
                  type="button"
                  onClick={() => setActiveSection('photos')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    activeSection === 'photos' ? 'bg-[#D4AF37] text-[#0B1F3A]' : 'text-white'
                  }`}
                >
                  Shop &amp; Home Photos
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSection('documents')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    activeSection === 'documents' ? 'bg-[#D4AF37] text-[#0B1F3A]' : 'text-white'
                  }`}
                >
                  Uploaded Documents ({docs.length})
                </button>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                aria-label="Close media viewer"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div className="p-5 sm:p-6 overflow-y-auto custom-scrollbar flex-1 text-xs">
            {activeSection === 'photos' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {[
                  {
                    kind: 'SHOP' as const,
                    title: 'Shop Photo Preview',
                    subtitle: target.shopAddress || 'Business Premises Photo',
                    url: target.shopPhotoUrl,
                    decision: currentChecklist.shopPhotoVerified || 'PENDING',
                  },
                  {
                    kind: 'HOME' as const,
                    title: 'Home Photo Preview',
                    subtitle: target.residentialAddress,
                    url: target.homePhotoUrl,
                    decision: currentChecklist.homePhotoVerified || 'PENDING',
                  },
                ].map((photo) => (
                  <div
                    key={photo.kind}
                    className="rounded-2xl border border-slate-200 overflow-hidden bg-white shadow-2xs flex flex-col"
                  >
                    <div className="px-4 py-3 bg-[#FAF8F3] border-b border-[#E6D5A7]/70 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-[#0B1F3A] text-xs">{photo.title}</div>
                        <div className="text-[10.5px] text-slate-500 truncate">{photo.subtitle}</div>
                      </div>
                      {photo.url && (
                        <button
                          type="button"
                          onClick={() => {
                            setZoomScale(1);
                            setFullscreenMedia({
                              title: `${target.customerName} — ${photo.title}`,
                              url: photo.url!,
                              type: 'IMAGE',
                            });
                          }}
                          className="h-7 px-2.5 rounded-lg bg-[#0B1F3A] text-white font-bold text-[10.5px] inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <Maximize2 size={11} />
                          <span>Full Screen</span>
                        </button>
                      )}
                    </div>

                    <div className="h-60 bg-slate-100 flex items-center justify-center relative overflow-hidden">
                      {photo.url ? (
                        <img
                          src={photo.url}
                          alt={photo.title}
                          className="w-full h-full object-contain cursor-zoom-in"
                          onClick={() => {
                            setZoomScale(1);
                            setFullscreenMedia({
                              title: `${target.customerName} — ${photo.title}`,
                              url: photo.url!,
                              type: 'IMAGE',
                            });
                          }}
                        />
                      ) : (
                        <div className="text-center p-6 space-y-1.5">
                          <ImageOff size={28} className="mx-auto text-amber-500" />
                          <div className="font-bold text-amber-800">Missing Photo</div>
                          <p className="text-[11px] text-slate-500">
                            Original {photo.kind === 'SHOP' ? 'shop photo' : 'home photo'} has not been uploaded in storage.
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="px-4 py-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-white">
                      <span className="text-[11px] font-semibold text-slate-600">
                        Individual Photo Verification:
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handlePhotoDecision(photo.kind, 'VERIFIED')}
                          className={`h-7 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer border ${
                            photo.decision === 'VERIFIED'
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50'
                          }`}
                        >
                          <Check size={11} />
                          <span>Verify</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePhotoDecision(photo.kind, 'MISMATCH')}
                          className={`h-7 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer border ${
                            photo.decision === 'MISMATCH'
                              ? 'bg-rose-600 text-white border-rose-600'
                              : 'bg-white text-rose-700 border-rose-200 hover:bg-rose-50'
                          }`}
                        >
                          <AlertTriangle size={11} />
                          <span>Mismatch</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Document List */}
                <div className="lg:col-span-5 space-y-2.5">
                  {docs.map((doc) => {
                    const isSelected = previewDoc?.id === doc.id;
                    const docDecision =
                      currentChecklist.individualDocumentStatuses?.[doc.id] || doc.hrDecision || 'PENDING';
                    return (
                      <div
                        key={doc.id}
                        onClick={() => setPreviewDoc(doc)}
                        className={`p-3.5 rounded-xl border transition-all cursor-pointer space-y-2 ${
                          isSelected
                            ? 'border-[#D4AF37] bg-[#FAF8F3] shadow-xs'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-bold text-[#0B1F3A] truncate">{doc.name}</div>
                            <div className="text-[10.5px] text-slate-500 flex items-center gap-2 mt-0.5">
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 font-semibold text-slate-700">
                                {doc.type}
                              </span>
                              {!doc.fileUrl && (
                                <span className="text-amber-700 font-bold">Missing Document</span>
                              )}
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                              docDecision === 'VERIFIED'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : docDecision === 'MISMATCH'
                                ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                            }`}
                          >
                            {docDecision}
                          </span>
                        </div>
                        <div
                          className="flex items-center justify-end gap-1.5 pt-1 border-t border-slate-100"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => handleDocumentDecision(doc, 'VERIFIED')}
                            className="h-7 px-2.5 rounded-lg bg-emerald-50 hover:bg-emerald-600 text-emerald-800 hover:text-white border border-emerald-200 text-[10.5px] font-bold cursor-pointer transition-colors"
                          >
                            Verify Doc
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDocumentDecision(doc, 'MISMATCH')}
                            className="h-7 px-2.5 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-800 hover:text-white border border-rose-200 text-[10.5px] font-bold cursor-pointer transition-colors"
                          >
                            Mismatch
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Inline Image / PDF Viewer */}
                <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-slate-50 overflow-hidden flex flex-col min-h-[360px]">
                  <div className="px-4 py-3 bg-white border-b border-slate-200 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-[#0B1F3A] truncate">
                        {previewDoc ? previewDoc.name : 'Select a Document'}
                      </div>
                      <div className="text-[10.5px] text-slate-500">
                        {previewDoc?.description || 'Original Uploaded Storage Preview'}
                      </div>
                    </div>
                    {previewDoc?.fileUrl && previewDoc.type === 'IMAGE' && (
                      <button
                        type="button"
                        onClick={() => {
                          setZoomScale(1);
                          setFullscreenMedia({
                            title: previewDoc.name,
                            url: previewDoc.fileUrl!,
                            type: 'IMAGE',
                          });
                        }}
                        className="h-8 px-3 rounded-lg bg-[#0B1F3A] text-white font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <Maximize2 size={12} />
                        <span>Full Screen</span>
                      </button>
                    )}
                  </div>

                  <div className="flex-1 flex items-center justify-center p-4 bg-slate-100">
                    {!previewDoc || !previewDoc.fileUrl ? (
                      <div className="text-center space-y-2 p-6">
                        <FileWarning size={32} className="mx-auto text-amber-500" />
                        <div className="font-bold text-amber-800">Missing Document</div>
                        <p className="text-[11px] text-slate-500 max-w-xs">
                          No file has been uploaded for {previewDoc?.name || 'this entry'} in storage.
                        </p>
                      </div>
                    ) : previewDoc.type === 'PDF' ? (
                      <iframe
                        src={previewDoc.fileUrl}
                        title={previewDoc.name}
                        className="w-full h-[360px] rounded-lg border border-slate-200 bg-white"
                      />
                    ) : (
                      <img
                        src={previewDoc.fileUrl}
                        alt={previewDoc.name}
                        className="max-h-[360px] w-auto object-contain rounded-lg shadow-xs cursor-zoom-in"
                        onClick={() => {
                          setZoomScale(1);
                          setFullscreenMedia({
                            title: previewDoc.name,
                            url: previewDoc.fileUrl!,
                            type: 'IMAGE',
                          });
                        }}
                      />
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </motion.div>

        {/* Full-Screen Zoomable Image Lightbox */}
        {fullscreenMedia && (
          <div
            onClick={(e) => {
              e.stopPropagation();
              setFullscreenMedia(null);
            }}
            className="fixed inset-0 z-[120] bg-slate-950/90 flex flex-col cursor-default"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="px-4 sm:px-6 py-3 bg-[#0B1F3A] border-b border-[#D4AF37]/50 flex flex-wrap items-center justify-between gap-2 text-white"
            >
              <span className="font-bold text-xs sm:text-sm truncate">{fullscreenMedia.title}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setZoomScale((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                  className="h-8 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 inline-flex items-center gap-1 text-xs font-bold cursor-pointer"
                >
                  <ZoomOut size={14} />
                  <span>Zoom Out</span>
                </button>
                <span className="font-manrope tabular-nums text-xs px-2">
                  {Math.round(zoomScale * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoomScale((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                  className="h-8 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 inline-flex items-center gap-1 text-xs font-bold cursor-pointer"
                >
                  <ZoomIn size={14} />
                  <span>Zoom In</span>
                </button>
                <button
                  type="button"
                  onClick={() => setZoomScale(1)}
                  className="h-8 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 inline-flex items-center gap-1 text-xs font-semibold cursor-pointer"
                >
                  <RotateCcw size={13} />
                  <span>Reset</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFullscreenMedia(null)}
                  className="h-8 px-3 rounded-lg bg-[#D4AF37] text-[#0B1F3A] font-bold text-xs cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>

            <div
              onClick={(e) => e.stopPropagation()}
              className="flex-1 overflow-auto flex items-center justify-center p-6"
            >
              <img
                src={fullscreenMedia.url}
                alt={fullscreenMedia.title}
                style={{ transform: `scale(${zoomScale})`, transformOrigin: 'center center' }}
                className="max-w-full max-h-full object-contain transition-transform duration-150"
              />
            </div>
          </div>
        )}
      </div>
    </AnimatePresence>,
    document.body
  );
};
