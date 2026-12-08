// ──────────────────────────────────────────────────
// Golden Leaf Finance — Interest Rate Slab Configuration
// Admin Rate Slab Matrix & Regulatory Certificate Title Toggle (Section 2 & 6)
// ──────────────────────────────────────────────────

import React, { useState, useEffect, useRef } from 'react';
import { Settings, Edit2, Check, FileText, Percent, Save, X, RotateCcw } from 'lucide-react';
import {
  getRateSlabs,
  updateRateSlabs,
  getBoosterRates,
  updateBoosterRates,
  resetBoosterRates,
  syncBoosterRatesFromCloud,
  getCertificateTitleSetting,
  setCertificateTitleSetting,
} from '../../services/fdService';
import type { FDRateSlab, FDBoosterRates, CertificateTitleOption } from '../../types/fd.types';
import { DEFAULT_BOOSTER_RATES, formatINR } from '../../utils/fdCalculations';
import { useAuthStore } from '../../store';

type BoosterKey = 'seniorCitizen' | 'staff' | 'renewal' | 'bulkDeposit';

function formatBulkThreshold(amount: number): string {
  if (amount > 0 && amount % 100000 === 0) {
    const lakhs = amount / 100000;
    return `₹${lakhs} ${lakhs === 1 ? 'Lakh' : 'Lakhs'}`;
  }
  return formatINR(amount);
}

const BOOSTER_CARDS: Array<{
  key: BoosterKey;
  title: string;
  getDescription: (boosters: FDBoosterRates) => string;
  containerClass: string;
  titleClass: string;
  descClass: string;
  rateClass: string;
  editBtnClass: string;
}> = [
  {
    key: 'seniorCitizen',
    title: 'Senior Citizen Booster',
    getDescription: () => 'Auto-detected when age is 60+ from DOB',
    containerClass: 'bg-[#ECFDF5] border-[#A7F3D0]',
    titleClass: 'text-[#065F46]',
    descClass: 'text-[#047857]',
    rateClass: 'text-[#059669]',
    editBtnClass: 'text-[#065F46] border-[#A7F3D0] hover:bg-white',
  },
  {
    key: 'staff',
    title: 'Staff / Employee Booster',
    getDescription: () => 'Applicable to registered employees',
    containerClass: 'bg-[#EFF6FF] border-[#BFDBFE]',
    titleClass: 'text-[#1E40AF]',
    descClass: 'text-[#1D4ED8]',
    rateClass: 'text-[#2563EB]',
    editBtnClass: 'text-[#1E40AF] border-[#BFDBFE] hover:bg-white',
  },
  {
    key: 'renewal',
    title: 'Renewal Loyalty Bonus',
    getDescription: () => 'Applied on 1-click renewal rollover',
    containerClass: 'bg-[#FAF5FF] border-[#E9D5FF]',
    titleClass: 'text-[#6B21A8]',
    descClass: 'text-[#7E22CE]',
    rateClass: 'text-[#9333EA]',
    editBtnClass: 'text-[#6B21A8] border-[#E9D5FF] hover:bg-white',
  },
  {
    key: 'bulkDeposit',
    title: 'High-Value Bulk Deposit',
    getDescription: (b) => `Deposits of ${formatBulkThreshold(b.bulkDepositThreshold)} and above`,
    containerClass: 'bg-[#FFFBEB] border-[#FDE68A]',
    titleClass: 'text-[#92400E]',
    descClass: 'text-[#B45309]',
    rateClass: 'text-[#D97706]',
    editBtnClass: 'text-[#92400E] border-[#FDE68A] hover:bg-white',
  },
];

