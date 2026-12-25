// ──────────────────────────────────────────────────
// Golden Leaf Finance — Admin Daily Gold Rate Master Modal
// Centralized Morning Rate Entry (Admin Only) • Auto Carat Formula (18K–22K)
// ──────────────────────────────────────────────────

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Coins, Check, ShieldCheck, RefreshCw, Globe, Clock } from 'lucide-react';
import { goldLoanService, GOLD_RATE_UPDATED_EVENT } from '../../../../services/goldLoanService';
import { deriveCaratRatesFrom22K } from '../../../../utils/goldRateCalculations';
import { useAuthStore, useUIStore } from '../../../../store';

interface AdminGoldRateMasterModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRateUpdated: () => void;
}

export const AdminGoldRateMasterModal: React.FC<AdminGoldRateMasterModalProps> = ({
  isOpen,
  onClose,
  onRateUpdated,
}) => {
  const currentUser = useAuthStore((s) => s.user);
  const isAdmin = (currentUser?.customClaims?.role || 'admin') === 'admin';
  const { addToast } = useUIStore();

  const initialRate = goldLoanService.getRateMaster();
  const [rateMasterState, setRateMasterState] = useState(initialRate);
  const [rate22K, setRate22K] = useState<number | string>(initialRate.daily22KRatePerGram);
  const [maxLtv, setMaxLtv] = useState<number | string>(initialRate.maxPermittedLtvPercent);
  const [autoUpdateDaily, setAutoUpdateDaily] = useState<boolean>(initialRate.autoUpdateDaily !== false);
  const [historyEntries, setHistoryEntries] = useState(() => goldLoanService.getRateHistory(7));
  const [isFetchingLive, setIsFetchingLive] = useState(false);

  const syncFromService = () => {
    const freshRate = goldLoanService.getRateMaster();
    setRateMasterState(freshRate);
    setRate22K(freshRate.daily22KRatePerGram);
    setMaxLtv(freshRate.maxPermittedLtvPercent);
    setAutoUpdateDaily(freshRate.autoUpdateDaily !== false);
    setHistoryEntries(goldLoanService.getRateHistory(7));
  };

  useEffect(() => {
    if (!isOpen) return;
    syncFromService();
    const handleEvent = () => syncFromService();
    window.addEventListener(GOLD_RATE_UPDATED_EVENT, handleEvent);
    return () => window.removeEventListener(GOLD_RATE_UPDATED_EVENT, handleEvent);
  }, [isOpen]);

  if (!isOpen) return null;

  // Formula previews
  const numRate22K = typeof rate22K === 'number' ? rate22K : parseFloat(String(rate22K)) || 0;
  const numMaxLtv = typeof maxLtv === 'number' ? maxLtv : parseFloat(String(maxLtv)) || 75;
  const derived = deriveCaratRatesFrom22K(numRate22K);
  const rate24K = derived.rate24K;
  const rate20K = derived.rate20K;
  const rate18K = derived.rate18K;

  const handleFetchLiveNow = async () => {
    if (!isAdmin || isFetchingLive) return;
    setIsFetchingLive(true);
    try {
      const res = await goldLoanService.ensureDailyGoldRateSynced({ force: true });
      if (res.updated) {
        syncFromService();
        addToast({
          type: 'success',
          title: 'Live Online Gold Rate Loaded',
          message: `22K updated to ₹${res.rateMaster.daily22KRatePerGram.toLocaleString('en-IN')}/g (${res.rateMaster.sourceLabel || 'Live Online'}).`,
        });
        onRateUpdated();
      } else {
        addToast({
          type: 'warning',
          title: 'Live Fetch Unavailable',
          message: res.error || 'Could not reach live bullion feeds right now.',
        });
      }
    } finally {
      setIsFetchingLive(false);
    }
  };

  const handleToggleAutoDaily = (checked: boolean) => {
    if (!isAdmin) return;
    setAutoUpdateDaily(checked);
    goldLoanService.setAutoUpdateDaily(checked);
    syncFromService();
    onRateUpdated();
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    if (numRate22K <= 1000) {
      addToast({ type: 'error', title: 'Invalid Rate', message: 'Enter a realistic 22K gold rate per gram.' });
      return;
    }

    goldLoanService.updateRateMaster(
      numRate22K,
      numMaxLtv,
      currentUser?.displayName || 'Administrator',
      { autoUpdateDaily }
    );

    addToast({
      type: 'success',
      title: 'Manual Daily Rate Saved',
      message: `22K set to ₹${numRate22K.toLocaleString('en-IN')}/g (Max ${numMaxLtv}% LTV) for today.${autoUpdateDaily ? ' Live auto-update will resume tomorrow.' : ''}`,
    });

    onRateUpdated();
    onClose();
  };

  const modalContent = (
    <AnimatePresence>
      <div className="fixed inset-0 z-[9999] overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
        <motion.div
          initial={{ opacity: 0, scale: 0.98, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: 10 }}
          className="relative bg-white rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden font-body text-xs max-h-[92dvh] flex flex-col"
        >
          {/* Header */}
          <div className="px-5 sm:px-6 py-4 bg-[#0B1F3A] text-white flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <span className="p-2 rounded-xl bg-white/10 text-[#D4AF37] shrink-0">
                <Coins size={16} />
              </span>
              <div>
                <h3 className="font-extrabold text-sm leading-tight">Centralized Daily Gold Rate Master</h3>
                <p className="text-[10px] text-gray-300">
                  {isAdmin ? 'Auto-Live Online Sync + Admin Manual Override' : 'View-Only Rate Slabs (Admin Managed)'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl hover:bg-white/10 text-gray-300 hover:text-white transition-colors cursor-pointer min-h-[36px] min-w-[36px] flex items-center justify-center shrink-0"
            >
              <X size={18} />
            </button>
          </div>

          {/* Form */}
          <form onSubmit={handleSave} className="p-5 sm:p-6 space-y-4 overflow-y-auto custom-scrollbar flex-1">
            {/* Live Auto-Sync Banner */}
            <div className="p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  <Globe size={14} className="text-emerald-700" />
                  <span className="font-extrabold text-[#0B1F3A] text-[11px] uppercase">
                    {rateMasterState.mode === 'MANUAL' ? 'Manual Override Active' : 'Live Online Market Active'}
                  </span>
                  {rateMasterState.rateDate && (
                    <span className="px-1.5 py-0.5 rounded bg-white border border-emerald-200 font-mono text-[10px] text-emerald-900">
                      {rateMasterState.rateDate}
                    </span>
                  )}
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={handleFetchLiveNow}
                    disabled={isFetchingLive}
                    className="px-2.5 py-1 rounded-lg bg-[#0B1F3A] hover:bg-[#163359] text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw size={11} className={isFetchingLive ? 'animate-spin text-[#D4AF37]' : 'text-[#D4AF37]'} />
                    {isFetchingLive ? 'Fetching...' : 'Fetch Live Online Rate Now'}
                  </button>
                )}
              </div>

              <div className="text-[10px] text-gray-600 flex items-center justify-between gap-2 flex-wrap">
                <span>
                  Market: <strong className="text-[#0B1F3A]">{rateMasterState.marketLocation || 'Gobichettipalayam, TN'}</strong>
                  {' · '}
                  Source: <strong>{rateMasterState.sourceLabel || 'Gobichettipalayam (Erode, TN) Live Market'}</strong>
                </span>
                <span className="flex items-center gap-1">
                  <Clock size={10} /> {rateMasterState.updatedAt}
                </span>
              </div>

              <label className="flex items-start gap-2 pt-1.5 border-t border-emerald-200/80 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoUpdateDaily}
                  disabled={!isAdmin}
                  onChange={(e) => handleToggleAutoDaily(e.target.checked)}
                  className="mt-0.5 accent-[#0B1F3A] rounded"
                />
                <span className="text-[10px] text-emerald-950 leading-snug">
                  <strong>Auto-Update Daily from Online Market:</strong> Fetches today's live 22K rate automatically at the start of every new IST day. Manual edits remain active for today only and auto-resume tomorrow.
                </span>
              </label>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase mb-1">
                  Daily 22K Market Gold Rate per Gram (₹) *
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 font-bold text-sm">₹</span>
                  <input
                    type="number"
                    step="1"
                    required
                    disabled={!isAdmin}
                    value={rate22K}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '') {
                        setRate22K('');
                      } else {
                        const clean = val.replace(/^0+(?=\d)/, '');
                        setRate22K(clean);
                      }
                    }}
                    placeholder="e.g. 12010"
                    className="w-full pl-8 pr-3 py-2.5 bg-gray-50 border border-gray-300 rounded-xl font-black text-base text-[#0B1F3A] focus:bg-white focus:border-[#0B1F3A] outline-none disabled:opacity-70"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase mb-1">
                  Maximum Permitted LTV % (RBI Cap: 75%) *
                </label>
                <input
                  type="number"
                  min="50"
                  max="75"
                  required
                  disabled={!isAdmin}
                  value={maxLtv}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '') {
                      setMaxLtv('');
                    } else {
                      const clean = val.replace(/^0+(?=\d)/, '');
                      setMaxLtv(clean);
                    }
                  }}
                  placeholder="75"
                  className="w-full px-3 py-2.5 bg-gray-50 border border-gray-300 rounded-xl font-bold text-emerald-800 focus:bg-white focus:border-[#0B1F3A] outline-none disabled:opacity-70"
                />
              </div>
            </div>

            {/* Carat Conversion Preview Table */}
            <div className="p-3 bg-gray-50 rounded-2xl border border-gray-200 space-y-2">
              <span className="font-bold text-[#0B1F3A] uppercase text-[10px] block">
                Automatic Carat Purity Scale Matrix:
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div className="p-2 bg-white rounded-xl border border-purple-300">
                  <span className="text-[10px] uppercase font-bold text-gray-400 block">24 Karat (24/22)</span>
                  <strong className="text-purple-900 text-xs font-mono font-black">₹{rate24K.toLocaleString('en-IN')}/g</strong>
                </div>
                <div className="p-2 bg-white rounded-xl border border-emerald-300">
                  <span className="text-[10px] uppercase font-bold text-gray-400 block">22 Karat</span>
                  <strong className="text-emerald-800 text-xs font-mono font-black">₹{numRate22K.toLocaleString('en-IN')}/g</strong>
                </div>
                <div className="p-2 bg-white rounded-xl border border-blue-200">
                  <span className="text-[10px] uppercase font-bold text-gray-400 block">20 Karat (20/22)</span>
                  <strong className="text-blue-900 text-xs font-mono font-bold">₹{rate20K.toLocaleString('en-IN')}/g</strong>
                </div>
                <div className="p-2 bg-white rounded-xl border border-amber-200">
                  <span className="text-[10px] uppercase font-bold text-gray-400 block">18 Karat (18/22)</span>
                  <strong className="text-amber-900 text-xs font-mono font-bold">₹{rate18K.toLocaleString('en-IN')}/g</strong>
                </div>
              </div>
            </div>

            {/* Day-by-Day Stored Rate History */}
            {historyEntries.length > 0 && (
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
                <span className="font-bold text-[#0B1F3A] uppercase text-[10px] block">
                  Day-by-Day Gold Rate Log (Latest {historyEntries.length} Days):
                </span>
                <div className="max-h-32 overflow-y-auto divide-y divide-slate-200 text-[11px]">
                  {historyEntries.map((entry) => (
                    <div key={entry.dateKey} className="py-1.5 flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-slate-700">{entry.dateKey}</span>
                      <span className="text-slate-600">
                        22K <strong className="text-[#0B1F3A]">₹{entry.rate22KPerGram.toLocaleString('en-IN')}</strong>
                        <span className="text-[10px] text-gray-400"> • 24K ₹{entry.rate24KPerGram.toLocaleString('en-IN')}</span>
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                          entry.mode === 'MANUAL'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {entry.mode === 'MANUAL' ? 'Manual' : 'Auto'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="text-[10px] text-gray-500 bg-blue-50/70 p-2.5 rounded-xl border border-blue-200 flex items-start gap-1.5">
              <ShieldCheck size={14} className="text-blue-700 shrink-0 mt-0.5" />
              <span>
                Saving updates live appraisal valuations across all branches instantaneously. Branch staff are locked from overriding rates.
              </span>
            </div>

            <div className="pt-2 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 border-t border-gray-100">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 min-h-[40px] rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold flex items-center justify-center cursor-pointer active:scale-[0.98]"
              >
                {isAdmin ? 'Cancel' : 'Close'}
              </button>
              {isAdmin && (
                <button
                  type="submit"
                  className="px-5 py-2.5 min-h-[40px] rounded-xl bg-[#0B1F3A] hover:bg-[#132c4e] text-white font-extrabold shadow-sm flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98]"
                >
                  <Check size={14} />
                  <span>Save Manual Rate for Today</span>
                </button>
              )}
            </div>
          </form>
        </motion.div>
      </div>
    </AnimatePresence>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
