// ──────────────────────────────────────────────────
// Golden Leaf Finance — 360° Customer / Investor Drawer
// Detailed Account View with 4 Operational Tabs (Section 7A)
// ──────────────────────────────────────────────────

import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import {
  X, PieChart, FileText, Landmark, ShieldAlert,
  Download, Printer, CheckCircle, Clock,
  Smartphone, Bell, AlertCircle, ArrowUpRight, Lock, Award,
  Building2, Loader2
} from 'lucide-react';
import type { Investor } from '../../../types/investor.types';
import type { FixedDeposit, FDCustomer } from '../../../types/fd.types';
import { formatINR } from '../../../utils/fdCalculations';
import { StatusBadge } from '../../../components/ui/Badge';
import { updateFDCustomer } from '../../../services/fdService';
import { getStoredBranches, fetchBranchesFromSupabase, type DetailedBranch } from '../../../services/branchService';
import { generateForm16APDF } from '../../../utils/pdfLazy';

interface Investor360DrawerProps {
  investor: Investor | FDCustomer;
  fds: FixedDeposit[];
  mode?: 'investor' | 'fd';
  onClose: () => void;
  onViewBond?: (fd: FixedDeposit) => void;
  onViewInvestorBond?: (investor: Investor) => void;
  onUpdateInvestor?: (investor: any) => void;
}

