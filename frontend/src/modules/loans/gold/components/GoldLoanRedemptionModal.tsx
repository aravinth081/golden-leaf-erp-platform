// ──────────────────────────────────────────────────
// Golden Leaf Finance — Gold Loan Redemption & Vault Release Modal
// Sample 12 Part B Compliant • Principal + Exact-Day Interest • Pawn Ticket Surrender
// ──────────────────────────────────────────────────

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Printer, Download, Loader2, CheckCircle2, ShieldCheck, Lock, Clock, RotateCcw } from 'lucide-react';
import { type GoldLoanRecord } from '../../../../types/goldLoan.types';
import type { AppDocLanguage } from '../../../../utils/documentLanguage';
import { DocumentLanguageToggle } from '../../../../components/common/DocumentLanguageToggle';
import { downloadHtmlStringAsA4Pdf, openHtmlPrintWindow } from '../../../../utils/documentHtmlPdf';
import { goldLoanService } from '../../../../services/goldLoanService';
import {
  isAuthorizedRateAdminRole,
  LOAN_RATE_CONFIG_UPDATED_EVENT,
  resolveGoldLoanPrecloseCharge,
} from '../../../../services/loanRateConfigService';
import { useAuthStore, useUIStore } from '../../../../store';
import {
  computeDefaultAccruedInterest,
  computeGoldLoanTotals,
  resolveGoldRedemptionReleaserLabel,
} from '../../../../utils/goldLoanCalculations';
import { OFFICIAL_SEAL_URL, OFFICIAL_SEAL_DATA_URL } from '../../../../utils/officialSealDataUrl';

interface GoldLoanRedemptionModalProps {
  isOpen: boolean;
  onClose: () => void;
  loan: GoldLoanRecord | null;
  onRedemptionSuccess: (updated: GoldLoanRecord) => void;
}

type AdminPrecloseAction = 'POLICY' | 'REDUCE_FLAT' | 'REDUCE_PERCENT' | 'WAIVE';

/**
 * Computes effective pre-closure charges after applying Admin-only inbuilt
 * reduction ("Less") or full waiver adjustments. Non-admin actors always get
 * the unedited base policy values.
 */
const computeAdminAdjustedPreclose = (params: {
  baseMode: 'PERCENTAGE' | 'FLAT' | 'WAIVED';
  basePercent: number;
  baseAmount: number;
  baseWaiverReason?: string;
  principal: number;
  isCurrentActorAdmin: boolean;
  action: AdminPrecloseAction;
  customValue: string;
  waiverReason: string;
}) => {
  const {
    baseMode,
    basePercent,
    baseAmount,
    baseWaiverReason,
    principal,
    isCurrentActorAdmin,
    action,
    customValue,
    waiverReason,
  } = params;

  if (!isCurrentActorAdmin || action === 'POLICY') {
    return {
      mode: baseMode,
      chargePercent: basePercent,
      chargeAmount: baseAmount,
      waiverReason: baseWaiverReason,
      isWaived: baseMode === 'WAIVED' || baseAmount === 0,
    };
  }

  const trimmedReason = waiverReason.trim();
  if (action === 'WAIVE') {
    return {
      mode: 'WAIVED' as const,
      chargePercent: 0,
      chargeAmount: 0,
      waiverReason: trimmedReason || 'Waived by Admin',
      isWaived: true,
    };
  }

  if (action === 'REDUCE_FLAT') {
    const parsed = customValue.trim() === '' ? baseAmount : Number(customValue);
    const amount = Number.isFinite(parsed) ? Math.max(0, Math.round(parsed)) : baseAmount;
    return {
      mode: amount === 0 ? ('WAIVED' as const) : ('FLAT' as const),
      chargePercent: 0,
      chargeAmount: amount,
      waiverReason:
        trimmedReason ||
        (amount === 0
          ? 'Waived by Admin'
          : `Admin Less Pre-Close Charge: ₹${amount.toLocaleString('en-IN')}`),
      isWaived: amount === 0,
    };
  }

  const parsedPct = customValue.trim() === '' ? basePercent : Number(customValue);
  const pct = Number.isFinite(parsedPct) ? Math.max(0, Math.min(100, parsedPct)) : basePercent;
  const amount = Math.round((principal * pct) / 100);
  return {
    mode: amount === 0 || pct === 0 ? ('WAIVED' as const) : ('PERCENTAGE' as const),
    chargePercent: pct,
    chargeAmount: amount,
    waiverReason:
      trimmedReason ||
      (amount === 0 ? 'Waived by Admin' : `Admin Less Pre-Close Rate: ${pct}%`),
    isWaived: amount === 0 || pct === 0,
  };
};

interface AdminPrecloseAdjustmentControlsProps {
  baseAmount: number;
  basePercent: number;
  effectiveAmount: number;
  isWaived: boolean;
  action: AdminPrecloseAction;
  customValue: string;
  waiverReason: string;
  onSelectAction: (next: AdminPrecloseAction) => void;
  onCustomValueChange: (val: string) => void;
  onWaiverReasonChange: (val: string) => void;
}

/**
 * Inbuilt Admin-only controls to reduce ("Less") or waive pre-close charges
 * directly during release approval or vault packet closure.
 */
