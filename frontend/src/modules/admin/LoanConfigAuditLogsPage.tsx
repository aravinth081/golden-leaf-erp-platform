// ──────────────────────────────────────────────────
// Golden Leaf Finance — Loan Configuration Security & Audit Logs (Admin Only)
// ──────────────────────────────────────────────────

import React, { useMemo, useState } from 'react';
import { FileCheck2, Shield } from 'lucide-react';
import {
  getRateConfigAuditLogs,
  isAuthorizedRateAdminRole,
  type RateLoanProduct,
} from '../../services/loanRateConfigService';
import { useAuthStore } from '../../store';

export const LoanConfigAuditLogsPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const role = String(user?.customClaims?.role || (user as any)?.role || '').toLowerCase();
  const isAuthorized = isAuthorizedRateAdminRole(role);
  const [productFilter, setProductFilter] = useState<'ALL' | RateLoanProduct>('ALL');

  const logs = useMemo(
    () => getRateConfigAuditLogs(productFilter === 'ALL' ? undefined : productFilter),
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
          Only authorized Admin users can inspect loan configuration audit logs.
        </p>
      </div>
    );
  }

  return (
    <div className="w-full space-y-6 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-[#0B1F3A] border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37]">
            <FileCheck2 size={20} />
          </div>
          <div>
            <h1 className="text-2xl font-display font-bold text-[#0B1F3A]">Loan Configuration Audit Logs</h1>
            <p className="text-xs text-slate-500">
              Tamper-proof audit log of rate slab creations, revisions, baseline restores &amp; blocked access attempts
            </p>
          </div>
        </div>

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
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left text-xs border-collapse min-w-[780px]">
            <thead className="bg-[#FAF8F3] border-b border-slate-200 text-[10.5px] font-bold text-[#7A5A0B] uppercase">
              <tr>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-3">Product</th>
                <th className="py-3 px-3">Actor &amp; Role</th>
                <th className="py-3 px-3">Audit Details</th>
                <th className="py-3 px-4">Server Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 px-6 text-center text-slate-500">
                    No loan configuration audit entries recorded yet.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/60">
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          log.action === 'REJECTED_UNAUTHORIZED_ACCESS'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-slate-100 text-[#0B1F3A] border-slate-200'
                        }`}
                      >
                        {log.action}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-bold">{log.product}</td>
                    <td className="py-3 px-3">
                      <strong className="block">{log.actorLabel}</strong>
                      <span className="text-[10.5px] text-slate-500 uppercase">{log.actorRole}</span>
                    </td>
                    <td className="py-3 px-3 text-slate-700">{log.details}</td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-500">{log.serverTimestampIso}</td>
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

export default LoanConfigAuditLogsPage;