export const Investor360Drawer: React.FC<Investor360DrawerProps> = ({
  investor,
  fds,
  mode = 'investor',
  onClose,
  onViewBond,
  onViewInvestorBond,
  onUpdateInvestor,
}) => {
  const isInvestorMode = mode === 'investor';
  const [currentInvestor, setCurrentInvestor] = useState<Investor | FDCustomer>(investor);
  const [activeTab, setActiveTab] = useState<'summary' | 'bonds' | 'ledger' | 'tax'>('summary');
  const [notificationSent, setNotificationSent] = useState<string | null>(null);

  // Branch Editing State
  const [availableBranches, setAvailableBranches] = useState<DetailedBranch[]>(() => {
    try {
      const stored = getStoredBranches();
      const list = [...stored];
      const fallbackGobi = {
        id: 'BR-6805',
        code: 'GL-BR-002',
        name: 'GOBI MAIN BRANCH',
        city: 'Gobichettipalayam',
        status: 'Active',
      } as DetailedBranch;
      if (!list.some((b) => b.code === 'GL-BR-002' || b.name?.toLowerCase().includes('gobi') || b.id === 'BR-6805')) {
        list.push(fallbackGobi);
      }
      return list;
    } catch {
      return [];
    }
  });
  const [isEditingBranch, setIsEditingBranch] = useState(false);
  const [selectedBranchId, setSelectedBranchId] = useState(investor.branchId || 'BR-01');
  const [savingBranch, setSavingBranch] = useState(false);

  useEffect(() => {
    setCurrentInvestor(investor);
    setSelectedBranchId(investor.branchId || 'BR-01');
  }, [investor]);

  useEffect(() => {
    if (isInvestorMode) return;
    fetchBranchesFromSupabase().then((b) => {
      if (b && b.length > 0) setAvailableBranches(b);
    }).catch(() => {});

    const handleBranchUpdate = (e: any) => {
      if (e.detail && Array.isArray(e.detail)) setAvailableBranches(e.detail);
      else setAvailableBranches(getStoredBranches());
    };
    window.addEventListener('glf-branches-updated', handleBranchUpdate);
    return () => window.removeEventListener('glf-branches-updated', handleBranchUpdate);
  }, [isInvestorMode]);

  const handleSaveBranchChange = async () => {
    if (isInvestorMode) return;
    const branch =
      availableBranches.find(
        (b) =>
          b.id === selectedBranchId ||
          (b.code && b.code.toUpperCase() === selectedBranchId?.toUpperCase()) ||
          (b.name && b.name.toLowerCase() === selectedBranchId?.toLowerCase()) ||
          (b.id === 'BR-6805' && selectedBranchId === 'BR-0462') ||
          (b.id === 'BR-0462' && selectedBranchId === 'BR-6805')
      ) || availableBranches[0];
    if (!branch) return;
    try {
      setSavingBranch(true);
      const updated = await updateFDCustomer(currentInvestor.id, {
        branchId: branch.id,
        branchName: branch.name,
      });
      setCurrentInvestor(updated);
      setIsEditingBranch(false);
      onUpdateInvestor?.(updated);
    } catch (err) {
      console.error('Failed to change branch:', err);
      alert('Failed to update branch. Please try again.');
    } finally {
      setSavingBranch(false);
    }
  };

  // Pure Investor calculations (never uses FD records)
  const invRecord = currentInvestor as Investor;
  const invPrincipal = Number(invRecord.investmentAmount) || Number(invRecord.totalPrincipal) || 0;
  const invRate =
    Number(invRecord.interestRate) > 0
      ? Number(invRecord.interestRate)
      : invRecord.category === 'Senior Citizen'
        ? 10.0
        : 12.0;
  const invPayoutFreq = invRecord.payoutFrequency || 'Monthly';
  const invTenureMonths = Number(invRecord.tenureMonths) || 12;
  const invTenureYears = Number(invRecord.tenureYears) || Math.max(1, Math.round(invTenureMonths / 12));
  const invMonthly =
    invPayoutFreq === 'Cumulative'
      ? 0
      : Number(invRecord.monthlyInterest) > 0
        ? Number(invRecord.monthlyInterest)
        : invPrincipal > 0
          ? Math.round((invPrincipal * (invRate / 100)) / 12)
          : 0;
  const invTotalInterest =
    invRecord.totalInterestPayable ?? Math.round(invPrincipal * (invRate / 100) * (invTenureMonths / 12));
  const invMaturity = invRecord.maturityAmount ?? invPrincipal + invTotalInterest;
  const invBondNo =
    invRecord.bondNumber ||
    `GLF/INV-BOND/${new Date().getFullYear()}/${String(invRecord.investorId || '').replace('GLF-INV-', '')}`;
  const invIssueDate =
    invRecord.investmentDate || new Date(invRecord.createdAt || Date.now()).toISOString().slice(0, 10);
  const invMaturityDate = (() => {
    if (invRecord.maturityDate) return invRecord.maturityDate;
    const d = new Date(invIssueDate);
    d.setMonth(d.getMonth() + invTenureMonths);
    return d.toISOString().slice(0, 10);
  })();

  // FD-mode calculations (never reads Investor Master records)
  const activeFDs = fds.filter((f) => f.status === 'Active' || f.status === 'Lien Marked' || f.status === 'Maturing Soon');
  const totalPrincipal = isInvestorMode ? invPrincipal : activeFDs.reduce((sum, f) => sum + f.principal, 0);

  // Compute weighted average rate
  const weightedRate = isInvestorMode
    ? invRate.toFixed(2)
    : totalPrincipal > 0
      ? (activeFDs.reduce((sum, f) => sum + f.principal * f.effectiveRate, 0) / totalPrincipal).toFixed(2)
      : '0.00';

  const hasActiveLien = !isInvestorMode && fds.some((f) => f.status === 'Lien Marked');

  // Dynamic passbook ledger entries isolated by mode
  const passbookEntries = React.useMemo(() => {
    if (isInvestorMode) {
      if (invMonthly <= 0) return [];
      const tds = invRecord.taxDeclaration === 'Standard TDS' ? Math.round(invMonthly * 0.1) : 0;
      return [
        {
          date: invIssueDate,
          fdNumber: invBondNo,
          grossInterest: invMonthly,
          tds,
          netPaid: invMonthly - tds,
          utr: `CAP-PAY-${String(invRecord.investorId || '').replace(/[^A-Z0-9]/gi, '').slice(-6) || '0001'}`,
          status: 'Scheduled',
        },
      ];
    }
    if (activeFDs.length === 0) return [];
    return activeFDs.flatMap((fd, i) => {
      const gross = Math.round(fd.monthlyPayout || fd.periodicPayoutAmount || (fd.principal * fd.effectiveRate) / 1200);
      const tds = fd.isTDSExempt || fd.tdsStatus === '15G' || fd.tdsStatus === '15H' ? 0 : Math.round((gross * (fd.tdsPercentage || 10)) / 100);
      const net = gross - tds;
      return [
        {
          date: new Date().toISOString().slice(0, 10),
          fdNumber: fd.fdNumber,
          grossInterest: gross,
          tds,
          netPaid: net,
          utr: `NEFT${new Date().getFullYear()}${String(i + 101).padStart(6, '0')}`,
          status: 'Processed',
        },
      ];
    });
  }, [isInvestorMode, invMonthly, invRecord.taxDeclaration, invIssueDate, invBondNo, invRecord.investorId, activeFDs]);

  const totalInterestPaidTillDate = passbookEntries.reduce((s, e) => s + e.netPaid, 0);

  const displayCode = isInvestorMode
    ? currentInvestor.investorId
    : (('customerId' in currentInvestor && currentInvestor.customerId) ||
        String(currentInvestor.investorId || '').replace(/^GLF-INV-/i, 'GLF-CUST-'));

  const handleExportLedgerCSV = () => {
    if (passbookEntries.length === 0) return;
    const headers = ['Payout Date', isInvestorMode ? 'Investor Bond No' : 'FD Bond No', 'Gross (Rs.)', 'TDS (Rs.)', 'Net Paid (Rs.)', 'Bank UTR Ref', 'Status'];
    const rows = passbookEntries.map((e) => [
      e.date,
      e.fdNumber,
      e.grossInterest,
      e.tds,
      e.netPaid,
      e.utr,
      e.status,
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `passbook_ledger_${displayCode}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDownloadForm16A = async () => {
    const addrParts = [
      investor.address?.doorNo,
      investor.address?.street,
      investor.address?.town,
      investor.address?.district,
      investor.address?.state,
    ]
      .map((p) => (p || '').trim())
      .filter(Boolean)
      .join(', ');
    const pin = (investor.address?.pinCode || '').trim();
    const addressLine = pin ? `${addrParts}${addrParts ? ' - ' : ''}${pin}` : addrParts;

    await generateForm16APDF({
      deducteeName: investor.fullName,
      pan: investor.pan,
      addressLine: addressLine || 'Registered Address on File',
      taxDeclaration: investor.taxDeclaration,
      assessmentYear: '2026-27',
      financialYear: '2025-26',
      isInvestorMode,
      instrumentSummary: isInvestorMode
        ? `Investor Capital Bond: ${invBondNo}`
        : `${activeFDs.length} Active Fixed Deposit Certificate(s)`,
      totalPrincipal,
      totalInterestCredited: totalInterestPaidTillDate,
      tdsDeducted: 0,
      bankName: investor.bankAccount?.bankName || 'Registered Bank on File',
      bankBranch: investor.bankAccount?.branchName || 'Main Branch',
      accountNumber: investor.bankAccount?.accountNumber || 'N/A',
      ifsc: investor.bankAccount?.ifsc || 'N/A',
      branchName: isInvestorMode
        ? 'Golden Leaf Finance (Total Company)'
        : currentInvestor.branchName || 'Main Branch',
    });
  };

  const triggerSMS = (type: string) => {
    setNotificationSent(type);
    setTimeout(() => setNotificationSent(null), 3500);
  };

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const modalContent = (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-2.5 sm:p-5 bg-slate-950/65 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Investor 360° Portfolio View"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18, ease: 'easeOut' }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[90dvh] bg-white rounded-2xl shadow-[0_28px_70px_-15px_rgba(11,31,58,0.5)] border border-slate-900/15 flex flex-col overflow-hidden"
      >
        {/* Streamlined Executive Navy Header */}
        <div className="px-5 sm:px-6 py-4 bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] text-white border-b-2 border-[#D4AF37]/75 shrink-0">
          <div className="flex items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/45 text-[#F5D061] font-display font-bold text-lg flex items-center justify-center shrink-0">
                {investor.fullName.charAt(0)}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-lg sm:text-xl font-display font-bold text-white tracking-normal truncate">
                    {investor.fullName}
                  </h2>
                  <span className="font-mono text-[11px] font-bold bg-white/10 text-[#F5D061] px-2 py-0.5 rounded border border-[#D4AF37]/35 whitespace-nowrap">
                    {displayCode}
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#10B981]/20 text-[#34D399] border border-[#10B981]/40 inline-flex items-center gap-1 whitespace-nowrap">
                    <CheckCircle size={11} /> KYC {investor.kycStatus}
                  </span>
                  {hasActiveLien && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#EF4444]/20 text-[#F87171] border border-[#EF4444]/40 inline-flex items-center gap-1 whitespace-nowrap">
                      <Lock size={11} /> LIEN MARKED
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-xs text-slate-300">
                  <span className="font-medium text-slate-200">{currentInvestor.category}</span>
                  <span>·</span>
                  <span className="font-mono">{currentInvestor.primaryMobile}</span>
                  <span>·</span>
                  <span>
                    PAN: <strong className="font-mono text-[#F5D061]">{currentInvestor.pan}</strong>
                  </span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-200">
                    <Building2 size={12} />{' '}
                    {isInvestorMode
                      ? 'Golden Leaf Finance (Total Company)'
                      : currentInvestor.branchName || 'Main Branch - Anna Nagar'}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isInvestorMode && onViewInvestorBond && (
                <>
                  <button
                    type="button"
                    onClick={() => onViewInvestorBond(currentInvestor as Investor)}
                    className="hidden sm:inline-flex h-9 px-3.5 rounded-lg bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] font-bold text-xs transition-all items-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap"
                    title="Print & Download Official Capital Contributor Bond"
                  >
                    <Award size={14} className="text-[#0B1F3A]" />
                    <span>Official Investor Bond</span>
                  </button>
                  <span className="hidden sm:block w-px h-5 bg-white/15 mx-0.5" aria-hidden="true" />
                </>
              )}

              <button
                type="button"
                onClick={onClose}
                aria-label="Close 360° Modal"
                className="p-1.5 h-9 w-9 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer flex items-center justify-center shrink-0"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {isInvestorMode && onViewInvestorBond && (
            <div className="flex sm:hidden items-center pt-3 mt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => onViewInvestorBond(currentInvestor as Investor)}
                className="w-full h-9 px-3.5 rounded-lg bg-gradient-to-b from-[#E5C158] to-[#C9A227] text-[#0B1F3A] font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
              >
                <Award size={14} />
                <span>Official Investor Bond</span>
              </button>
            </div>
          )}
        </div>

        {/* Notification Toast */}
        {notificationSent && (
          <div className="px-5 py-2.5 bg-[#ECFDF5] border-b border-[#A7F3D0] text-[#065F46] text-xs font-semibold flex items-center justify-between animate-fade-in">
            <span className="flex items-center gap-2">
              <Smartphone size={14} className="text-[#059669]" />
              Triggered live SMS & WhatsApp payload to {investor.primaryMobile}: ({notificationSent})
            </span>
            <span className="text-[10px] font-bold text-[#059669] uppercase">DISPATCHED</span>
          </div>
        )}

        {/* 4 Navigation Tabs */}
        <div className="flex items-center border-b border-slate-200 px-5 sm:px-6 bg-slate-50/80 flex-shrink-0 overflow-x-auto no-scrollbar">
          {[
            { id: 'summary', label: '1. Portfolio Summary', icon: PieChart },
            {
              id: 'bonds',
              label: isInvestorMode ? '2. Investor Capital Bond' : '2. Active & Past FD Bonds',
              icon: FileText,
              count: isInvestorMode ? 1 : fds.length,
            },
            {
              id: 'ledger',
              label: isInvestorMode ? '3. Capital Payout Passbook' : '3. Interest Passbook',
              icon: Landmark,
            },
            { id: 'tax', label: '4. Tax & Audit Trail', icon: ShieldAlert },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`py-3.5 px-3.5 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'border-[#D4AF37] text-[#0B1F3A] bg-white'
                    : 'border-transparent text-slate-500 hover:text-[#0B1F3A]'
                }`}
              >
                <Icon size={14} className={isActive ? 'text-[#D4AF37]' : 'text-slate-400'} />
                {tab.label}
                {tab.count !== undefined && (
                  <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] bg-slate-200/80 text-slate-700 font-bold">
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 bg-slate-50/35">
          {/* TAB 1: Portfolio Summary */}
          {activeTab === 'summary' && (
            <div className="space-y-5">
              {/* 4 Financial Tiles */}
              {isInvestorMode ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs flex flex-col justify-between">
                    <p className="text-[10.5px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                      Capital Contributed
                    </p>
                    <p className="text-xl font-display font-extrabold text-[#0B1F3A] mt-1.5 tabular-nums">
                      {formatINR(invPrincipal)}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1">
                      {invTenureYears} Year(s) ({invTenureMonths}M) · {invPayoutFreq}
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs flex flex-col justify-between">
                    <p className="text-[10.5px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                      Monthly Payout
                    </p>
                    <p className="text-xl font-display font-extrabold text-emerald-700 mt-1.5 tabular-nums">
                      {invPayoutFreq === 'Cumulative' ? 'At Maturity' : formatINR(invMonthly)}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1">Investor Standing Instruction</p>
                  </div>

                  <div className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs flex flex-col justify-between">
                    <p className="text-[10.5px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                      Agreed Return Rate
                    </p>
                    <p className="text-xl font-display font-extrabold text-[#0B1F3A] mt-1.5 tabular-nums">
                      {invRate.toFixed(2)}% <span className="text-xs font-semibold text-slate-500">p.a.</span>
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1">Registered Investor Agreement</p>
                  </div>

                  <div className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs flex flex-col justify-between">
                    <p className="text-[10.5px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                      Maturity Value
                    </p>
                    <p className="text-xl font-display font-extrabold text-[#8C6808] mt-1.5 tabular-nums">
                      {formatINR(invMaturity)}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Maturing {new Date(invMaturityDate).toLocaleDateString('en-IN')}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs flex flex-col justify-between">
                    <p className="text-[10.5px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                      Active FD Principal
                    </p>
                    <p className="text-xl font-display font-extrabold text-[#0B1F3A] mt-1.5 tabular-nums">
                      {formatINR(totalPrincipal)}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1">{activeFDs.length} Active Certificate(s)</p>
                  </div>

                  <div className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs flex flex-col justify-between">
                    <p className="text-[10.5px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                      Interest Paid
                    </p>
                    <p className="text-xl font-display font-extrabold text-emerald-700 mt-1.5 tabular-nums">
                      {formatINR(totalInterestPaidTillDate)}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1">Month-by-Month Passbook</p>
                  </div>

                  <div className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs flex flex-col justify-between">
                    <p className="text-[10.5px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                      Weighted Avg. Rate
                    </p>
                    <p className="text-xl font-display font-extrabold text-[#0B1F3A] mt-1.5 tabular-nums">
                      {weightedRate}% <span className="text-xs font-semibold text-slate-500">p.a.</span>
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1">Includes Category Boosters</p>
                  </div>

                  <div className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs flex flex-col justify-between">
                    <p className="text-[10.5px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                      Active Lien Status
                    </p>
                    <p className="text-base font-display font-extrabold mt-1.5 text-[#0B1F3A]">
                      {hasActiveLien ? 'Active Loan-Against-FD' : 'Clean (No Lien)'}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1">
                      {hasActiveLien ? 'Hard-Locked against closure' : 'Eligible for 75-90% LAFD'}
                    </p>
                  </div>
                </div>
              )}

              {/* Corporate Investment Scope (Investor) OR Assigned Branch (FD) & Registered Bank Account Info */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {isInvestorMode ? (
                  <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden flex flex-col">
                    <div className="px-4 py-3 bg-slate-50/80 border-b border-slate-200/80 flex items-center justify-between gap-2">
                      <h3 className="font-display font-bold text-xs uppercase tracking-wider text-[#0B1F3A] flex items-center gap-2">
                        <Building2 size={15} className="text-[#D4AF37]" />
                        <span>Corporate Investment Scope</span>
                      </h3>
                      <span className="text-[10px] font-bold text-[#8C6808] bg-[#FAF7F0] px-2.5 py-0.5 rounded-full border border-[#D4AF37]/45 whitespace-nowrap">
                        TOTAL COMPANY
                      </span>
                    </div>

                    <div className="p-4 grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <span className="text-[11px] text-slate-500 block">Invested Entity</span>
                        <p className="font-bold text-[#0B1F3A] mt-0.5">
                          Golden Leaf Finance (Total Company)
                        </p>
                      </div>
                      <div>
                        <span className="text-[11px] text-slate-500 block">Capital Pool Scope</span>
                        <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                          <span className="font-semibold text-[#0B1F3A]">Company-Wide</span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#EFF6FF] text-[#1E40AF] border border-[#BFDBFE]">
                            Corporate HQ
                          </span>
                        </div>
                      </div>
                      <div>
                        <span className="text-[11px] text-slate-500 block">Contributor Category</span>
                        <p className="font-semibold text-[#0B1F3A] mt-0.5">{currentInvestor.category}</p>
                      </div>
                      <div>
                        <span className="text-[11px] text-slate-500 block">Payout Instruction</span>
                        <p className="font-semibold text-[#0B1F3A] mt-0.5">{invPayoutFreq} Cycle</p>
                      </div>
                    </div>
                  </div>
                ) : (
                  /* Assigned Branch Card (Fixed Deposit Mode Only) */
                  <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden flex flex-col">
                    <div className="px-4 py-3 bg-slate-50/80 border-b border-slate-200/80 flex items-center justify-between gap-2">
                      <h3 className="font-display font-bold text-xs uppercase tracking-wider text-[#0B1F3A] flex items-center gap-2">
                        <Building2 size={15} className="text-[#D4AF37]" />
                        <span>Assigned Branch</span>
                      </h3>
                      {!isEditingBranch ? (
                        <button
                          type="button"
                          onClick={() => setIsEditingBranch(true)}
                          className="px-2.5 py-1 rounded-lg bg-[#FFFDF7] hover:bg-[#F3E8C8] text-[#8C6808] border border-[#D4AF37]/45 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Change Branch
                        </button>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handleSaveBranchChange}
                            disabled={savingBranch}
                            className="px-2.5 py-1 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-[11px] font-bold transition-colors cursor-pointer flex items-center gap-1 disabled:opacity-50"
                          >
                            {savingBranch ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle size={12} />}
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsEditingBranch(false);
                              setSelectedBranchId(currentInvestor.branchId || availableBranches[0]?.id || 'BR-01');
                            }}
                            className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-semibold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="p-4">
                      {!isEditingBranch ? (
                        <div className="grid grid-cols-2 gap-3 text-xs">
                          <div>
                            <span className="text-[11px] text-slate-500 block">Branch Name</span>
                            <p className="font-bold text-[#0B1F3A] mt-0.5">
                              {currentInvestor.branchName || 'Main Branch - Anna Nagar'}
                            </p>
                          </div>
                          <div>
                            <span className="text-[11px] text-slate-500 block">Branch Code &amp; Mapping</span>
                            <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                              <span className="font-mono font-bold text-[#0B1F3A]">
                                {currentInvestor.branchId || 'BR-01'}
                              </span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#EFF6FF] text-[#1E40AF] border border-[#BFDBFE]">
                                Active Mapping
                              </span>
                            </div>
                          </div>
                          <div>
                            <span className="text-[11px] text-slate-500 block">Depositor Category</span>
                            <p className="font-semibold text-[#0B1F3A] mt-0.5">{currentInvestor.category}</p>
                          </div>
                          <div>
                            <span className="text-[11px] text-slate-500 block">Payout Instruction</span>
                            <p className="font-semibold text-[#0B1F3A] mt-0.5">Per FD Schedule</p>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                            Select New Branch Mapping:
                          </label>
                          <select
                            value={selectedBranchId}
                            onChange={(e) => setSelectedBranchId(e.target.value)}
                            className="w-full px-3 py-2.5 rounded-xl border border-[#D4AF37] text-xs font-bold text-[#0B1F3A] bg-white outline-none cursor-pointer"
                          >
                            {availableBranches.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.name} ({b.code})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Registered Bank Account Card */}
                <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden flex flex-col">
                  <div className="px-4 py-3 bg-slate-50/80 border-b border-slate-200/80 flex items-center justify-between gap-2">
                    <h3 className="font-display font-bold text-xs uppercase tracking-wider text-[#0B1F3A] flex items-center gap-2">
                      <Landmark size={15} className="text-[#D4AF37]" />
                      <span>Approved Payout Bank</span>
                    </h3>
                    <span className="text-[10px] font-bold text-[#059669] bg-[#ECFDF5] px-2.5 py-0.5 rounded-full border border-[#A7F3D0] whitespace-nowrap">
                      VERIFIED &amp; APPROVED
                    </span>
                  </div>

                  <div className="p-4 grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-[11px] text-slate-500 block">Account Holder</span>
                      <p className="font-bold text-[#0B1F3A] mt-0.5">{investor.bankAccount.holderName}</p>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-500 block">Bank &amp; Branch</span>
                      <p className="font-semibold text-[#0B1F3A] mt-0.5">
                        {investor.bankAccount.bankName} ({investor.bankAccount.branchName})
                      </p>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-500 block">Account Number</span>
                      <p className="font-mono font-bold text-[#0B1F3A] mt-0.5 tabular-nums">
                        {investor.bankAccount.accountNumber}
                      </p>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-500 block">IFSC Code &amp; Type</span>
                      <p className="font-mono font-bold text-[#0B1F3A] mt-0.5">
                        {investor.bankAccount.ifsc} · {investor.bankAccount.accountType}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Notification Triggers Simulator */}
              <div className="bg-[#FFFDF7] rounded-xl border border-[#D4AF37]/45 p-4 shadow-2xs">
                <h4 className="text-[11px] font-bold text-[#8C6808] uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                  <Bell size={13} />
                  <span>Customer SMS / WhatsApp Notification Simulator</span>
                </h4>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => triggerSMS('Bond Issuance Confirmation')}
                    className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#FFFDF7] text-xs font-semibold text-[#0B1F3A] border border-[#D4AF37]/50 shadow-sm flex items-center gap-1 cursor-pointer"
                  >
                    <Smartphone size={12} className="text-[#D4AF37]" />
                    On Bond Approval
                  </button>
                  <button
                    onClick={() => triggerSMS('Monthly Payout Credit Alert')}
                    className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#FFFDF7] text-xs font-semibold text-[#0B1F3A] border border-[#D4AF37]/50 shadow-sm flex items-center gap-1 cursor-pointer"
                  >
                    <Smartphone size={12} className="text-[#D4AF37]" />
                    On Monthly Payout (1st/5th)
                  </button>
                  <button
                    onClick={() => triggerSMS('15-Day Pre-Maturity Renewal Reminder')}
                    className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#FFFDF7] text-xs font-semibold text-[#0B1F3A] border border-[#D4AF37]/50 shadow-sm flex items-center gap-1 cursor-pointer"
                  >
                    <Smartphone size={12} className="text-[#D4AF37]" />
                    15 Days Before Maturity
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: Investor Capital Bond OR Active & Past FD Bonds */}
          {activeTab === 'bonds' && (
            <div className="space-y-3.5">
              {isInvestorMode ? (
                <div className="bg-white rounded-2xl border border-[#D4AF37]/50 p-4 shadow-sm">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-sm text-[#0B1F3A]">{invBondNo}</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded uppercase bg-[#FAF7F0] text-[#8C6808] border border-[#D4AF37]/40">
                        {invPayoutFreq}
                      </span>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0]">
                      Active Capital Bond
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-[#64748B] my-3">
                    <div>
                      <span>Principal:</span>
                      <p className="font-bold text-[#0B1F3A]">{formatINR(invPrincipal)}</p>
                    </div>
                    <div>
                      <span>Rate:</span>
                      <p className="font-bold text-[#059669]">{invRate.toFixed(2)}% p.a.</p>
                    </div>
                    <div>
                      <span>Maturity Date:</span>
                      <p className="font-semibold text-[#0B1F3A]">
                        {new Date(invMaturityDate).toLocaleDateString('en-IN')}
                      </p>
                    </div>
                    <div>
                      <span>Maturity Value:</span>
                      <p className="font-bold text-[#8C6808]">{formatINR(invMaturity)}</p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2.5 border-t border-[#F1F5F9] text-xs">
                    <span className="text-[#94A3B8]">
                      Tenure: <strong>{invTenureYears} Year(s) ({invTenureMonths} Months)</strong>
                    </span>
                    {onViewInvestorBond && (
                      <button
                        onClick={() => onViewInvestorBond(currentInvestor as Investor)}
                        className="text-xs font-bold text-[#D4AF37] hover:text-[#C9A227] flex items-center gap-1 cursor-pointer"
                      >
                        <Printer size={13} />
                        View / Print Official Investor Bond
                      </button>
                    )}
                  </div>
                </div>
              ) : fds.length === 0 ? (
                <div className="py-12 text-center text-[#64748B]">
                  <p className="text-sm font-semibold">No Fixed Deposits found for this customer.</p>
                </div>
              ) : (
                fds.map((fd) => (
                  <div
                    key={fd.id}
                    className="bg-white rounded-2xl border border-[#E2E8F0] p-4 shadow-sm hover:border-[#D4AF37] transition-all"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-sm text-[#0B1F3A]">
                          {fd.fdNumber}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded uppercase bg-[#F1F5F9] text-[#475569]">
                          {fd.scheme}
                        </span>
                      </div>
                      <StatusBadge status={fd.status} />
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-[#64748B] my-2">
                      <div>
                        <span>Principal:</span>
                        <p className="font-bold text-[#0B1F3A]">{formatINR(fd.principal)}</p>
                      </div>
                      <div>
                        <span>Rate:</span>
                        <p className="font-bold text-[#059669]">{fd.effectiveRate.toFixed(2)}% p.a.</p>
                      </div>
                      <div>
                        <span>Maturity Date:</span>
                        <p className="font-semibold text-[#0B1F3A]">
                          {new Date(fd.maturityDate).toLocaleDateString('en-IN')}
                        </p>
                      </div>
                      <div>
                        <span>Net Payout:</span>
                        <p className="font-bold text-[#8C6808]">{formatINR(fd.netMaturityValue)}</p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-[#F1F5F9] text-xs">
                      <span className="text-[#94A3B8]">
                        Nominee: <strong>{fd.nominee.fullName}</strong> ({fd.nominee.relationship})
                      </span>
                      <button
                        onClick={() => onViewBond?.(fd)}
                        className="text-xs font-bold text-[#D4AF37] hover:text-[#C9A227] flex items-center gap-1"
                      >
                        <Printer size={13} />
                        View / Print Bond Certificate
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 3: Interest Passbook Ledger */}
          {activeTab === 'ledger' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                  Month-by-Month Passbook Ledger
                </h4>
                <button
                  onClick={handleExportLedgerCSV}
                  disabled={passbookEntries.length === 0}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#334155] border border-[#E2E8F0] flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Download size={13} /> Export Ledger CSV
                </button>
              </div>

              <div className="border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-sm overflow-x-auto w-full custom-scrollbar">
                <table className="w-full text-left text-xs border-collapse min-w-[620px]">
                  <thead className="bg-[#FAF7F0] border-b border-[#E2E8F0] text-[#8C6808] font-bold">
                    <tr>
                      <th className="p-3">Payout Date</th>
                      <th className="p-3">{isInvestorMode ? 'Investor Bond No' : 'FD Bond No'}</th>
                      <th className="p-3 text-right">Gross (Rs.)</th>
                      <th className="p-3 text-right">TDS (Rs.)</th>
                      <th className="p-3 text-right">Net Paid (Rs.)</th>
                      <th className="p-3">Bank UTR Ref</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {passbookEntries.length > 0 ? (
                      passbookEntries.map((row, idx) => (
                        <tr key={idx} className="hover:bg-[#FFFDF7] transition-colors">
                          <td className="p-3 font-semibold text-[#0B1F3A]">{row.date}</td>
                          <td className="p-3 font-mono text-[11px] text-[#475569]">{row.fdNumber}</td>
                          <td className="p-3 text-right font-mono">{formatINR(row.grossInterest)}</td>
                          <td className="p-3 text-right font-mono text-[#059669]">
                            {row.tds === 0 ? 'NIL (15G)' : formatINR(row.tds)}
                          </td>
                          <td className="p-3 text-right font-mono font-bold text-[#166534]">
                            {formatINR(row.netPaid)}
                          </td>
                          <td className="p-3 font-mono text-[10px] text-[#64748B]">{row.utr}</td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-[#64748B]">
                          <Clock size={24} className="mx-auto mb-2 text-[#CBD5E1]" />
                          <p className="font-semibold text-xs">No interest payout ledger entries recorded yet.</p>
                          <p className="text-[11px] text-[#94A3B8] mt-0.5">Payout entries generate automatically upon monthly interest cycle.</p>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 4: Tax & Audit Trail */}
          {activeTab === 'tax' && (
            <div className="space-y-4">
              <div className="bg-[#FAF7F0] border border-[#E2D4B7] rounded-2xl p-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
                  <div>
                    <h4 className="font-display font-bold text-sm text-[#0B1F3A]">
                      Annual Interest Tax Certificate (FY 2025-26)
                    </h4>
                    <p className="text-xs text-[#64748B]">
                      Aggregated TDS certificate across all deposits under PAN {investor.pan}
                    </p>
                  </div>
                  <button
                    onClick={handleDownloadForm16A}
                    className="px-3 py-2 min-h-[36px] rounded-xl bg-[#D4AF37] hover:bg-[#C9A227] text-white text-xs font-bold transition-colors flex items-center justify-center gap-1 shadow-sm shrink-0 cursor-pointer active:scale-[0.98]"
                  >
                    <Download size={13} />
                    Download Form 16A
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-white rounded-xl p-3 border border-[#E2E8F0]">
                  <div>
                    <span className="text-[#64748B]">Declared Form:</span>
                    <p className="font-bold text-[#059669]">{investor.taxDeclaration} Verified</p>
                  </div>
                  <div>
                    <span className="text-[#64748B]">TDS Deducted:</span>
                    <p className="font-bold text-[#0B1F3A]">Rs. 0 (Exempted)</p>
                  </div>
                  <div>
                    <span className="text-[#64748B]">Valid Till:</span>
                    <p className="font-bold text-[#0B1F3A]">31st March 2026</p>
                  </div>
                </div>
              </div>

              {/* Maker-Checker History */}
              <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 shadow-sm">
                <h4 className="text-xs font-bold text-[#64748B] uppercase tracking-wider mb-3">
                  Maker-Checker Modification Audit Log
                </h4>
                <div className="space-y-3 text-xs">
                  <div className="flex items-start gap-2.5 pb-2.5 border-b border-[#F1F5F9]">
                    <div className="w-2 h-2 rounded-full bg-[#10B981] mt-1 flex-shrink-0" />
                    <div>
                      <p className="font-semibold text-[#0B1F3A]">Investor Profile Created & KYC Approved</p>
                      <p className="text-[11px] text-[#64748B]">
                        Maker: admin · Checker: Central Admin (Official Seal) ·{' '}
                        {new Date(investor.createdAt).toLocaleDateString('en-IN')}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <div className="w-2 h-2 rounded-full bg-[#3B82F6] mt-1 flex-shrink-0" />
                    <div>
                      <p className="font-semibold text-[#0B1F3A]">Payout Bank Account Realization Confirmed</p>
                      <p className="text-[11px] text-[#64748B]">
                        Account verified against PAN card records · Validated by Admin
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Institutional Modal Footer */}
        <div className="px-5 sm:px-6 py-3 bg-white border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <span className="text-[11px] font-medium text-slate-500">
            Golden Leaf Finance · 360° Account Dossier ·{' '}
            <strong className="font-mono text-[#0B1F3A]">{displayCode}</strong>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#0B1F3A] text-xs font-bold transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </motion.div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