export const FDRateSlabPage: React.FC = () => {
  const [slabs, setSlabs] = useState<FDRateSlab[]>(getRateSlabs());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editRate, setEditRate] = useState<number>(0);
  const [boosters, setBoosters] = useState<FDBoosterRates>(() => getBoosterRates());
  const [editingBooster, setEditingBooster] = useState<BoosterKey | null>(null);
  const editingBoosterRef = useRef<BoosterKey | null>(null);
  editingBoosterRef.current = editingBooster;
  const [editBoosterValue, setEditBoosterValue] = useState<string>('');
  const [editBulkThreshold, setEditBulkThreshold] = useState<string>('');
  const [boosterError, setBoosterError] = useState<string | null>(null);
  const [certTitle, setCertTitle] = useState<CertificateTitleOption>(getCertificateTitleSetting());
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [savedMessage, setSavedMessage] = useState('');

  const user = useAuthStore((s) => s.user);
  const role = user?.customClaims?.role || 'admin';
  const isAdmin = role === 'admin' || role === 'area_manager';

  useEffect(() => {
    let active = true;
    syncBoosterRatesFromCloud().then((remote) => {
      if (active && editingBoosterRef.current === null) {
        setBoosters(remote);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  if (!isAdmin) {
    return (
      <div className="py-20 text-center text-sm font-semibold text-[#64748B]">
        Rate Slab and Certificate Settings are restricted to Administrator role.
      </div>
    );
  }

  const showSuccessBanner = (message: string) => {
    setSavedMessage(message);
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2500);
  };

  const handleStartEdit = (slab: FDRateSlab) => {
    setEditingId(slab.id);
    setEditRate(slab.baseRate);
  };

  const handleSaveEdit = (id: string) => {
    const updated = slabs.map((s) => (s.id === id ? { ...s, baseRate: editRate } : s));
    setSlabs(updated);
    updateRateSlabs(updated);
    setEditingId(null);
    showSuccessBanner('Settings successfully saved and synchronized across all branches.');
  };

  const isCustomized =
    boosters.seniorCitizen !== DEFAULT_BOOSTER_RATES.seniorCitizen ||
    boosters.staff !== DEFAULT_BOOSTER_RATES.staff ||
    boosters.renewal !== DEFAULT_BOOSTER_RATES.renewal ||
    boosters.bulkDeposit !== DEFAULT_BOOSTER_RATES.bulkDeposit ||
    boosters.bulkDepositThreshold !== DEFAULT_BOOSTER_RATES.bulkDepositThreshold;

  const handleStartBoosterEdit = (key: BoosterKey) => {
    setEditingBooster(key);
    setEditBoosterValue(boosters[key].toFixed(2));
    if (key === 'bulkDeposit') {
      setEditBulkThreshold(String(boosters.bulkDepositThreshold));
    }
    setBoosterError(null);
  };

  const handleCancelBoosterEdit = () => {
    setEditingBooster(null);
    setBoosterError(null);
  };

  const handleSaveBoosterEdit = (key: BoosterKey, label: string) => {
    const rate = Number(editBoosterValue);
    if (editBoosterValue.trim() === '' || !Number.isFinite(rate) || rate < 0 || rate > 10) {
      setBoosterError('Enter a valid interest booster between 0.00% and 10.00% p.a.');
      return;
    }

    if (key === 'bulkDeposit') {
      const threshold = Number(editBulkThreshold);
      if (editBulkThreshold.trim() === '' || !Number.isFinite(threshold) || threshold < 10000) {
        setBoosterError('Minimum bulk deposit threshold must be at least ₹10,000.');
        return;
      }
      const saved = updateBoosterRates({ bulkDeposit: rate, bulkDepositThreshold: threshold });
      setBoosters(saved);
      setEditingBooster(null);
      setBoosterError(null);
      showSuccessBanner(
        `${label} updated to +${saved.bulkDeposit.toFixed(2)}% p.a. (${formatBulkThreshold(
          saved.bulkDepositThreshold
        )}+) and synchronized across all branches.`
      );
      return;
    }

    const saved = updateBoosterRates({ [key]: rate });
    setBoosters(saved);
    setEditingBooster(null);
    setBoosterError(null);
    showSuccessBanner(
      `${label} updated to +${saved[key].toFixed(2)}% p.a. and synchronized across all branches.`
    );
  };

  const handleResetBoosters = () => {
    const restored = resetBoosterRates();
    setBoosters(restored);
    setEditingBooster(null);
    setBoosterError(null);
    showSuccessBanner('Category booster rules reset to system defaults.');
  };

  const handleTitleChange = (newTitle: CertificateTitleOption) => {
    setCertTitle(newTitle);
    setCertificateTitleSetting(newTitle);
    showSuccessBanner('Settings successfully saved and synchronized across all branches.');
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 animate-fade-in pb-12">
      {/* Page Title */}
      <div>
        <h1 className="text-2xl font-display font-bold text-[#0B1F3A] flex items-center gap-2.5">
          <Settings className="text-[#D4AF37]" size={26} />
          FD Rate Slab & Regulatory Certificate Settings
        </h1>
        <p className="text-xs text-[#64748B] mt-1">
          Admin rate slab master table preventing unauthorized manual rate modifications by branch staff
        </p>
      </div>

      {savedSuccess && (
        <div className="p-3 bg-[#ECFDF5] border border-[#A7F3D0] rounded-2xl text-xs font-semibold text-[#065F46] flex items-center gap-2 animate-fade-in">
          <Check size={16} className="text-[#059669]" />
          {savedMessage || 'Settings successfully saved and synchronized across all branches.'}
        </div>
      )}

      {/* 1. Master Rate Slab Table */}
      <div className="bg-white rounded-3xl border border-[#E2E8F0] shadow-sm overflow-hidden">
        <div className="p-5 border-b border-[#F1F5F9] flex items-center justify-between">
          <div>
            <h3 className="font-display font-bold text-sm text-[#0B1F3A]">
              1. Master Interest Rate Slab by Tenure
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              System auto-fetches these rates during booking so staff cannot manually alter unauthorized base rates.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto w-full custom-scrollbar">
          <table className="w-full text-left text-xs border-collapse min-w-[580px]">
            <thead className="bg-[#FAF7F0] border-b border-[#E2E8F0] text-[#8C6808] font-bold uppercase tracking-wider">
              <tr>
                <th className="p-3.5">Tenure Bracket</th>
                <th className="p-3.5">Min Days</th>
                <th className="p-3.5">Max Days</th>
                <th className="p-3.5 text-right">Base Interest Rate (% p.a.)</th>
                <th className="p-3.5 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {slabs.map((slab) => (
                <tr key={slab.id} className="hover:bg-[#FFFDF7] transition-colors">
                  <td className="p-3.5 font-bold text-[#0B1F3A]">{slab.label}</td>
                  <td className="p-3.5 font-mono text-[#475569]">{slab.minDays}</td>
                  <td className="p-3.5 font-mono text-[#475569]">
                    {slab.maxDays === 99999 ? 'No Limit' : slab.maxDays}
                  </td>
                  <td className="p-3.5 text-right">
                    {editingId === slab.id ? (
                      <input
                        type="number"
                        step="0.05"
                        min="1"
                        max="20"
                        value={editRate}
                        onChange={(e) => setEditRate(Number(e.target.value))}
                        className="w-24 px-2 py-1 border border-[#D4AF37] rounded-lg text-right font-bold text-xs font-mono outline-none"
                      />
                    ) : (
                      <span className="font-mono font-bold text-sm text-[#059669]">
                        {slab.baseRate.toFixed(2)}% p.a.
                      </span>
                    )}
                  </td>
                  <td className="p-3.5 text-center">
                    {editingId === slab.id ? (
                      <button
                        onClick={() => handleSaveEdit(slab.id)}
                        className="px-2.5 py-1 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-xs font-bold transition-colors inline-flex items-center gap-1 cursor-pointer active:scale-[0.98]"
                      >
                        <Save size={12} /> Save
                      </button>
                    ) : (
                      <button
                        onClick={() => handleStartEdit(slab)}
                        className="px-2.5 py-1 rounded-lg bg-[#FAF7F0] hover:bg-[#F3EAD3] text-[#8C6808] border border-[#D4AF37]/40 text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer active:scale-[0.98]"
                      >
                        <Edit2 size={12} /> Edit
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2. Special Category Boosters Configuration */}
      <div className="bg-white rounded-3xl border border-[#E2E8F0] p-5 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-display font-bold text-sm text-[#0B1F3A] flex items-center gap-2">
              <Percent size={16} className="text-[#D4AF37]" />
              2. Category Booster Rules (Admin Configurable)
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              These boosters are automatically stacked on top of the base slab rate during FD booking and renewal.
            </p>
          </div>
          {isCustomized && (
            <button
              type="button"
              onClick={handleResetBoosters}
              className="self-start sm:self-auto px-3 py-1.5 rounded-xl bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#475569] border border-[#E2E8F0] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RotateCcw size={13} /> Reset Defaults
            </button>
          )}
        </div>

        {boosterError && (
          <div className="p-2.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs font-semibold">
            {boosterError}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 text-xs">
          {BOOSTER_CARDS.map((card) => {
            const isEditing = editingBooster === card.key;
            const currentRate = boosters[card.key];
            return (
              <div
                key={card.key}
                className={`p-3.5 rounded-2xl border transition-all ${card.containerClass}`}
              >
                {!isEditing ? (
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className={`font-bold ${card.titleClass}`}>{card.title}</p>
                      <p className={`text-[11px] mt-0.5 ${card.descClass}`}>
                        {card.getDescription(boosters)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`font-mono font-bold text-sm ${
                          currentRate > 0 ? card.rateClass : 'text-[#64748B]'
                        }`}
                      >
                        {currentRate > 0
                          ? `+${currentRate.toFixed(2)}% p.a.`
                          : '0.00% (Off)'}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleStartBoosterEdit(card.key)}
                        aria-label={`Edit ${card.title}`}
                        className={`px-2.5 py-1 rounded-lg bg-white/85 border text-[11px] font-semibold inline-flex items-center gap-1 shadow-xs transition-colors cursor-pointer active:scale-[0.98] ${card.editBtnClass}`}
                      >
                        <Edit2 size={11} /> Edit
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className={`font-bold ${card.titleClass}`}>{card.title}</p>
                        <p className={`text-[11px] ${card.descClass}`}>
                          {card.getDescription(boosters)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleSaveBoosterEdit(card.key, card.title)}
                          className="px-2.5 py-1 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer active:scale-[0.98]"
                        >
                          <Save size={11} /> Save
                        </button>
                        <button
                          type="button"
                          onClick={handleCancelBoosterEdit}
                          className="px-2 py-1 rounded-lg bg-white hover:bg-[#F8FAFC] text-[#475569] border border-[#CBD5E1] text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          <X size={11} /> Cancel
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <label className="flex items-center gap-2">
                        <span className={`text-[11px] font-semibold ${card.titleClass}`}>
                          Rate
                        </span>
                        <div className="bg-white border border-[#D4AF37] rounded-xl px-2.5 py-1 flex items-center gap-1 shadow-xs focus-within:ring-2 focus-within:ring-[#D4AF37]/25">
                          <span className="font-mono font-bold text-[#64748B]">+</span>
                          <input
                            type="number"
                            step="0.05"
                            min="0"
                            max="10"
                            autoFocus
                            value={editBoosterValue}
                            onChange={(e) => setEditBoosterValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleSaveBoosterEdit(card.key, card.title);
                              if (e.key === 'Escape') handleCancelBoosterEdit();
                            }}
                            className="w-16 text-right font-mono font-bold text-xs text-[#0B1F3A] outline-none bg-transparent"
                          />
                          <span className="font-mono text-[11px] text-[#64748B]">% p.a.</span>
                        </div>
                      </label>

                      {card.key === 'bulkDeposit' && (
                        <label className="flex items-center gap-2">
                          <span className={`text-[11px] font-semibold ${card.titleClass}`}>
                            Min. Deposit
                          </span>
                          <div className="bg-white border border-[#D4AF37] rounded-xl px-2.5 py-1 flex items-center gap-1 shadow-xs focus-within:ring-2 focus-within:ring-[#D4AF37]/25">
                            <span className="font-mono font-bold text-[#64748B]">₹</span>
                            <input
                              type="number"
                              step="50000"
                              min="10000"
                              value={editBulkThreshold}
                              onChange={(e) => setEditBulkThreshold(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleSaveBoosterEdit(card.key, card.title);
                                if (e.key === 'Escape') handleCancelBoosterEdit();
                              }}
                              className="w-24 text-right font-mono font-bold text-xs text-[#0B1F3A] outline-none bg-transparent"
                            />
                          </div>
                        </label>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. Customizable Regulatory Receipt Header Toggle (Section 2) */}
      <div className="bg-white rounded-3xl border border-[#E2E8F0] p-5 shadow-sm space-y-3">
        <h3 className="font-display font-bold text-sm text-[#0B1F3A] flex items-center gap-2">
          <FileText size={16} className="text-[#D4AF37]" />
          3. Customizable Regulatory Certificate Title Toggle
        </h3>
        <p className="text-xs text-[#64748B]">
          Supports statutory compliance across diverse financial registrations. Toggles the title printed on the official certificate without altering the underlying math calculation engine.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 text-xs">
          {[
            'Fixed Deposit (FD) Bond',
            'Member Deposit Receipt',
            'Subordinated Debt / Investor Promissory Note',
          ].map((title) => {
            const isSelected = certTitle === title;
            return (
              <div
                key={title}
                onClick={() => handleTitleChange(title as CertificateTitleOption)}
                className={`p-4 rounded-2xl border-2 transition-all cursor-pointer flex flex-col justify-between ${
                  isSelected
                    ? 'border-[#D4AF37] bg-[#FFFDF7] shadow-sm'
                    : 'border-[#E2E8F0] hover:border-[#CBD5E1]'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="font-bold text-[#0B1F3A]">{title}</span>
                  <div
                    className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                      isSelected ? 'border-[#D4AF37]' : 'border-[#CBD5E1]'
                    }`}
                  >
                    {isSelected && <div className="w-2 h-2 rounded-full bg-[#D4AF37]" />}
                  </div>
                </div>
                <span className="text-[11px] text-[#64748B]">
                  {title === 'Fixed Deposit (FD) Bond'
                    ? 'Standard Finance Company Deposit Bond'
                    : title === 'Member Deposit Receipt'
                    ? 'Nidhi / Society Statutory Receipt'
                    : 'Unsecured Promissory Note'}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default FDRateSlabPage;
