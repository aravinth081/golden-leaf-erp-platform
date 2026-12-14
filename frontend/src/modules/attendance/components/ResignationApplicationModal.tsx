// ──────────────────────────────────────────────────
// Golden Leaf Finance — Employee Resignation Self-Service Application Modal
// Role-Aware Approval Route • Notice Calculation • Handover Declaration
// ──────────────────────────────────────────────────

import React, { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X, Clock, Send, FileText, ShieldCheck, ArrowRight, CheckCircle2,
} from 'lucide-react';
import {
  resignationService,
  resolveWorkflowType,
  isHRRole,
} from '../../../services/resignationService';
import { type ResignationCategory } from '../../../types/resignation.types';
import { useAuthStore, useUIStore } from '../../../store';
import { type UserRole } from '../../../types';

interface ResignationApplicationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const ResignationApplicationModal: React.FC<ResignationApplicationModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const currentUser = useAuthStore((s) => s.user);
  const userRole = ((currentUser?.customClaims?.role || (currentUser as any)?.role || 'collection_agent') as string).toLowerCase() as UserRole;
  const { addToast } = useUIStore();

  // Employee Profile Identity
  const employeeId =
    currentUser?.employeeId ||
    currentUser?.uid ||
    (userRole === 'collection_agent'
      ? 'GLF-EMP-004'
      : userRole === 'branch_manager'
      ? 'GLF-EMP-002'
      : isHRRole(userRole)
      ? 'GLF-EMP-003'
      : 'GLF-EMP-010');

  const employeeName =
    currentUser?.displayName ||
    currentUser?.email?.split('@')[0] ||
    'Authorized Employee';

  const branchId = currentUser?.customClaims?.branchId || currentUser?.customClaims?.homeBranchId || (isHRRole(userRole) ? 'HO-01' : 'BR-01');
  const branchName =
    currentUser?.customClaims?.branchName ||
    currentUser?.customClaims?.homeBranchName ||
    (isHRRole(userRole) ? 'Corporate Head Office' : branchId);
  const dateOfJoining = '2024-06-15';

  const designationMap: Record<string, 'Customer Relationship Officer (CRO)' | 'Credit Manager' | 'HR Official' | 'Branch Manager'> = {
    collection_agent: 'Customer Relationship Officer (CRO)',
    credit_manager: 'Credit Manager',
    branch_manager: 'Branch Manager',
    hr_payroll_manager: 'HR Official',
    hr: 'HR Official',
  };
  const designation = designationMap[userRole] || 'Customer Relationship Officer (CRO)';
  const workflowType = resolveWorkflowType(userRole);

  // Role Notice Requirement
  const noticeDaysRequired = resignationService.getNoticeDaysForRole(userRole);
  const todayStr = new Date().toISOString().slice(0, 10);
  const calculatedLWD = useMemo(() => {
    return resignationService.calculateEstimatedLastWorkingDay(todayStr, noticeDaysRequired);
  }, [todayStr, noticeDaysRequired]);

  // Form State
  const [category, setCategory] = useState<ResignationCategory>('STANDARD_NOTICE');
  const [proposedLWD, setProposedLWD] = useState(calculatedLWD);
  const [handoverNotes, setHandoverNotes] = useState('');
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setCategory('STANDARD_NOTICE');
      setProposedLWD(calculatedLWD);
      setHandoverNotes('');
      setReason('');
    }
  }, [isOpen, calculatedLWD]);

  useEffect(() => {
    setProposedLWD(category === 'IMMEDIATE_EMERGENCY' ? todayStr : calculatedLWD);
  }, [category, todayStr, calculatedLWD]);

  if (!isOpen) return null;

  const pipelineSteps =
    workflowType === 'HR_ONE_STEP'
      ? ['HR Application (Submit)', 'Admin Final Approval (1-Step)']
      : workflowType === 'BM_FOUR_STAGE'
      ? ['Stage 1: BM Role (This Submission)', 'Stage 2: HR Accept', 'Stage 3: Admin Accept', 'Stage 4: HR Final']
      : workflowType === 'CM_FOUR_STAGE'
      ? ['Stage 1: CM Role (This Submission)', 'Stage 2: HR Accept', 'Stage 3: Admin Accept', 'Stage 4: HR Final']
      : ['Stage 1: BM Role Accept', 'Stage 2: HR Accept', 'Stage 3: Admin Accept', 'Stage 4: HR Final'];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!reason.trim()) {
      addToast({
        type: 'warning',
        title: 'Reason Required',
        message: 'Please provide an explanation for your resignation.',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      resignationService.submitResignation({
        employeeId,
        userUid: currentUser?.uid,
        employeeName,
        designation,
        role: userRole,
        branchId,
        branchName,
        dateOfJoining,
        category,
        reason: reason.trim(),
        handoverNotes: handoverNotes.trim() || undefined,
        proposedLastWorkingDay: proposedLWD || calculatedLWD,
      });

      const nextStageToast =
        workflowType === 'HR_ONE_STEP'
          ? 'HR Resignation submitted directly to Admin (1-Step Approval).'
          : workflowType === 'BM_FOUR_STAGE' || workflowType === 'CM_FOUR_STAGE'
          ? `Stage 1 (${workflowType === 'BM_FOUR_STAGE' ? 'BM' : 'CM'} Role) completed. Forwarded to HR for Stage 2 Acceptance.`
          : 'Resignation submitted. Forwarded to Branch Manager for Stage 1 Approval & Handover.';

      addToast({
        type: 'success',
        title: 'Resignation Submitted',
        message: nextStageToast,
      });

      onSuccess();
      onClose();
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Submission Failed',
        message: err.message || 'Could not submit resignation application.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          className="relative bg-white rounded-3xl w-full max-w-xl shadow-2xl overflow-hidden font-sans text-xs border border-slate-200 max-h-[92dvh] flex flex-col"
        >
          {/* Header */}
          <div className="bg-[#0B1F3A] px-4 sm:px-6 py-4 text-white flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5">
              <span className="p-2 rounded-xl bg-white/10 text-[#D4AF37]">
                <FileText size={18} />
              </span>
              <div>
                <h3 className="text-sm font-extrabold text-white">
                  Employee Resignation &amp; Handover Initiation
                </h3>
                <p className="text-[11px] text-slate-300">
                  Goldenleaf Finance Limited • Official Exit Self-Service Portal
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer min-h-[36px] min-w-[36px] flex items-center justify-center"
            >
              <X size={18} />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4 overflow-y-auto custom-scrollbar flex-1">
            {/* Auto-Fetched Profile Summary */}
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 grid grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-[10px] text-slate-400 font-bold uppercase block">Employee Name &amp; ID</span>
                <span className="font-extrabold text-[#0B1F3A]">{employeeName}</span>
                <span className="text-slate-500 font-mono text-[11px] block">{employeeId}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 font-bold uppercase block">Designation &amp; Branch</span>
                <span className="font-bold text-slate-800">{designation}</span>
                <span className="text-slate-500 text-[11px] block">{branchName}</span>
              </div>
            </div>

            {/* Approval Route Preview */}
            <div className="p-3.5 rounded-2xl bg-blue-50/60 border border-blue-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#0B1F3A] flex items-center gap-1.5">
                  <ShieldCheck size={14} className="text-blue-700" />
                  <span>Approval Flow ({workflowType === 'HR_ONE_STEP' ? '1-Step HR Flow' : '4-Stage Sequential Clearance'})</span>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {pipelineSteps.map((step, idx) => (
                  <React.Fragment key={step}>
                    <span className="px-2.5 py-1 rounded-lg bg-white border border-blue-200 text-[10.5px] font-bold text-[#0B1F3A] inline-flex items-center gap-1">
                      <CheckCircle2 size={11} className="text-blue-600 shrink-0" />
                      <span>{step}</span>
                    </span>
                    {idx < pipelineSteps.length - 1 && <ArrowRight size={12} className="text-blue-500 shrink-0" />}
                  </React.Fragment>
                ))}
              </div>
            </div>

            {/* Relieving Category */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setCategory('STANDARD_NOTICE')}
                className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                  category === 'STANDARD_NOTICE'
                    ? 'border-[#0B1F3A] bg-blue-50/50 shadow-2xs'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="font-bold text-[#0B1F3A] text-xs flex items-center justify-between">
                  <span>Standard Notice</span>
                  <Clock size={14} className="text-blue-600" />
                </div>
                <div className="text-[10.5px] text-slate-600 mt-0.5">
                  {noticeDaysRequired} Working Days Notice Norm
                </div>
              </button>

              <button
                type="button"
                onClick={() => setCategory('IMMEDIATE_EMERGENCY')}
                className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                  category === 'IMMEDIATE_EMERGENCY'
                    ? 'border-rose-500 bg-rose-50/50 shadow-2xs'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="font-bold text-[#0B1F3A] text-xs flex items-center justify-between">
                  <span>Urgent / Early Relief</span>
                  <Clock size={14} className="text-rose-600" />
                </div>
                <div className="text-[10.5px] text-slate-600 mt-0.5">
                  Immediate or shortened notice
                </div>
              </button>
            </div>

            {/* Notice Period & Requested Last Working Day */}
            <div className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div>
                <div className="text-[10px] font-bold uppercase text-amber-900">Notice Period Standard</div>
                <div className="font-extrabold text-[#0B1F3A]">
                  {noticeDaysRequired} Working Days (
                  {userRole === 'branch_manager'
                    ? 'BM 90 Days'
                    : userRole === 'credit_manager'
                    ? 'CM 60 Days'
                    : isHRRole(userRole)
                    ? 'HR 60 Days'
                    : 'CRO 30 Days'}
                  )
                </div>
              </div>
              <div className="sm:text-right">
                <label className="text-[10px] font-bold uppercase text-amber-900 block mb-1">
                  Proposed Last Working Day
                </label>
                <input
                  type="date"
                  value={proposedLWD}
                  min={todayStr}
                  onChange={(e) => setProposedLWD(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white font-mono text-xs font-bold text-[#0B1F3A] focus:outline-none focus:border-[#0B1F3A]"
                />
              </div>
            </div>

            {/* Handover Declaration & Assets */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Handover Scope &amp; Pending Responsibilities
              </label>
              <input
                type="text"
                value={handoverNotes}
                onChange={(e) => setHandoverNotes(e.target.value)}
                placeholder="e.g. Pending collection sheets, borrower files, receipt books, vault keys, or HR records to hand over..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-[#0B1F3A] focus:outline-none focus:border-[#0B1F3A]"
              />
            </div>

            {/* Reason for Resignation */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Reason for Resignation <span className="text-red-500">*</span>
              </label>
              <textarea
                required
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Explain your reason for resignation and confirm commitment to complete handover clearance..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-[#0B1F3A] focus:outline-none focus:border-[#0B1F3A]"
              />
            </div>

            {/* Modal Actions */}
            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={onClose}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors text-center"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#163359] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors shadow-xs disabled:opacity-50 min-h-[44px]"
              >
                <Send size={13} className="text-[#D4AF37]" />
                <span>Submit Resignation</span>
              </button>
            </div>
          </form>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

export default ResignationApplicationModal;