const AdminPrecloseAdjustmentControls: React.FC<AdminPrecloseAdjustmentControlsProps> = ({
  baseAmount,
  basePercent,
  effectiveAmount,
  isWaived,
  action,
  customValue,
  waiverReason,
  onSelectAction,
  onCustomValueChange,
  onWaiverReasonChange,
}) => {
  const savedAmount = Math.max(0, baseAmount - effectiveAmount);
  const buttons: { id: AdminPrecloseAction; label: string }[] = [
    { id: 'POLICY', label: 'Standard Policy' },
    { id: 'REDUCE_FLAT', label: 'Less Amount (₹)' },
    { id: 'REDUCE_PERCENT', label: 'Less Rate (%)' },
    { id: 'WAIVE', label: 'Waive Off (₹0)' },
  ];

  return (
    <div className="p-3.5 rounded-xl bg-white border border-amber-300/90 shadow-2xs space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 rounded-full bg-[#0B1F3A] text-[#F5D061] text-[9.5px] font-black uppercase tracking-wider">
            Admin Inbuilt Control
          </span>
          <span className="text-[11px] font-extrabold text-[#0B1F3A] uppercase tracking-wider">
            Pre-Close Less Charges / Waiver
          </span>
        </div>
        <span className="text-[11px] font-mono font-bold text-slate-600">
          Policy: ₹{baseAmount.toLocaleString('en-IN')} ({basePercent}%) →{' '}
          <strong className={isWaived ? 'text-emerald-700' : 'text-amber-900'}>
            {isWaived ? '₹0 (Waived)' : `₹${effectiveAmount.toLocaleString('en-IN')}`}
          </strong>
          {savedAmount > 0 && (
            <span className="ml-1.5 text-emerald-700 font-sans font-bold">
              (Saved ₹{savedAmount.toLocaleString('en-IN')})
            </span>
          )}
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {buttons.map((btn) => {
          const active = action === btn.id;
          return (
            <button
              key={btn.id}
              type="button"
              onClick={() => onSelectAction(btn.id)}
              className={`px-2.5 py-2 rounded-lg border text-[11px] font-bold transition-all cursor-pointer ${
                active
                  ? btn.id === 'WAIVE'
                    ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                    : 'bg-[#0B1F3A] text-[#F5D061] border-[#0B1F3A] shadow-xs'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {btn.label}
            </button>
          );
        })}
      </div>

      {action !== 'POLICY' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          {(action === 'REDUCE_FLAT' || action === 'REDUCE_PERCENT') && (
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                {action === 'REDUCE_FLAT'
                  ? 'Adjusted Pre-Close Amount (₹)'
                  : 'Adjusted Pre-Close Rate (%)'}
              </label>
              <input
                type="number"
                min={0}
                max={action === 'REDUCE_PERCENT' ? 100 : undefined}
                step={action === 'REDUCE_PERCENT' ? '0.05' : '1'}
                value={customValue}
                onChange={(e) => onCustomValueChange(e.target.value)}
                placeholder={
                  action === 'REDUCE_FLAT' ? String(baseAmount) : String(basePercent)
                }
                className="w-full px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50/40 font-mono font-bold text-xs text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>
          )}
          <div className={action === 'WAIVE' ? 'sm:col-span-2' : ''}>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
              {action === 'WAIVE' ? 'Waiver Reason (Optional)' : 'Less / Adjustment Remarks (Optional)'}
            </label>
            <input
              type="text"
              value={waiverReason}
              onChange={(e) => onWaiverReasonChange(e.target.value)}
              placeholder={
                action === 'WAIVE'
                  ? 'e.g. Waived by Admin — loyal customer approval'
                  : 'e.g. Approved reduced pre-close charge'
              }
              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]/20"
            />
          </div>
        </div>
      )}
    </div>
  );
};

export const GoldLoanRedemptionModal: React.FC<GoldLoanRedemptionModalProps> = ({
  isOpen,
  onClose,
  loan,
  onRedemptionSuccess,
}) => {
  const currentUser = useAuthStore((s) => s.user);
  const { addToast } = useUIStore();

  const [principalAmount, setPrincipalAmount] = useState<number>(0);
  const [accruedInterestInput, setAccruedInterestInput] = useState<string>('');
  const [closureType, setClosureType] = useState<'MATURITY_CLOSE' | 'PRECLOSE'>('MATURITY_CLOSE');
  const [isPawnTicketSurrendered, setIsPawnTicketSurrendered] = useState(true);
  const [isTrayPhotoMatched, setIsTrayPhotoMatched] = useState(true);
  const [borrowerAcknowledgedName, setBorrowerAcknowledgedName] = useState('');
  const [rateConfigVersion, setRateConfigVersion] = useState(0);
  const [adminPrecloseAction, setAdminPrecloseAction] = useState<AdminPrecloseAction>('POLICY');
  const [adminPrecloseCustomValue, setAdminPrecloseCustomValue] = useState<string>('');
  const [adminWaiverReason, setAdminWaiverReason] = useState<string>('');
  const [language, setLanguage] = useState<AppDocLanguage>('en');
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const isTa = language === 'ta';

  useEffect(() => {
    const handleRateUpdate = () => setRateConfigVersion((v) => v + 1);
    window.addEventListener(LOAN_RATE_CONFIG_UPDATED_EVENT, handleRateUpdate);
    return () => window.removeEventListener(LOAN_RATE_CONFIG_UPDATED_EVENT, handleRateUpdate);
  }, []);

  // Reset settlement figures whenever the modal opens or target loan changes
  useEffect(() => {
    if (!isOpen || !loan) return;
    setPrincipalAmount(Math.round(Number(loan.sanctionedLoanAmount) || 0));
    setAccruedInterestInput(String(computeDefaultAccruedInterest(loan)));
    setClosureType('MATURITY_CLOSE');
    setBorrowerAcknowledgedName(loan.customerName || '');
    setIsPawnTicketSurrendered(true);
    setIsTrayPhotoMatched(true);
    setAdminPrecloseAction('POLICY');
    setAdminPrecloseCustomValue('');
    setAdminWaiverReason('');
  }, [
    isOpen,
    loan?.id,
    loan?.sanctionedLoanAmount,
    loan?.monthlyInterestAmount,
    loan?.interestRateAnnual,
    loan?.customerName,
  ]);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Body scroll lock + Escape key dismissal while modal is open
  useEffect(() => {
    if (!isOpen || !loan) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, loan]);

  if (!isOpen || !loan) return null;

  const totals = computeGoldLoanTotals(loan);
  const safeLocation = loan.safeVaultLocation || {
    safeNumber: 'SAFE-01',
    rackCabinet: 'RACK-A',
    traySlot: 'TRAY-01',
  };
  const defaultMonthlyInterest = computeDefaultAccruedInterest(loan);
  const parsedInterest = parseFloat(accruedInterestInput);
  const accruedInterestAmount =
    Number.isFinite(parsedInterest) && parsedInterest > 0 ? Math.round(parsedInterest) : 0;
  void rateConfigVersion;
  const actorRoleRaw = String(currentUser?.customClaims?.role || (currentUser as any)?.role || '');
  const isCurrentActorAdmin = isAuthorizedRateAdminRole(actorRoleRaw);
  const resolvedPreclose = resolveGoldLoanPrecloseCharge({
    loan,
    principal: principalAmount,
  });
  const effectivePreclose = computeAdminAdjustedPreclose({
    baseMode: resolvedPreclose.mode,
    basePercent: resolvedPreclose.chargePercent,
    baseAmount: resolvedPreclose.chargeAmount,
    baseWaiverReason: resolvedPreclose.waiverReason,
    principal: principalAmount,
    isCurrentActorAdmin,
    action: adminPrecloseAction,
    customValue: adminPrecloseCustomValue,
    waiverReason: adminWaiverReason,
  });
  const isPrecloseWaived = effectivePreclose.isWaived;
  const preclosureChargePercent = closureType === 'PRECLOSE' ? effectivePreclose.chargePercent : 0;
  const preclosureChargeAmount = closureType === 'PRECLOSE' ? effectivePreclose.chargeAmount : 0;
  const totalSettlement = principalAmount + accruedInterestAmount + preclosureChargeAmount;
  const isAlreadyRedeemed = loan.status === 'REDEEMED_PACKET_RELEASED';
  const isPendingAdminApproval = loan.status === 'REDEMPTION_PENDING_ADMIN';
  const pendingReq = loan.pendingRedemption;
  const pendingBasePreclose = pendingReq
    ? {
        mode: pendingReq.preclosureChargeMode || resolvedPreclose.mode,
        chargePercent: pendingReq.preclosureChargePercent ?? resolvedPreclose.chargePercent,
        chargeAmount: pendingReq.preclosureChargeAmount ?? resolvedPreclose.chargeAmount,
        waiverReason: pendingReq.preclosureWaiverReason || resolvedPreclose.waiverReason,
      }
    : null;
  const pendingAdjustedPreclose =
    pendingReq && pendingReq.closureType === 'PRECLOSE' && pendingBasePreclose
      ? computeAdminAdjustedPreclose({
          baseMode: pendingBasePreclose.mode,
          basePercent: pendingBasePreclose.chargePercent,
          baseAmount: pendingBasePreclose.chargeAmount,
          baseWaiverReason: pendingBasePreclose.waiverReason,
          principal: Number(pendingReq.principalPaid || 0),
          isCurrentActorAdmin,
          action: adminPrecloseAction,
          customValue: adminPrecloseCustomValue,
          waiverReason: adminWaiverReason,
        })
      : null;
  const effectivePendingPrecloseAmount =
    pendingReq?.closureType === 'PRECLOSE' && pendingAdjustedPreclose
      ? pendingAdjustedPreclose.chargeAmount
      : Number(pendingReq?.preclosureChargeAmount || 0);
  const effectivePendingTotalSettlement = pendingReq
    ? Number(pendingReq.principalPaid || 0) +
      Number(pendingReq.accruedInterestPaid || 0) +
      effectivePendingPrecloseAmount
    : 0;
  const handleSelectAdminPrecloseAction = (
    next: AdminPrecloseAction,
    baseAmount: number,
    basePercent: number
  ) => {
    setAdminPrecloseAction(next);
    if (next === 'REDUCE_FLAT') {
      setAdminPrecloseCustomValue(String(baseAmount));
    } else if (next === 'REDUCE_PERCENT') {
      setAdminPrecloseCustomValue(String(basePercent));
    } else {
      setAdminPrecloseCustomValue('');
    }
  };
  const releaseAuthorityLabel = resolveGoldRedemptionReleaserLabel(loan.redemption);

  const handleInterestChange = (raw: string) => {
    const cleaned = raw.replace(/[^0-9.]/g, '');
    const firstDot = cleaned.indexOf('.');
    const sanitized =
      firstDot === -1
        ? cleaned
        : cleaned.slice(0, firstDot + 1) + cleaned.slice(firstDot + 1).replace(/\./g, '');
    setAccruedInterestInput(sanitized);
  };

  const handleExecuteRedemption = (e: React.FormEvent) => {
    e.preventDefault();

    if (!isPawnTicketSurrendered) {
      addToast({
        type: 'error',
        title: 'Original Pawn Ticket Required',
        message: 'Borrower must physically surrender original Pawn Ticket before release.',
      });
      return;
    }

    if (!isTrayPhotoMatched) {
      addToast({
        type: 'error',
        title: 'Tray Photo Verification Required',
        message: 'Must verify ornaments in sealed pouch against initial appraisal photo.',
      });
      return;
    }

    if (!borrowerAcknowledgedName.trim()) {
      addToast({
        type: 'error',
        title: 'Recipient Name Required',
        message: 'Enter Borrower Signature / Recipient Full Name before releasing ornaments.',
      });
      return;
    }

    if (!isCurrentActorAdmin) {
      const updated = goldLoanService.requestRedemptionClosureApproval(loan.id, {
        principalPaid: principalAmount,
        accruedInterestPaid: accruedInterestAmount,
        closureType,
        preclosureChargeMode: closureType === 'PRECLOSE' ? resolvedPreclose.mode : undefined,
        preclosureChargePercent,
        preclosureChargeAmount,
        preclosureWaiverReason: closureType === 'PRECLOSE' ? resolvedPreclose.waiverReason : undefined,
        actorRole: actorRoleRaw,
        branchManagerName: currentUser?.displayName || 'Branch Manager',
        borrowerSignatureName: borrowerAcknowledgedName.trim() || loan.customerName,
      });

      addToast({
        type: 'info',
        title: 'Closure Request Sent to Admin',
        message: `Submitted ${loan.id} to Admin for approval. Gold Loan will close only after Admin approves.`,
      });

      onRedemptionSuccess(updated);
      return;
    }

    const updated = goldLoanService.redeemAndReleasePacket(loan.id, {
      principalPaid: principalAmount,
      accruedInterestPaid: accruedInterestAmount,
      closureType,
      preclosureChargeMode: closureType === 'PRECLOSE' ? effectivePreclose.mode : undefined,
      preclosureChargePercent,
      preclosureChargeAmount,
      preclosureWaiverReason: closureType === 'PRECLOSE' ? effectivePreclose.waiverReason : undefined,
      actorRole: actorRoleRaw,
      branchManagerName: currentUser?.displayName || 'Admin',
      borrowerSignatureName: borrowerAcknowledgedName.trim() || loan.customerName,
    });

    addToast({
      type: 'success',
      title: 'Gold Loan Redeemed & Packet Released',
      message: `Sealed pouch ${loan.tamperProofPacketSerialNo} marked RELEASED. NOC Certificate generated.`,
    });

    onRedemptionSuccess(updated);
  };

  const handleApprovePendingClose = () => {
    try {
      const adminOverrides =
        isCurrentActorAdmin &&
        pendingReq?.closureType === 'PRECLOSE' &&
        pendingAdjustedPreclose &&
        adminPrecloseAction !== 'POLICY'
          ? {
              preclosureChargeMode: pendingAdjustedPreclose.mode,
              preclosureChargePercent: pendingAdjustedPreclose.chargePercent,
              preclosureChargeAmount: pendingAdjustedPreclose.chargeAmount,
              preclosureWaiverReason: pendingAdjustedPreclose.waiverReason,
            }
          : undefined;
      const updated = goldLoanService.approveAndCloseRedemption(
        loan.id,
        currentUser?.displayName || 'Admin',
        actorRoleRaw,
        adminOverrides
      );
      addToast({
        type: 'success',
        title: 'Admin Approved & Gold Loan Closed',
        message: `${loan.id} closed cleanly. Official Part B Release Slip generated.`,
      });
      onRedemptionSuccess(updated);
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Approval Failed',
        message: err?.message || 'Unable to approve gold loan closure.',
      });
    }
  };

  const handleRejectPendingClose = () => {
    try {
      const updated = goldLoanService.rejectRedemptionClosureRequest(loan.id, actorRoleRaw);
      addToast({
        type: 'info',
        title: 'Returned to Vault',
        message: `${loan.id} closure request returned to active vault status.`,
      });
      onRedemptionSuccess(updated);
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Action Failed',
        message: err?.message || 'Unable to return closure request.',
      });
    }
  };

  const buildReleaseSlipHtml = (lang: AppDocLanguage = language): string => {
    const ta = lang === 'ta';
    const closureLabel =
      loan.redemption?.closureType === 'PRECLOSE'
        ? Number(loan.redemption?.preclosureChargeAmount ?? preclosureChargeAmount) === 0
          ? ta
            ? 'முன்கூட்டியே முடிப்பு (தள்ளுபடி — ₹0)'
            : 'Preclose (Waived — ₹0)'
          : loan.redemption?.preclosureChargeMode === 'FLAT'
            ? ta
              ? `முன்கூட்டியே முடிப்பு (நிலையான கட்டணம் ₹${Number(loan.redemption?.preclosureChargeAmount || preclosureChargeAmount).toLocaleString('en-IN')})`
              : `Preclose (Flat ₹${Number(loan.redemption?.preclosureChargeAmount || preclosureChargeAmount).toLocaleString('en-IN')})`
            : ta
              ? `முன்கூட்டியே முடிப்பு (${loan.redemption?.preclosureChargePercent ?? preclosureChargePercent}% கட்டணம்)`
              : `Preclose (${loan.redemption?.preclosureChargePercent ?? preclosureChargePercent}% Charge)`
        : ta
          ? 'முதிர்வு முடிப்பு (0% கட்டணம்)'
          : 'Maturity Close (0% Charge)';

    const taAuthorityLabel =
      releaseAuthorityLabel === 'Admin' ? 'நிர்வாகி (Admin)' : 'கிளை மேலாளர் (Branch Manager)';

    return `
      <!DOCTYPE html>
      <html lang="${ta ? 'ta' : 'en'}">
        <head>
          <title>Ornament Release Slip - ${loan.id}</title>
          <style>
            @page { size: A4 portrait; margin: 12mm; }
            * { box-sizing: border-box; margin: 0; padding: 0; }
            body { font-family: ${ta ? "'Noto Sans Tamil', 'Nirmala UI', 'Latha', sans-serif" : "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"}; color: #0B1F3A; background: #fff; padding: 24px; font-size: ${ta ? '10.5px' : '11px'}; line-height: 1.5; }
            .header-bar { border-bottom: 2.5px solid #0B1F3A; padding-bottom: 12px; margin-bottom: 16px; text-align: center; }
            .brand-name { font-size: 18px; font-weight: 900; color: #0B1F3A; letter-spacing: 0.4px; }
            .brand-sub { font-size: 10px; font-weight: 700; color: #9A7209; margin-top: 3px; }
            .badge { display: inline-block; background: #0B1F3A; color: #F5D061; font-size: 8.5px; font-weight: 800; padding: 4px 12px; border-radius: 9999px; text-transform: uppercase; letter-spacing: 0.4px; margin-bottom: 12px; }
            .meta-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; padding: 12px; margin-bottom: 16px; }
            .meta-label { font-size: 8.5px; font-weight: 800; color: #64748B; text-transform: uppercase; margin-bottom: 2px; display: block; }
            .meta-val { font-size: 11px; font-weight: 800; color: #0B1F3A; }
            .statement { padding: 16px; background: #FFFBEB; border: 1.5px solid #D97706; border-radius: 10px; color: #78350F; font-style: italic; margin-bottom: 24px; font-size: 11px; }
            .sig-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; border-top: 2px solid #0B1F3A; padding-top: 16px; text-align: center; }
            .sig-card { border: 1px solid #CBD5E1; border-radius: 8px; padding: 12px; height: 128px; display: flex; flex-direction: column; justify-content: space-between; }
            .footer { margin-top: 24px; text-align: center; font-size: 8.5px; color: #94A3B8; border-top: 1px dashed #CBD5E1; padding-top: 8px; }
          </style>
        </head>
        <body>
          <div class="header-bar">
            <div class="brand-name">${ta ? 'கோல்டன் லீஃப் பைனான்ஸ் லிமிடெட்' : 'GOLDENLEAF FINANCE LIMITED'}</div>
            <div class="brand-sub">${
              ta
                ? `கிளை அலுவலகம்: ${loan.branchName || 'தலைமை கிளை'} | பாதுகாப்புப் பெட்டகப் பதிவேடு`
                : `Branch Office: ${loan.branchName || 'Main Branch'} | Safe Custody Vault Register`
            }</div>
          </div>
          <div style="text-align: center;">
            <span class="badge">${
              ta
                ? 'பகுதி B: தங்க நகை மீட்பு மற்றும் பாதுகாப்புப் பெட்டக விடுவிப்பு ஒப்புதல்'
                : 'PART B: GOLD ORNAMENT REDEMPTION & SAFE VAULT RELEASE ACKNOWLEDGMENT'
            }</span>
          </div>
          <div class="meta-grid">
            <div><span class="meta-label">${ta ? 'மீட்பு தேதி' : 'Redemption Date'}</span><div class="meta-val">${loan.redemption?.redemptionDate || new Date().toLocaleString('en-IN')}</div></div>
            <div><span class="meta-label">${ta ? 'முடிப்பு வகை' : 'Closure Type'}</span><div class="meta-val">${closureLabel}</div></div>
            <div><span class="meta-label">${ta ? 'செலுத்திய மொத்தத் தொகை' : 'Total Amount Paid'}</span><div class="meta-val" style="color: #065F46;">₹${Number(loan.redemption?.totalSettledAmount || totalSettlement).toLocaleString('en-IN')}.00</div></div>
            <div><span class="meta-label">${ta ? 'ரசீது எண்' : 'Receipt Number'}</span><div class="meta-val" style="font-family: monospace;">${loan.redemption?.receiptNo || 'REC-SETTLED'}</div></div>
          </div>
          <div class="statement">
            ${
              ta
                ? `"நான், <strong>${loan.customerName}</strong>, எனது தங்க நகை கடன் கணக்கு எண் <strong>${loan.id}</strong>-க்கான முழுத் தொகையையும் செலுத்தி, அசல் அடமான ரசீதை ஒப்படைத்து, சீல் செய்யப்பட்ட பை எண் <strong>${loan.tamperProofPacketSerialNo}</strong>-ல் இருந்த எனது அடமான நகைகள் அனைத்தையும் (<strong>${totals.totalQuantity} உருப்படிகள்</strong>, மொத்த எடை: <strong>${totals.totalGrossWeightGrams.toFixed(3)}g</strong> / நிகர தங்கம்: <strong>${totals.totalNetWeightGrams.toFixed(3)}g</strong>) நல்ல நிலையில் முழுமையாகப் பெற்றுக்கொண்டேன் என உறுதிப்படுத்துகிறேன்."`
                : `"I, <strong>${loan.customerName}</strong>, confirm that I have repaid my Gold Loan Account No. <strong>${loan.id}</strong> in full, surrendered my original Pawn Ticket, and received back all <strong>${totals.totalQuantity} pieces</strong> of my pledged gold ornaments (Gross Weight: <strong>${totals.totalGrossWeightGrams.toFixed(3)}g</strong> / Net Gold: <strong>${totals.totalNetWeightGrams.toFixed(3)}g</strong>) from Sealed Packet No. <strong>${loan.tamperProofPacketSerialNo}</strong> in good and intact condition."`
            }
          </div>
          <div class="sig-grid">
            <div class="sig-card">
              <div style="margin-top: auto; border-top: 1px solid #475569; padding-top: 6px;">
                <span class="meta-label" style="display: block; color: #0B1F3A;">${ta ? 'வாடிக்கையாளர்' : 'Customer'}</span>
                <strong style="font-size: 10px; color: #64748B; font-weight: 600;">${loan.redemption?.borrowerAcknowledgedSignature || loan.customerName}</strong>
              </div>
            </div>
            <div class="sig-card">
              <div style="margin-top: auto; border-top: 1px solid #475569; padding-top: 6px;">
                <span class="meta-label" style="display: block; color: #0B1F3A;">${ta ? taAuthorityLabel : releaseAuthorityLabel}</span>
                <strong style="font-size: 10px; color: transparent; visibility: hidden;">&nbsp;</strong>
              </div>
            </div>
            <div class="sig-card" style="border: 2px solid #0B1F3A; background: #FFFDF7;">
              <img src="${OFFICIAL_SEAL_DATA_URL}" alt="Golden Leaf Finance Official Seal" style="width: 64px; height: 64px; object-fit: contain; margin: 2px auto; display: block;" />
              <div style="margin-top: auto; border-top: 1px solid #475569; padding-top: 6px;">
                <span class="meta-label" style="display: block; color: #0B1F3A;">${ta ? 'அங்கீகரித்தவர்' : 'Authorised By'}</span>
                <strong style="font-size: 10px; color: #64748B; font-weight: 600;">${ta ? 'கோல்டன் லீஃப் பைனான்ஸ்' : 'Golden Leaf Finance'}</strong>
              </div>
            </div>
          </div>
          <div class="footer">
            ${
              ta
                ? 'கோல்டன் லீஃப் பைனான்ஸ் பிரைவேட் லிமிடெட் • அதிகாரப்பூர்வ நகை மீட்பு & விடுவிப்பு ஆவணம்'
                : 'Golden Leaf Finance Pvt. Ltd. • Official Redemption & Release Record'
            } • ${new Date().toLocaleString('en-IN')}
          </div>
        </body>
      </html>
    `;
  };

  const handlePrint = () => {
    openHtmlPrintWindow(buildReleaseSlipHtml(language));
  };

  const handleDownloadPdf = async () => {
    setIsDownloadingPdf(true);
    try {
      const safeId = (loan.id || 'GOLD').replace(/[^A-Za-z0-9_-]/g, '_');
      await downloadHtmlStringAsA4Pdf(
        buildReleaseSlipHtml(language),
        `Gold_Release_Slip_${safeId}${isTa ? '_TA' : ''}.pdf`,
        { singlePage: true }
      );
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const modalContent = (
    <AnimatePresence>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="redemption-modal-title"
        onClick={onClose}
        className="fixed inset-0 z-[9999] overflow-y-auto bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 print:p-0 print:bg-white print:static print:z-auto font-body text-xs"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.97, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.97, y: 12 }}
          transition={{ duration: 0.18 }}
          onClick={(e) => e.stopPropagation()}
          className="relative bg-white rounded-2xl w-full max-w-3xl shadow-[0_32px_80px_-16px_rgba(11,31,58,0.45),0_0_0_1px_rgba(212,175,55,0.28)] border border-[#D4AF37]/30 overflow-hidden max-h-[92dvh] flex flex-col print:max-h-none print:shadow-none print:rounded-none print:border-0"
        >
          {/* Top Metallic Gold Accent Bar */}
          <div className="print:hidden h-1 w-full bg-gradient-to-r from-[#8C6808] via-[#F5D061] to-[#8C6808] shrink-0" />

          {/* Header */}
          <div className="print:hidden px-5 sm:px-6 py-4 bg-gradient-to-r from-[#0B1F3A] via-[#132C52] to-[#1B3A6B] text-white flex items-center justify-between gap-3 shrink-0 border-b border-white/10">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#F5D061] via-[#D4AF37] to-[#8C6808] p-[1.5px] shrink-0 shadow-xs">
                <div className="w-full h-full rounded-[10px] bg-[#0B1F3A] flex items-center justify-center">
                  <ShieldCheck size={19} className="text-[#F5D061]" />
                </div>
              </div>
              <div className="min-w-0">
                <h3
                  id="redemption-modal-title"
                  className="font-extrabold text-sm sm:text-base text-white tracking-tight truncate"
                >
                  {isAlreadyRedeemed
                    ? 'Gold Ornament Release Slip (Sample 12 Part B)'
                    : 'Redemption & Gold Packet Handover'}
                </h3>
                <p className="text-[11px] text-slate-300 font-mono truncate mt-0.5">
                  Loan A/C: <strong className="text-white">{loan.id}</strong> • Sealed Pouch:{' '}
                  <strong className="text-[#F5D061]">{loan.tamperProofPacketSerialNo}</strong>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {isAlreadyRedeemed && (
                <>
                  <DocumentLanguageToggle language={language} onChange={setLanguage} variant="dark" />
                  <button
                    type="button"
                    disabled={isDownloadingPdf}
                    onClick={handleDownloadPdf}
                    className="px-3 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#E0BC46] text-[#0B1F3A] font-extrabold flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors whitespace-nowrap disabled:opacity-60"
                  >
                    {isDownloadingPdf ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                    <span>{isDownloadingPdf ? (isTa ? 'உருவாகிறது...' : 'Generating...') : isTa ? 'PDF பதிவிறக்கம்' : 'Download PDF'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePrint}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors whitespace-nowrap"
                  >
                    <Printer size={14} />
                    <span>{isTa ? 'ரசீது அச்சிடு' : 'Print Release Slip'}</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close redemption modal"
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 hover:text-white transition-colors cursor-pointer shrink-0 flex items-center justify-center"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="p-5 sm:p-6 overflow-y-auto space-y-5 grow bg-white">
            {/* Top Custody Summary Banner */}
            <div className="border border-slate-200 rounded-2xl p-4 bg-gradient-to-r from-slate-50 to-amber-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500 block">
                  Pledged Custody Ornaments • {loan.customerName}
                </span>
                <div className="text-sm sm:text-base font-extrabold text-[#0B1F3A] tabular-nums">
                  {totals.totalQuantity} Pieces ({totals.totalGrossWeightGrams.toFixed(3)}g Gross /{' '}
                  <span className="text-emerald-800">{totals.totalNetWeightGrams.toFixed(3)}g Net</span>)
                </div>
                <div className="text-[11px] text-slate-600 flex items-center gap-1.5 flex-wrap">
                  <Lock size={12} className="text-[#D4AF37] shrink-0" />
                  <span>
                    Safe Slot: <strong className="text-[#0B1F3A]">{safeLocation.safeNumber}</strong> •{' '}
                    <strong>{safeLocation.rackCabinet}</strong> • Tray:{' '}
                    <strong className="text-[#0B1F3A]">{safeLocation.traySlot}</strong>
                  </span>
                </div>
              </div>

              <div className="sm:text-right shrink-0 flex flex-col sm:items-end gap-1.5">
                <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500">
                  Tamper-Proof Pouch
                </span>
                <span className="font-mono text-xs font-extrabold text-amber-950 bg-amber-100/90 border border-amber-300 px-2.5 py-1 rounded-lg whitespace-nowrap">
                  {loan.tamperProofPacketSerialNo}
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide border whitespace-nowrap ${
                    isAlreadyRedeemed
                      ? 'bg-slate-100 text-slate-700 border-slate-300'
                      : isPendingAdminApproval
                      ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                      : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  }`}
                >
                  {isAlreadyRedeemed
                    ? 'RELEASED & DELIVERED'
                    : isPendingAdminApproval
                    ? 'CLOSURE PENDING ADMIN APPROVAL'
                    : 'IN SAFE VAULT'}
                </span>
              </div>
            </div>

            {isPendingAdminApproval && loan.pendingRedemption ? (
              <div className="border border-indigo-200 rounded-2xl p-5 bg-indigo-50/40 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-200/70 pb-3">
                  <div className="flex items-center gap-2 text-indigo-950 font-extrabold text-xs uppercase tracking-wider">
                    <Clock size={15} className="text-indigo-600" />
                    <span>Gold Loan Closure Request — Awaiting Admin Approval</span>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-white border border-indigo-200 text-[10px] font-bold text-indigo-800">
                    Submitted by {loan.pendingRedemption.requestedByName} ({loan.pendingRedemption.requestedAt})
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="bg-white rounded-xl border border-slate-200 p-3">
                    <span className="block text-[9.5px] font-bold uppercase text-slate-500">Closure Type</span>
                    <strong className="text-[#0B1F3A]">
                      {loan.pendingRedemption.closureType === 'PRECLOSE' ? 'Preclose' : 'Maturity Close'}
                    </strong>
                  </div>
                  <div className="bg-white rounded-xl border border-slate-200 p-3">
                    <span className="block text-[9.5px] font-bold uppercase text-slate-500">Principal Paid</span>
                    <strong className="text-[#0B1F3A] font-mono tabular-nums">
                      ₹{Number(loan.pendingRedemption.principalPaid || 0).toLocaleString('en-IN')}.00
                    </strong>
                  </div>
                  <div className="bg-white rounded-xl border border-slate-200 p-3">
                    <span className="block text-[9.5px] font-bold uppercase text-slate-500">Interest + Preclose</span>
                    <strong className="text-[#0B1F3A] font-mono tabular-nums">
                      ₹{Number((loan.pendingRedemption.accruedInterestPaid || 0) + effectivePendingPrecloseAmount).toLocaleString('en-IN')}.00
                    </strong>
                  </div>
                  <div className="bg-[#0B1F3A] text-white rounded-xl border border-[#D4AF37]/40 p-3">
                    <span className="block text-[9.5px] font-bold uppercase text-[#F5D061]">Total Settlement</span>
                    <strong className="text-white font-mono text-sm tabular-nums">
                      ₹{effectivePendingTotalSettlement.toLocaleString('en-IN')}.00
                    </strong>
                  </div>
                </div>

                {isCurrentActorAdmin &&
                  loan.pendingRedemption.closureType === 'PRECLOSE' &&
                  pendingBasePreclose &&
                  pendingAdjustedPreclose && (
                    <AdminPrecloseAdjustmentControls
                      baseAmount={pendingBasePreclose.chargeAmount}
                      basePercent={pendingBasePreclose.chargePercent}
                      effectiveAmount={pendingAdjustedPreclose.chargeAmount}
                      isWaived={pendingAdjustedPreclose.isWaived}
                      action={adminPrecloseAction}
                      customValue={adminPrecloseCustomValue}
                      waiverReason={adminWaiverReason}
                      onSelectAction={(next) =>
                        handleSelectAdminPrecloseAction(
                          next,
                          pendingBasePreclose.chargeAmount,
                          pendingBasePreclose.chargePercent
                        )
                      }
                      onCustomValueChange={setAdminPrecloseCustomValue}
                      onWaiverReasonChange={setAdminWaiverReason}
                    />
                  )}

                <div className="p-3.5 rounded-xl bg-white border border-indigo-200/80 text-xs text-slate-700">
                  <strong className="text-[#0B1F3A]">Recipient Name:</strong>{' '}
                  {loan.pendingRedemption.borrowerSignatureName || loan.customerName}
                  <p className="text-[11px] text-slate-500 mt-1">
                    {isCurrentActorAdmin
                      ? 'Approve & Close Gold Loan to finalize closure, generate the official Part B Release Slip, and release ornaments.'
                      : 'Branch Manager cannot close Gold Loans directly. This request has been sent to Admin and will close once Admin accepts.'}
                  </p>
                </div>
              </div>
            ) : !isAlreadyRedeemed ? (
              <form id="gold-redemption-form" onSubmit={handleExecuteRedemption} className="space-y-4">
                {!isCurrentActorAdmin && (
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-[11px] font-semibold flex items-start gap-2">
                    <Clock size={15} className="text-amber-700 shrink-0 mt-0.5" />
                    <span>
                      <strong>Admin Approval Required Before Closing:</strong> Submitting this settlement form sends a Gold Loan Close Request to Admin. The gold loan will only close after Admin approves it.
                    </span>
                  </div>
                )}
                {/* Full Settlement Calculation */}
                <div className="p-4 sm:p-5 bg-emerald-50/55 border border-emerald-200 rounded-2xl space-y-3.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-extrabold text-[#0B1F3A] uppercase tracking-wider text-xs">
                      Full Settlement Calculation (Principal + Exact-Day Interest)
                    </span>
                    <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-white text-emerald-800 border border-emerald-200">
                      {loan.interestRateAnnual || 12}% p.a. • ₹{defaultMonthlyInterest.toLocaleString('en-IN')}/mo
                    </span>
                  </div>

                  {/* Closure Option Selector: Maturity Close vs Preclose */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setClosureType('MATURITY_CLOSE')}
                      className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                        closureType === 'MATURITY_CLOSE'
                          ? 'bg-[#0B1F3A] text-white border-[#0B1F3A] shadow-sm'
                          : 'bg-white text-[#0B1F3A] border-slate-200 hover:border-emerald-400'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold uppercase tracking-wide">
                          Maturity Close
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            closureType === 'MATURITY_CLOSE'
                              ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                              : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          }`}
                        >
                          No Charges (0%)
                        </span>
                      </div>
                      <p
                        className={`text-[10.5px] mt-1 ${
                          closureType === 'MATURITY_CLOSE' ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        Standard closure on maturity — no pre-closure penalty deducted.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setClosureType('PRECLOSE')}
                      className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                        closureType === 'PRECLOSE'
                          ? 'bg-[#0B1F3A] text-white border-[#D4AF37] shadow-sm'
                          : 'bg-white text-[#0B1F3A] border-slate-200 hover:border-amber-400'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold uppercase tracking-wide">
                          Preclose
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            isPrecloseWaived
                              ? closureType === 'PRECLOSE'
                                ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                                : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : closureType === 'PRECLOSE'
                                ? 'bg-amber-400/20 text-[#F5D061] border border-[#D4AF37]/50'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {resolvedPreclose.label}
                        </span>
                      </div>
                      <p
                        className={`text-[10.5px] mt-1 ${
                          closureType === 'PRECLOSE' ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {isPrecloseWaived
                          ? `Pre-closure charges waived by Admin (₹0 added to settlement).${resolvedPreclose.waiverReason ? ` Reason: ${resolvedPreclose.waiverReason}` : ''}`
                          : `${resolvedPreclose.label} applicable (+₹${resolvedPreclose.chargeAmount.toLocaleString('en-IN')}) added to total settlement.`}
                      </p>
                    </button>
                  </div>

                  {closureType === 'PRECLOSE' && (
                    <>
                      {isCurrentActorAdmin && (
                        <AdminPrecloseAdjustmentControls
                          baseAmount={resolvedPreclose.chargeAmount}
                          basePercent={resolvedPreclose.chargePercent}
                          effectiveAmount={effectivePreclose.chargeAmount}
                          isWaived={isPrecloseWaived}
                          action={adminPrecloseAction}
                          customValue={adminPrecloseCustomValue}
                          waiverReason={adminWaiverReason}
                          onSelectAction={(next) =>
                            handleSelectAdminPrecloseAction(
                              next,
                              resolvedPreclose.chargeAmount,
                              resolvedPreclose.chargePercent
                            )
                          }
                          onCustomValueChange={setAdminPrecloseCustomValue}
                          onWaiverReasonChange={setAdminWaiverReason}
                        />
                      )}

                      <div
                        className={`px-3.5 py-2 rounded-xl border text-[11px] font-semibold flex items-center justify-between gap-2 flex-wrap ${
                          isPrecloseWaived
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                            : 'bg-amber-50 border-amber-300 text-amber-900'
                        }`}
                      >
                        <span>
                          {isPrecloseWaived
                            ? `Pre-Closure Charges Waived by Admin${effectivePreclose.waiverReason ? ` (${effectivePreclose.waiverReason})` : ''}`
                            : effectivePreclose.mode === 'FLAT'
                              ? `Flat Pre-Closure Charges Applicable${effectivePreclose.waiverReason ? ` (${effectivePreclose.waiverReason})` : ' (Admin Rate Policy)'}`
                              : `${preclosureChargePercent}% Pre-Closure Charges Applicable (${preclosureChargePercent}% on Sanctioned Principal)`}
                        </span>
                        <span
                          className={`font-mono font-black ${
                            isPrecloseWaived ? 'text-emerald-950' : 'text-amber-950'
                          }`}
                        >
                          {isPrecloseWaived
                            ? '₹0.00 (Waived)'
                            : `+ ₹${preclosureChargeAmount.toLocaleString('en-IN')}.00 added to Total`}
                        </span>
                      </div>
                    </>
                  )}

                  <div className={`grid grid-cols-1 gap-3.5 ${closureType === 'PRECLOSE' ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
                    {/* Principal Amount */}
                    <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-2xs">
                      <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Principal Amount (₹)
                      </span>
                      <div className="text-base font-black font-mono text-[#0B1F3A] tabular-nums">
                        ₹{principalAmount.toLocaleString('en-IN')}.00
                      </div>
                      <span className="block text-[10px] text-slate-400 mt-0.5">
                        Sanctioned vault principal
                      </span>
                    </div>

                    {/* Accrued Interest */}
                    <div className="bg-white border border-emerald-300 rounded-xl p-3 shadow-2xs focus-within:ring-2 focus-within:ring-emerald-500/25 focus-within:border-emerald-600 transition-all">
                      <label
                        htmlFor="redemption-accrued-interest"
                        className="block text-[10px] font-bold text-emerald-800 uppercase tracking-wider mb-1"
                      >
                        Accrued Interest (₹)
                      </label>
                      <div className="flex items-center gap-1">
                        <span className="font-mono font-bold text-emerald-800 text-sm">₹</span>
                        <input
                          id="redemption-accrued-interest"
                          type="text"
                          inputMode="decimal"
                          value={accruedInterestInput}
                          onChange={(e) => handleInterestChange(e.target.value)}
                          placeholder=""
                          className="w-full bg-transparent font-mono font-black text-base text-emerald-950 focus:outline-none tabular-nums"
                        />
                      </div>
                      <span className="block text-[10px] text-emerald-700/80 mt-0.5">
                        Editable exact-day interest
                      </span>
                    </div>

                    {/* Pre-Closure Charges (shown when Preclose is selected) */}
                    {closureType === 'PRECLOSE' && (
                      <div
                        className={`border rounded-xl p-3 shadow-2xs ${
                          isPrecloseWaived
                            ? 'bg-emerald-50/90 border-emerald-300'
                            : 'bg-amber-50/90 border-amber-300'
                        }`}
                      >
                        <span
                          className={`block text-[10px] font-bold uppercase tracking-wider mb-1 ${
                            isPrecloseWaived ? 'text-emerald-900' : 'text-amber-900'
                          }`}
                        >
                          Preclose Charges ({isPrecloseWaived ? 'Waived' : effectivePreclose.mode === 'FLAT' ? 'Flat' : `${preclosureChargePercent}%`})
                        </span>
                        <div
                          className={`text-base font-black font-mono tabular-nums ${
                            isPrecloseWaived ? 'text-emerald-950' : 'text-amber-950'
                          }`}
                        >
                          ₹{preclosureChargeAmount.toLocaleString('en-IN')}.00
                        </div>
                        <span
                          className={`block text-[10px] mt-0.5 ${
                            isPrecloseWaived ? 'text-emerald-800' : 'text-amber-800'
                          }`}
                        >
                          {isPrecloseWaived
                            ? effectivePreclose.waiverReason || 'Waived by Admin'
                            : effectivePreclose.mode === 'FLAT'
                              ? 'Flat pre-closure charge'
                              : `${preclosureChargePercent}% pre-closure applicable`}
                        </span>
                      </div>
                    )}

                    {/* Total Settlement Payable */}
                    <div className="bg-[#0B1F3A] border border-[#D4AF37]/50 rounded-xl p-3 shadow-xs text-white flex flex-col justify-between">
                      <span className="block text-[10px] font-bold text-[#F5D061] uppercase tracking-wider mb-1">
                        Total Settlement Payable
                      </span>
                      <div className="text-lg font-black font-mono text-white tabular-nums">
                        ₹{totalSettlement.toLocaleString('en-IN')}.00
                      </div>
                      <span className="block text-[10px] text-slate-300 mt-0.5">
                        {closureType === 'PRECLOSE'
                          ? isPrecloseWaived
                            ? 'Principal + Interest (Preclose Waived)'
                            : effectivePreclose.mode === 'FLAT'
                              ? `Principal + Interest + ₹${preclosureChargeAmount.toLocaleString('en-IN')} Preclose`
                              : `Principal + Interest + ${preclosureChargePercent}% Preclose`
                          : 'Principal + Interest (No Charges)'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Mandatory Physical Release Checklist */}
                <div className="p-4 sm:p-5 bg-[#FFFDF5] border border-amber-300/90 rounded-2xl space-y-3">
                  <span className="font-extrabold text-[#0B1F3A] uppercase tracking-wider block text-xs">
                    Mandatory Physical Release Checklist
                  </span>

                  <label className="flex items-start gap-2.5 text-[11px] text-slate-800 cursor-pointer select-none bg-white/80 hover:bg-white p-2.5 rounded-xl border border-amber-200/70 transition-colors">
                    <input
                      type="checkbox"
                      checked={isPawnTicketSurrendered}
                      onChange={(e) => setIsPawnTicketSurrendered(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded accent-emerald-700 cursor-pointer shrink-0"
                    />
                    <span className="leading-relaxed">
                      <strong className="text-[#0B1F3A]">1. Original Pawn Ticket Surrendered:</strong> Borrower has presented and surrendered the physical original Pawn Ticket & Pledge Receipt issued during loan origination.
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 text-[11px] text-slate-800 cursor-pointer select-none bg-white/80 hover:bg-white p-2.5 rounded-xl border border-amber-200/70 transition-colors">
                    <input
                      type="checkbox"
                      checked={isTrayPhotoMatched}
                      onChange={(e) => setIsTrayPhotoMatched(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded accent-emerald-700 cursor-pointer shrink-0"
                    />
                    <span className="leading-relaxed">
                      <strong className="text-[#0B1F3A]">2. Ornament Matching:</strong>{' '}
                      {isCurrentActorAdmin ? 'Admin' : 'Branch Manager'} and borrower inspected the sealed pouch barcode ({loan.tamperProofPacketSerialNo}) and matched all{' '}
                      <strong>{totals.totalQuantity} pieces</strong> ({totals.totalGrossWeightGrams.toFixed(3)}g gross) with the live appraisal tray photo.
                    </span>
                  </label>
                </div>

                {/* Borrower Signature / Recipient Full Name */}
                <div>
                  <label
                    htmlFor="redemption-recipient-name"
                    className="block text-[10px] font-bold text-slate-600 uppercase tracking-wider mb-1.5"
                  >
                    Borrower Signature / Recipient Full Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="redemption-recipient-name"
                    type="text"
                    required
                    value={borrowerAcknowledgedName}
                    onChange={(e) => setBorrowerAcknowledgedName(e.target.value)}
                    placeholder="Enter full name of borrower receiving gold packet"
                    className="w-full px-3.5 py-2.5 bg-slate-50 focus:bg-white border border-slate-300 rounded-xl font-bold text-sm text-[#0B1F3A] focus:outline-none focus:border-[#0B1F3A] focus:ring-2 focus:ring-[#D4AF37]/30 transition-all"
                  />
                </div>
              </form>
            ) : (
              /* Already Redeemed: Official Printable Release Slip (Sample 12 Part B) */
              <div className="border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4 bg-white shadow-2xs">
                <div className="text-center border-b border-slate-200 pb-3">
                  <span className="text-[10px] font-bold uppercase tracking-wider bg-[#0B1F3A] text-[#F5D061] px-3.5 py-1 rounded-full">
                    {isTa
                      ? 'பகுதி B: தங்க நகை மீட்பு மற்றும் பாதுகாப்புப் பெட்டக விடுவிப்பு ஒப்புதல்'
                      : 'PART B: GOLD ORNAMENT REDEMPTION & SAFE VAULT RELEASE ACKNOWLEDGMENT'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-[11px] bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                  <div>
                    <span className="text-slate-500 block text-[9px] uppercase font-bold">
                      {isTa ? 'மீட்பு தேதி' : 'Redemption Date'}
                    </span>
                    <strong className="text-[#0B1F3A]">
                      {loan.redemption?.redemptionDate || new Date().toLocaleString('en-IN')}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[9px] uppercase font-bold">
                      {isTa ? 'முடிப்பு வகை' : 'Closure Type'}
                    </span>
                    <strong className="text-[#0B1F3A]">
                      {loan.redemption?.closureType === 'PRECLOSE'
                        ? Number(loan.redemption?.preclosureChargeAmount || 0) === 0
                          ? isTa
                            ? 'முன்கூட்டியே முடிப்பு (தள்ளுபடி — ₹0)'
                            : 'Preclose (Waived — ₹0)'
                          : loan.redemption?.preclosureChargeMode === 'FLAT'
                            ? `${isTa ? 'முன்கூட்டியே முடிப்பு (நிலையான கட்டணம்:' : 'Preclose (Flat:'} ₹${Number(loan.redemption?.preclosureChargeAmount || 0).toLocaleString('en-IN')})`
                            : `${isTa ? 'முன்கூட்டியே முடிப்பு' : 'Preclose'} (${loan.redemption?.preclosureChargePercent ?? 1}%: ₹${Number(loan.redemption?.preclosureChargeAmount || 0).toLocaleString('en-IN')})`
                        : isTa
                          ? 'முதிர்வு முடிப்பு (0% கட்டணம்)'
                          : 'Maturity Close (0% Charge)'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[9px] uppercase font-bold">
                      {isTa ? 'செலுத்திய மொத்தத் தொகை' : 'Total Settled'}
                    </span>
                    <strong className="text-emerald-800 font-mono text-sm tabular-nums">
                      ₹{Number(loan.redemption?.totalSettledAmount || totalSettlement).toLocaleString('en-IN')}.00
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[9px] uppercase font-bold">
                      {isTa ? 'ரசீது எண்' : 'Receipt Number'}
                    </span>
                    <strong className="font-mono text-[#0B1F3A]">{loan.redemption?.receiptNo}</strong>
                  </div>
                </div>

                <div className="p-4 bg-amber-50/70 border border-amber-300 rounded-xl leading-relaxed text-slate-800 italic text-[11px]">
                  {isTa ? (
                    <>
                      "நான், <strong>{loan.customerName}</strong>, எனது தங்க நகை கடன் கணக்கு எண்{' '}
                      <strong className="font-mono">{loan.id}</strong>-க்கான முழுத் தொகையையும் செலுத்தி, அசல் அடமான ரசீதை ஒப்படைத்து, சீல் செய்யப்பட்ட பை எண்{' '}
                      <strong className="font-mono">{loan.tamperProofPacketSerialNo}</strong>-ல் இருந்த எனது அடமான நகைகள் அனைத்தையும் (
                      <strong>{totals.totalQuantity} உருப்படிகள்</strong>, மொத்த எடை:{' '}
                      <strong>{totals.totalGrossWeightGrams.toFixed(3)}g</strong> / நிகர தங்கம்:{' '}
                      <strong>{totals.totalNetWeightGrams.toFixed(3)}g</strong>) நல்ல நிலையில் பெற்றுக்கொண்டேன் என உறுதிப்படுத்துகிறேன்."
                    </>
                  ) : (
                    <>
                      "I, <strong>{loan.customerName}</strong>, confirm that I have repaid my Gold Loan Account No.{' '}
                      <strong className="font-mono">{loan.id}</strong> in full, surrendered my original Pawn Ticket, and received back all{' '}
                      <strong>{totals.totalQuantity} pieces</strong> of my pledged gold ornaments (Gross Weight:{' '}
                      <strong>{totals.totalGrossWeightGrams.toFixed(3)}g</strong> / Net Gold:{' '}
                      <strong>{totals.totalNetWeightGrams.toFixed(3)}g</strong>) from Sealed Packet No.{' '}
                      <strong className="font-mono">{loan.tamperProofPacketSerialNo}</strong> in good and intact condition."
                    </>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t-2 border-[#0B1F3A] text-center">
                  <div className="border border-slate-300 rounded-xl p-3 min-h-[142px] flex flex-col justify-end bg-slate-50/50">
                    <div className="border-t border-slate-500 pt-1.5">
                      <span className="text-[11px] font-bold text-[#0B1F3A] block">
                        {isTa ? 'வாடிக்கையாளர்' : 'Customer'}
                      </span>
                      <strong className="text-[10px] text-slate-500 truncate block font-medium">
                        {loan.redemption?.borrowerAcknowledgedSignature || loan.customerName}
                      </strong>
                    </div>
                  </div>

                  <div className="border border-slate-300 rounded-xl p-3 min-h-[142px] flex flex-col justify-end bg-slate-50/50">
                    <div className="border-t border-slate-500 pt-1.5">
                      <span className="text-[11px] font-bold text-[#0B1F3A] block">
                        {isTa
                          ? releaseAuthorityLabel === 'Admin'
                            ? 'நிர்வாகி (Admin)'
                            : 'கிளை மேலாளர் (Branch Manager)'
                          : releaseAuthorityLabel}
                      </span>
                      <span className="text-[10px] invisible block select-none" aria-hidden="true">
                        &nbsp;
                      </span>
                    </div>
                  </div>

                  <div className="border-2 border-[#0B1F3A] rounded-xl p-3 min-h-[142px] flex flex-col justify-between bg-[#FFFDF7]">
                    <img
                      src={OFFICIAL_SEAL_URL}
                      onError={(e) => {
                        if (e.currentTarget.src !== OFFICIAL_SEAL_DATA_URL) {
                          e.currentTarget.src = OFFICIAL_SEAL_DATA_URL;
                        }
                      }}
                      alt="Golden Leaf Finance Official Seal"
                      className="w-18 h-18 object-contain mx-auto my-auto pointer-events-none select-none"
                    />
                    <div className="border-t border-slate-500 pt-1.5">
                      <span className="text-[11px] font-bold text-[#0B1F3A] block">
                        {isTa ? 'அங்கீகரித்தவர்' : 'Authorised By'}
                      </span>
                      <strong className="text-[10px] text-slate-500 truncate block font-medium">
                        {isTa ? 'கோல்டன் லீஃப் பைனான்ஸ்' : 'Golden Leaf Finance'}
                      </strong>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Institutional Footer Actions */}
          {isPendingAdminApproval ? (
            <div className="print:hidden px-5 sm:px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-3 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-bold text-xs cursor-pointer transition-colors"
              >
                Close
              </button>
              {isCurrentActorAdmin ? (
                <>
                  <button
                    type="button"
                    onClick={handleRejectPendingClose}
                    className="px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <RotateCcw size={14} />
                    <span>Return to Vault</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleApprovePendingClose}
                    className="px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-xs uppercase tracking-wider shadow-sm flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <CheckCircle2 size={15} />
                    <span>Approve &amp; Close Gold Loan</span>
                  </button>
                </>
              ) : (
                <span className="px-4 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-800 font-bold text-xs inline-flex items-center gap-1.5">
                  <Clock size={14} />
                  <span>Awaiting Admin Close Approval</span>
                </span>
              )}
            </div>
          ) : !isAlreadyRedeemed && (
            <div className="print:hidden px-5 sm:px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-3 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-bold text-xs cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="gold-redemption-form"
                className={`px-5 py-2.5 rounded-xl text-white font-extrabold text-xs uppercase tracking-wider shadow-sm flex items-center gap-1.5 cursor-pointer transition-colors ${
                  isCurrentActorAdmin
                    ? 'bg-emerald-700 hover:bg-emerald-800'
                    : 'bg-[#0B1F3A] hover:bg-[#163359] text-[#F5D061]'
                }`}
              >
                {isCurrentActorAdmin ? <CheckCircle2 size={15} /> : <Clock size={15} />}
                <span>
                  {isCurrentActorAdmin
                    ? 'Confirm Settlement & Release Gold'
                    : 'Submit to Admin for Close Approval'}
                </span>
              </button>
            </div>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
