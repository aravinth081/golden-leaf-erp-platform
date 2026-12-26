// ──────────────────────────────────────────────────
// Golden Leaf Finance — Admin Rate Revision History Page
// Immutable Versioned History across Group, Gold & Business Loans + Export
// ──────────────────────────────────────────────────

import React, { useMemo, useState } from 'react';
import { Download, History, Shield } from 'lucide-react';
import {
  getRateRevisionHistory,
  isAuthorizedRateAdminRole,
  type RateLoanProduct,
} from '../../services/loanRateConfigService';
import { useAuthStore } from '../../store';

export const RateRevisionHistoryPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const role = String(user?.customClaims?.role || (user as any)?.role || '').toLowerCase();
  const isAuthorized = isAuthorizedRateAdminRole(role);
  const [productFilter, setProductFilter] = useState<'ALL' | RateLoanProduct>('ALL');

  const entries = useMemo(
    () => getRateRevisionHistory(productFilter === 'ALL' ? undefined : productFilter),
    [productFilter]
  );

  if (!isAuthorized) {
    return (
      <div className="py-20 text-center max-w-lg mx-auto">
        <div className="w-16 h-16 rounded-full bg-red-50 text-red-500 flex items-center justify-center mx-auto mb-4">
          <Shield size={32} />
        </div>
        <h3 className="text-lg font-bold text-[#0B1F3A]">Access Restricted — Admin Authority Only</h3>
        <p className="text-sm text-gray-500 mt-2">
          Only authorized Admin users can view and export rate revision history.
        </p>
      </div>
    );
  }

  const handleExportCsv = () => {
    const header = [
      'Product',
      'Slab ID',
      'Version',
      'Previous Rate %',
      'Revised Rate %',
      'Previous Charges',
      'Revised Charges',
      'Branch Scope',
      'Effective Date',
      'Revision Reason',
      'Modified By Admin',
      'Server Timestamp',
      'Status',
    ];
    const rows = entries.map((e) => [
      e.product,
      e.slabId,
      e.slabVersion,
      e.previousInterestRate ?? 'N/A',
      e.revisedInterestRate,
      `"${e.previousChargesSummary.replace(/"/g, '""')}"`,
      `"${e.revisedChargesSummary.replace(/"/g, '""')}"`,
      `"${e.branchScopeLabel.replace(/"/g, '""')}"`,
      e.effectiveDate,
      `"${e.revisionReason.replace(/"/g, '""')}"`,
      `"${e.modifiedByAdmin.replace(/"/g, '""')}"`,
      e.serverTimestampIso,
      e.configurationStatus,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `GLF_Rate_Revision_History_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="w-full space-y-6 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-[#0B1F3A] border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37]">
            <History size={20} />
          </div>
          <div>
            <h1 className="text-2xl font-display font-bold text-[#0B1F3A]">Rate Revision History</h1>
            <p className="text-xs text-slate-500">
              Complete versioned history across Group Loans, Gold Loans &amp; Business Loans
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={productFilter}
            onChange={(e) => setProductFilter(e.target.value as 'ALL' | RateLoanProduct)}
            className="h-9 px-3 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-[#0B1F3A]"
          >
            <option value="ALL">All Loan Products</option>
            <option value="GROUP">Group Loans</option>
            <option value="GOLD">Gold Loans</option>
            <option value="BUSINESS">Business Loans</option>
          </select>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={entries.length === 0}
            className="h-9 px-3.5 rounded-xl bg-[#0B1F3A] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            <Download size={13} />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left text-xs border-collapse min-w-[1000px]">
            <thead className="bg-[#FAF8F3] border-b border-slate-200 text-[10.5px] font-bold text-[#7A5A0B] uppercase">
              <tr>
                <th className="py-3 px-4">Product</th>
                <th className="py-3 px-3">Slab ID &amp; Ver</th>
                <th className="py-3 px-3">Prev → New Rate</th>
                <th className="py-3 px-3">Previous Charges</th>
                <th className="py-3 px-3">Revised Charges</th>
                <th className="py-3 px-3">Branch Scope</th>
                <th className="py-3 px-3">Effective Date</th>
                <th className="py-3 px-3">Reason</th>
                <th className="py-3 px-3">Admin &amp; Timestamp</th>
                <th className="py-3 px-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {entries.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 px-6 text-center text-slate-500">
                    No rate revision events recorded yet.
                  </td>
                </tr>
              ) : (
                entries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/60">
                    <td className="py-3 px-4 font-bold text-[#0B1F3A]">{entry.product}</td>
                    <td className="py-3 px-3 font-mono text-[11px]">
                      {entry.slabId} (v{entry.slabVersion})
                    </td>
                    <td className="py-3 px-3 font-bold">
                      {entry.previousInterestRate !== null ? `${entry.previousInterestRate}%` : 'New'} →{' '}
                      <span className="text-[#8C6808]">{entry.revisedInterestRate}%</span>
                    </td>
                    <td className="py-3 px-3 text-slate-500">{entry.previousChargesSummary}</td>
                    <td className="py-3 px-3 font-medium text-[#0B1F3A]">{entry.revisedChargesSummary}</td>
                    <td className="py-3 px-3">{entry.branchScopeLabel}</td>
                    <td className="py-3 px-3 font-mono text-[11px]">{entry.effectiveDate}</td>
                    <td className="py-3 px-3">{entry.revisionReason}</td>
                    <td className="py-3 px-3 text-[11px]">
                      <strong className="block text-[#0B1F3A]">{entry.modifiedByAdmin}</strong>
                      <span className="text-slate-400 font-mono">{entry.serverTimestampIso}</span>
                    </td>
                    <td className="py-3 px-3 font-bold">{entry.configurationStatus}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default RateRevisionHistoryPage;
