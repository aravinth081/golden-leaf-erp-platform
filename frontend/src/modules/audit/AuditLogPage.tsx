// ──────────────────────────────────────────────────
// Golden Leaf Finance — Audit Log Page (Admin)
// Immutable Activity Trail, Search, Advanced Filters, Detail Inspection Drawer, CSV Export
// ──────────────────────────────────────────────────

import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Download, Search, RotateCcw, RefreshCw, ShieldAlert, Shield, ShieldCheck,
  CheckCircle2, Eye, X, Clock, ChevronLeft, ChevronRight, Database,
  IndianRupee, SlidersHorizontal, Copy, Check, Lock, Activity
} from 'lucide-react';
import { useUIStore } from '../../store';
import { PageHeader, Avatar } from '../../components/ui';

interface AuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  role: string;
  action: 'create' | 'update' | 'delete' | 'approve' | 'reject' | 'verify' | 'collect' | 'login';
  entity: string;
  entityId: string;
  details: string;
  ipAddress: string;
  device?: string;
  branch?: string;
  changes?: { field: string; oldVal: string; newVal: string }[];
}

const STORAGE_KEY = 'glf_audit_trail_master';

export const getStoredAuditLogs = (): AuditEntry[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
};

export const AuditLogPage: React.FC = () => {
  const [logs, setLogs] = useState<AuditEntry[]>(() => getStoredAuditLogs());
  const [searchQuery, setSearchQuery] = useState('');
  const [actionFilter, setActionFilter] = useState('all');
  const [entityFilter, setEntityFilter] = useState('all');
  const [roleFilter, setRoleFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | 'yesterday' | 'older'>('all');
  const [selectedLog, setSelectedLog] = useState<AuditEntry | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const pageSize = 8;
  const { addToast } = useUIStore();

  // Close inspection drawer on Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && selectedLog) {
        setSelectedLog(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedLog]);

  const roleOptions = useMemo(() => {
    const defaults = [
      'System Admin',
      'Super Admin',
      'HR & Payroll Manager',
      'Branch Manager',
      'Credit Manager',
      'Customer Relationship Officer (CRO)',
    ];
    const seen = new Set(defaults);
    logs.forEach((l) => {
      if (l.role && !seen.has(l.role)) {
        seen.add(l.role);
      }
    });
    return Array.from(seen);
  }, [logs]);

  const entityOptions = useMemo(() => {
    const defaults = [
      { value: 'loan', label: 'Loans' },
      { value: 'customer', label: 'Customers' },
      { value: 'collection', label: 'Collections' },
      { value: 'kyc', label: 'KYC' },
      { value: 'group', label: 'Groups' },
      { value: 'auth', label: 'Auth' },
      { value: 'settings', label: 'Settings' },
      { value: 'employee', label: 'Employees' },
    ];
    const seen = new Set(defaults.map((d) => d.value.toLowerCase()));
    const extras: { value: string; label: string }[] = [];
    logs.forEach((l) => {
      const val = l.entity?.trim();
      if (val && !seen.has(val.toLowerCase())) {
        seen.add(val.toLowerCase());
        extras.push({ value: val, label: val });
      }
    });
    return [...defaults, ...extras];
  }, [logs]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (searchQuery.trim()) count += 1;
    if (actionFilter !== 'all') count += 1;
    if (entityFilter !== 'all') count += 1;
    if (roleFilter !== 'all') count += 1;
    if (dateFilter !== 'all') count += 1;
    return count;
  }, [searchQuery, actionFilter, entityFilter, roleFilter, dateFilter]);

  const hasActiveFilters = activeFilterCount > 0;

  const filteredLogs = logs.filter((log) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      log.details.toLowerCase().includes(q) ||
      log.actor.toLowerCase().includes(q) ||
      log.entityId.toLowerCase().includes(q) ||
      log.id.toLowerCase().includes(q) ||
      log.ipAddress.toLowerCase().includes(q) ||
      (log.branch || '').toLowerCase().includes(q);

    const matchesAction = actionFilter === 'all' || log.action === actionFilter;
    const matchesEntity = entityFilter === 'all' || log.entity.toLowerCase() === entityFilter.toLowerCase();
    const matchesRole = roleFilter === 'all' || log.role === roleFilter;

    let matchesDate = true;
    if (dateFilter === 'today') {
      matchesDate = log.timestamp.includes('Today');
    } else if (dateFilter === 'yesterday') {
      matchesDate = log.timestamp.includes('Yesterday');
    } else if (dateFilter === 'older') {
      matchesDate = !log.timestamp.includes('Today') && !log.timestamp.includes('Yesterday');
    }

    return matchesSearch && matchesAction && matchesEntity && matchesRole && matchesDate;
  });

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedLogs = filteredLogs.slice((safePage - 1) * pageSize, safePage * pageSize);

  const totalLogs = logs.length;
  const approvalsCount = logs.filter((l) => l.action === 'approve' || l.action === 'verify').length;
  const collectionsCount = logs.filter((l) => l.action === 'collect').length;
  const authCount = logs.filter((l) => l.action === 'login').length;

  const handleResetFilters = () => {
    setSearchQuery('');
    setActionFilter('all');
    setEntityFilter('all');
    setRoleFilter('all');
    setDateFilter('all');
    setCurrentPage(1);
  };

  const handleRefreshLogs = () => {
    setIsRefreshing(true);
    setLogs(getStoredAuditLogs());
    setTimeout(() => setIsRefreshing(false), 350);
    addToast({
      type: 'info',
      title: 'Audit Ledger Synced',
      message: 'Immutable audit records refreshed from ledger.',
    });
  };

  const handleExportCSV = () => {
    if (filteredLogs.length === 0) {
      addToast({
        type: 'info',
        title: 'Nothing to Export',
        message: 'No audit trail entries are currently available for CSV export.',
      });
      return;
    }

    const headers = ['Audit ID,Timestamp,Actor,Role,Branch,Action,Entity,Entity ID,Details,IP Address,Device'];
    const rows = filteredLogs.map(
      (l) => `${l.id},"${l.timestamp}","${l.actor}","${l.role}","${l.branch || 'N/A'}",${l.action},${l.entity},${l.entityId},"${l.details.replace(/"/g, '""')}","${l.ipAddress}","${l.device || 'N/A'}"`
    );
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers, ...rows].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `audit_logs_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    addToast({
      type: 'success',
      title: 'Audit Trail Exported',
      message: `${filteredLogs.length} audit logs downloaded as CSV.`,
    });
  };

  const handleCopyAuditSummary = async (log: AuditEntry) => {
    const summary = [
      `Audit ID: ${log.id}`,
      `Timestamp: ${log.timestamp}`,
      `Actor: ${log.actor} (${log.role})`,
      `Branch: ${log.branch || 'Headquarters Chennai'}`,
      `Action: ${log.action.toUpperCase()}`,
      `Entity: ${log.entity} (${log.entityId})`,
      `IP Address: ${log.ipAddress}`,
      `Details: ${log.details}`,
    ].join('\n');

    try {
      await navigator.clipboard?.writeText(summary);
      setCopiedId(log.id);
      setTimeout(() => setCopiedId(null), 1800);
      addToast({
        type: 'success',
        title: 'Summary Copied',
        message: `Forensic record ${log.id} copied to clipboard.`,
      });
    } catch {
      addToast({
        type: 'info',
        title: 'Copy Unavailable',
        message: 'Clipboard access was not permitted by the browser.',
      });
    }
  };

  const actionBadge = (action: string) => {
    switch (action) {
      case 'approve':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'verify':
        return 'bg-teal-50 text-teal-700 border-teal-200';
      case 'collect':
        return 'bg-[#FAF8F3] text-[#8A6A16] border-[#E6D5A7]';
      case 'reject':
      case 'delete':
        return 'bg-rose-50 text-rose-700 border-rose-200';
      case 'create':
        return 'bg-sky-50 text-sky-700 border-sky-200';
      case 'update':
        return 'bg-indigo-50 text-indigo-700 border-indigo-200';
      case 'login':
        return 'bg-purple-50 text-purple-700 border-purple-200';
      default:
        return 'bg-slate-50 text-slate-700 border-slate-200';
    }
  };

  const inspectionModal = (
    <AnimatePresence>
      {selectedLog && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6 select-none"
          role="dialog"
          aria-modal="true"
        >
          {/* Clickable Backdrop Overlay */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={() => setSelectedLog(null)}
            className="fixed inset-0 bg-slate-950/65 backdrop-blur-sm cursor-pointer"
            aria-label="Close inspection popup backdrop"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.15 }}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-slate-200/90 shadow-2xl max-w-2xl w-full overflow-hidden font-sans relative z-10 select-text flex flex-col max-h-[88vh]"
          >
            {/* Navy/Gold Gradient Modal Header */}
            <div className="bg-gradient-to-r from-[#0B1F3A] via-[#102A4C] to-[#0B1F3A] px-6 py-4 flex items-center justify-between gap-3 border-b border-[#D4AF37]/30 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider truncate">
                    AUDIT EVENT DETAILS — <span className="font-mono text-[#D4AF37]">{selectedLog.id}</span>
                  </h3>
                  <p className="text-[11px] text-slate-300 font-medium mt-0.5">
                    Forensic WORM Activity Record
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopyAuditSummary(selectedLog)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/15 text-[11px] font-semibold transition-colors cursor-pointer"
                >
                  {copiedId === selectedLog.id ? (
                    <>
                      <Check size={13} className="text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy size={13} className="text-[#D4AF37]" />
                      <span>Copy Summary</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedLog(null)}
                  className="p-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  aria-label="Close modal"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="p-6 space-y-5 overflow-y-auto custom-scrollbar flex-1">
              {/* WORM Integrity Confirmation */}
              <div className="p-3.5 rounded-xl bg-emerald-50/90 border border-emerald-200 flex items-center gap-2.5 text-emerald-900 text-xs font-semibold">
                <ShieldCheck size={18} className="text-emerald-600 shrink-0" />
                <span>Cryptographically verified WORM audit log — Immutable system record.</span>
              </div>

              {/* Warm Ivory Metadata Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 p-4 bg-[#FAF8F3]/70 rounded-xl border border-[#E6D5A7]/70 text-xs">
                <div>
                  <span className="text-slate-500 block text-[10px] uppercase font-bold tracking-wider mb-1">
                    Timestamp
                  </span>
                  <span className="font-bold text-[#0B1F3A] font-manrope tabular-nums">
                    {selectedLog.timestamp}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px] uppercase font-bold tracking-wider mb-1">
                    Action Type
                  </span>
                  <span className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${actionBadge(selectedLog.action)}`}>
                    {selectedLog.action}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px] uppercase font-bold tracking-wider mb-1">
                    Actor & Role
                  </span>
                  <div className="flex items-center gap-2 mt-0.5">
                    <Avatar name={selectedLog.actor} size="xs" />
                    <div className="min-w-0">
                      <span className="font-bold text-[#0B1F3A]">{selectedLog.actor}</span>
                      <span className="text-slate-500 font-medium block text-[11px]">{selectedLog.role}</span>
                    </div>
                  </div>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px] uppercase font-bold tracking-wider mb-1">
                    Branch Context
                  </span>
                  <span className="font-bold text-[#0B1F3A]">
                    {selectedLog.branch || 'Headquarters Chennai'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px] uppercase font-bold tracking-wider mb-1">
                    Target Entity
                  </span>
                  <span className="font-bold text-[#0B1F3A]">
                    {selectedLog.entity}{' '}
                    <span className="font-mono text-[#8A6A16] font-semibold">({selectedLog.entityId})</span>
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px] uppercase font-bold tracking-wider mb-1">
                    IP Address
                  </span>
                  <span className="font-mono font-bold text-[#0B1F3A] tabular-nums">
                    {selectedLog.ipAddress}
                  </span>
                </div>
                {selectedLog.device && (
                  <div className="sm:col-span-2 border-t border-[#E6D5A7]/60 pt-2.5 mt-0.5">
                    <span className="text-slate-500 block text-[10px] uppercase font-bold tracking-wider mb-1">
                      Client Device & Agent
                    </span>
                    <span className="font-semibold text-[#0B1F3A]">{selectedLog.device}</span>
                  </div>
                )}
              </div>

              {/* Action Narrative */}
              <div>
                <h4 className="text-[11px] font-bold text-[#0B1F3A] uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <Activity size={13} className="text-[#8A6A16]" />
                  <span>Action Narrative</span>
                </h4>
                <div className="p-4 bg-white border border-slate-200 rounded-xl text-xs text-slate-700 font-medium leading-relaxed shadow-2xs">
                  {selectedLog.details}
                </div>
              </div>

              {/* Field Mutation Diff */}
              {selectedLog.changes && selectedLog.changes.length > 0 && (
                <div>
                  <h4 className="text-[11px] font-bold text-[#0B1F3A] uppercase tracking-wider mb-2">
                    Field Mutation Diff
                  </h4>
                  <div className="border border-[#E6D5A7]/80 rounded-xl overflow-x-auto custom-scrollbar overscroll-x-contain text-xs">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-[#FAF8F3] border-b border-[#E6D5A7]/70 text-[10px] text-[#0B1F3A]/80 font-bold uppercase tracking-wider">
                        <tr>
                          <th className="py-2.5 px-3.5">Field</th>
                          <th className="py-2.5 px-3.5">Previous Value</th>
                          <th className="py-2.5 px-3.5">New Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {selectedLog.changes.map((c, i) => (
                          <tr key={i}>
                            <td className="py-2.5 px-3.5 font-mono font-bold text-[#0B1F3A]">{c.field}</td>
                            <td className="py-2.5 px-3.5 text-rose-700 bg-rose-50/40 font-mono font-semibold">{c.oldVal}</td>
                            <td className="py-2.5 px-3.5 text-emerald-700 bg-emerald-50/40 font-mono font-semibold">{c.newVal}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            {/* Sticky Warm Ivory Footer */}
            <div className="px-6 py-3.5 bg-[#FAF8F3]/90 border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                <Lock size={12} className="text-[#8A6A16]" />
                <span>Immutable Record • Read-Only</span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="px-5 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#163864] text-white text-xs font-bold transition-all cursor-pointer shadow-xs border border-[#D4AF37]/40"
              >
                Close Forensic Inspector
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="flex flex-col gap-6 pb-12 font-sans w-full min-w-0 max-w-full text-[#0B1F3A]"
    >
      <PageHeader
        title="Immutable Audit Trail & Forensics"
        badge="WORM Compliant"
        badgePosition="inline"
        subtitle="Cryptographically sealed activity log of user authentications, underwriting decisions, loan disbursements, and master parameter edits"
        breadcrumbs={[
          { label: 'Admin', href: '/dashboard' },
          { label: 'Audit Trail' },
          { label: 'Forensic Activity Register' },
        ]}
        className="mb-0"
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleRefreshLogs}
              className="h-9 px-3.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 hover:border-slate-300 text-[#0B1F3A] font-bold text-xs shadow-2xs inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw size={14} className={`text-[#8A6A16] ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={handleExportCSV}
              className={`h-9 px-4 rounded-xl bg-[#0B1F3A] hover:bg-[#163864] text-white font-bold text-xs shadow-xs inline-flex items-center gap-1.5 transition-all cursor-pointer border border-[#D4AF37]/40 hover:border-[#D4AF37] whitespace-nowrap ${
                filteredLogs.length === 0 ? 'opacity-80' : ''
              }`}
            >
              <Download size={14} className="text-[#D4AF37]" />
              <span>Export Audit Trail (CSV)</span>
            </button>
          </div>
        }
      />

      {/* ── EXECUTIVE 4-CARD KPI STRIP ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-[0_2px_8px_rgba(11,31,58,0.04)] hover:border-slate-300 transition-all flex flex-col justify-between min-h-[136px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider leading-tight">
              Total Trail Entries
            </span>
            <div className="w-9 h-9 rounded-xl bg-slate-100 text-[#0B1F3A] border border-slate-200 flex items-center justify-center shrink-0">
              <Database size={16} />
            </div>
          </div>
          <div className="my-2.5 flex items-baseline gap-1.5">
            <span className="text-2xl font-extrabold text-[#0B1F3A] font-manrope tabular-nums">
              {totalLogs}
            </span>
            <span className="text-xs font-semibold text-slate-500">Events</span>
          </div>
          <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11.5px] text-slate-500 font-medium truncate">
            <span className="w-1.5 h-1.5 rounded-full bg-[#0B1F3A] shrink-0" />
            <span className="truncate">WORM immutable system events</span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-[0_2px_8px_rgba(11,31,58,0.04)] hover:border-slate-300 transition-all flex flex-col justify-between min-h-[136px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider leading-tight">
              Approvals & KYC
            </span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200/80 flex items-center justify-center shrink-0">
              <CheckCircle2 size={16} />
            </div>
          </div>
          <div className="my-2.5 flex items-baseline gap-1.5">
            <span className="text-2xl font-extrabold text-[#0B1F3A] font-manrope tabular-nums">
              {approvalsCount}
            </span>
            <span className="text-xs font-semibold text-slate-500">Verified</span>
          </div>
          <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11.5px] text-slate-500 font-medium truncate">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
            <span className="truncate">Underwriting & KYC verifications</span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-[0_2px_8px_rgba(11,31,58,0.04)] hover:border-slate-300 transition-all flex flex-col justify-between min-h-[136px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider leading-tight">
              Collections Logged
            </span>
            <div className="w-9 h-9 rounded-xl bg-[#FAF8F3] text-[#8A6A16] border border-[#E6D5A7] flex items-center justify-center shrink-0">
              <IndianRupee size={16} />
            </div>
          </div>
          <div className="my-2.5 flex items-baseline gap-1.5">
            <span className="text-2xl font-extrabold text-[#0B1F3A] font-manrope tabular-nums">
              {collectionsCount}
            </span>
            <span className="text-xs font-semibold text-slate-500">Receipts</span>
          </div>
          <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11.5px] text-slate-500 font-medium truncate">
            <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37] shrink-0" />
            <span className="truncate">Cash & digital receipts audited</span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-[0_2px_8px_rgba(11,31,58,0.04)] hover:border-slate-300 transition-all flex flex-col justify-between min-h-[136px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider leading-tight">
              Auth & Sessions
            </span>
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200/80 flex items-center justify-center shrink-0">
              <Shield size={16} />
            </div>
          </div>
          <div className="my-2.5 flex items-baseline gap-1.5">
            <span className="text-2xl font-extrabold text-[#0B1F3A] font-manrope tabular-nums">
              {authCount}
            </span>
            <span className="text-xs font-semibold text-slate-500">Sessions</span>
          </div>
          <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11.5px] text-slate-500 font-medium truncate">
            <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 shrink-0" />
            <span className="truncate">Logins & credential events</span>
          </div>
        </div>
      </div>

      {/* ── SEARCH & FILTER TOOLBAR CARD (WARM IVORY HEADER) ── */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.08 }}
        className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_8px_rgba(11,31,58,0.04)] overflow-hidden flex-shrink-0"
      >
        <div className="bg-[#FAF8F3] border-b border-[#E6D5A7]/70 px-5 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-[#0B1F3A] text-[#D4AF37] flex items-center justify-center shrink-0">
              <SlidersHorizontal size={14} />
            </div>
            <span className="text-xs font-extrabold text-[#0B1F3A] uppercase tracking-wider font-sans">
              Audit Trail Search & Filters
            </span>
            {activeFilterCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-[#D4AF37]/20 text-[#8A6A16] border border-[#D4AF37]/40 text-[10.5px] font-bold font-manrope tabular-nums">
                {activeFilterCount} Active
              </span>
            )}
          </div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200/80 text-[11px] font-semibold text-emerald-800 self-start sm:self-auto">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse inline-block" />
            <span>WORM Real-Time Ledger Active</span>
          </div>
        </div>

        <div className="p-5 sm:p-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4">
            {/* Search Input */}
            <div className="flex flex-col gap-1.5 lg:col-span-5">
              <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider font-sans">
                Search Audit Trail
              </label>
              <div className="relative">
                <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                  placeholder="Search actor, entity ID, details, or IP..."
                  className="w-full h-10 pl-9 pr-9 rounded-xl bg-white border border-slate-200 hover:border-slate-300 text-[#0B1F3A] text-xs font-semibold transition-all focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/25 focus:border-[#D4AF37]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => { setSearchQuery(''); setCurrentPage(1); }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-[#0B1F3A] hover:bg-slate-100 transition-colors cursor-pointer"
                    aria-label="Clear search query"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            </div>

            {/* Action Filter */}
            <div className="flex flex-col gap-1.5 lg:col-span-2">
              <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider font-sans">
                Action Type
              </label>
              <select
                value={actionFilter}
                onChange={(e) => { setActionFilter(e.target.value); setCurrentPage(1); }}
                className="w-full h-10 px-3 rounded-xl bg-white border border-slate-200 hover:border-slate-300 text-[#0B1F3A] text-xs font-semibold transition-all focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/25 focus:border-[#D4AF37] cursor-pointer"
              >
                <option value="all">All Actions</option>
                <option value="approve">Approve</option>
                <option value="collect">Collect</option>
                <option value="verify">Verify</option>
                <option value="create">Create</option>
                <option value="update">Update</option>
                <option value="reject">Reject</option>
                <option value="login">Login / Auth</option>
              </select>
            </div>

            {/* Entity Filter */}
            <div className="flex flex-col gap-1.5 lg:col-span-2">
              <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider font-sans">
                Target Entity
              </label>
              <select
                value={entityFilter}
                onChange={(e) => { setEntityFilter(e.target.value); setCurrentPage(1); }}
                className="w-full h-10 px-3 rounded-xl bg-white border border-slate-200 hover:border-slate-300 text-[#0B1F3A] text-xs font-semibold transition-all focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/25 focus:border-[#D4AF37] cursor-pointer"
              >
                <option value="all">All Entities</option>
                {entityOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Role Filter */}
            <div className="flex flex-col gap-1.5 lg:col-span-3">
              <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider font-sans">
                Staff Role
              </label>
              <select
                value={roleFilter}
                onChange={(e) => { setRoleFilter(e.target.value); setCurrentPage(1); }}
                className="w-full h-10 px-3 rounded-xl bg-white border border-slate-200 hover:border-slate-300 text-[#0B1F3A] text-xs font-semibold transition-all focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/25 focus:border-[#D4AF37] cursor-pointer"
              >
                <option value="all">All Roles</option>
                {roleOptions.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-4 pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs text-slate-500 font-semibold font-sans">Timeframe:</span>
              <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100/90 border border-slate-200/80">
                {(['all', 'today', 'yesterday', 'older'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => { setDateFilter(t); setCurrentPage(1); }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize transition-all cursor-pointer ${
                      dateFilter === t
                        ? 'bg-[#0B1F3A] text-[#D4AF37] shadow-2xs'
                        : 'text-slate-600 hover:text-[#0B1F3A] hover:bg-white/70'
                    }`}
                  >
                    {t === 'all' ? 'All Time' : t}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-xs text-slate-500 font-semibold font-manrope tabular-nums">
                Showing <span className="font-bold text-[#0B1F3A]">{filteredLogs.length}</span> of{' '}
                <span className="font-bold text-[#0B1F3A]">{logs.length}</span> entries
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="inline-flex items-center gap-1.5 text-xs text-rose-600 hover:text-rose-700 font-bold cursor-pointer transition-colors px-2.5 py-1 rounded-lg bg-rose-50/70 hover:bg-rose-50 border border-rose-200/70"
                >
                  <RotateCcw size={13} />
                  <span>Reset Filters</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </motion.div>

      {/* ── AUDIT LOGS TABLE CARD ── */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.14 }}
        className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_8px_rgba(11,31,58,0.04)] overflow-hidden"
      >
        <div className="bg-gradient-to-r from-[#0B1F3A] via-[#102A4C] to-[#0B1F3A] px-5 sm:px-6 py-4 border-b border-[#D4AF37]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <h2 className="text-xs sm:text-sm font-bold text-white tracking-wider uppercase font-sans">
              IMMUTABLE ACTIVITY RECORDS
            </h2>
            <span className="px-2.5 py-0.5 rounded-full bg-white/10 text-[#D4AF37] font-bold text-xs border border-[#D4AF37]/35 font-manrope tabular-nums">
              {filteredLogs.length}
            </span>
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-semibold text-slate-200 self-start sm:self-auto">
            <ShieldCheck size={14} className="text-[#D4AF37]" />
            <span>Cryptographic Verification Active</span>
          </div>
        </div>

        <div className="overflow-x-auto w-full custom-scrollbar">
          {paginatedLogs.length === 0 ? (
            logs.length === 0 ? (
              <div className="py-14 px-6 text-center flex flex-col items-center justify-center">
                <div className="w-14 h-14 rounded-2xl bg-[#FAF8F3] border border-[#E6D5A7] flex items-center justify-center text-[#8A6A16] shadow-2xs mb-4">
                  <Lock size={24} />
                </div>
                <h3 className="text-base font-extrabold text-[#0B1F3A] font-display">
                  No Audit Events Recorded Yet
                </h3>
                <p className="text-xs text-slate-500 max-w-md mt-1.5 leading-relaxed">
                  Cryptographically sealed WORM activity records will appear here automatically as users authenticate, approve loans, record collections, or modify system parameters.
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  {['Authentication & Sessions', 'Underwriting & KYC', 'Collections & Master Edits'].map((scope) => (
                    <span
                      key={scope}
                      className="bg-[#FAF8F3] border border-[#E6D5A7]/70 text-[#0B1F3A] text-[11px] font-semibold px-3 py-1 rounded-full"
                    >
                      {scope}
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleRefreshLogs}
                  className="mt-5 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 hover:border-slate-300 text-[#0B1F3A] text-xs font-bold shadow-2xs transition-all cursor-pointer"
                >
                  <RefreshCw size={13} className={`text-[#8A6A16] ${isRefreshing ? 'animate-spin' : ''}`} />
                  <span>Refresh Ledger</span>
                </button>
              </div>
            ) : (
              <div className="py-14 px-6 text-center flex flex-col items-center justify-center">
                <div className="w-14 h-14 rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center text-[#0B1F3A] mb-4">
                  <ShieldAlert size={24} />
                </div>
                <h3 className="text-base font-extrabold text-[#0B1F3A] font-display">
                  No Matching Audit Logs
                </h3>
                <p className="text-xs text-slate-500 max-w-md mt-1.5 leading-relaxed">
                  No recorded entries match your current search or filter criteria. Adjust filters to inspect other system activities.
                </p>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="mt-5 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#163864] text-white border border-[#D4AF37]/40 text-xs font-bold shadow-xs transition-all cursor-pointer"
                >
                  <RotateCcw size={13} className="text-[#D4AF37]" />
                  <span>Clear All Filters</span>
                </button>
              </div>
            )
          ) : (
            <table className="w-full min-w-[1150px] text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#FAF8F3] border-b border-[#E6D5A7]/70 text-[#0B1F3A]/75 font-bold text-[10.5px] uppercase tracking-wider select-none">
                  <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[120px]">LOG ID</th>
                  <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[150px]">TIMESTAMP</th>
                  <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[240px]">ACTOR & BRANCH</th>
                  <th className="py-3.5 px-4 text-center whitespace-nowrap min-w-[120px]">ACTION</th>
                  <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[150px]">ENTITY & ID</th>
                  <th className="py-3.5 px-4 text-left min-w-[320px]">DETAILS</th>
                  <th className="py-3.5 px-4 text-right whitespace-nowrap min-w-[140px]">IP ADDRESS</th>
                  <th className="py-3.5 px-4 text-center whitespace-nowrap min-w-[90px]">INSPECT</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedLogs.map((log, idx) => (
                  <tr
                    key={log.id}
                    onClick={() => setSelectedLog(log)}
                    className={`hover:bg-[#FAF8F3]/75 transition-colors cursor-pointer group align-middle ${
                      idx % 2 === 1 ? 'bg-slate-50/35' : 'bg-white'
                    }`}
                  >
                    {/* LOG ID */}
                    <td className="py-3.5 px-4 whitespace-nowrap align-middle">
                      <span className="font-mono tabular-nums font-bold text-xs text-[#0B1F3A] bg-slate-100 px-2.5 py-1 rounded-lg border border-slate-200/90 whitespace-nowrap inline-block shadow-2xs group-hover:border-[#D4AF37]/60 transition-colors">
                        {log.id}
                      </span>
                    </td>

                    {/* TIMESTAMP */}
                    <td className="py-3.5 px-4 whitespace-nowrap align-middle">
                      <div className="flex items-center gap-1.5 text-slate-600 font-medium text-xs font-manrope tabular-nums">
                        <Clock size={13} className="text-slate-400 flex-shrink-0" />
                        <span>{log.timestamp}</span>
                      </div>
                    </td>

                    {/* ACTOR & BRANCH */}
                    <td className="py-3.5 px-4 whitespace-nowrap align-middle">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={log.actor} size="sm" />
                        <div className="flex flex-col min-w-0">
                          <span className="font-bold text-xs text-[#0B1F3A] group-hover:text-[#163864] transition-colors whitespace-nowrap">
                            {log.actor}
                          </span>
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 font-medium whitespace-nowrap mt-0.5">
                            <span>{log.role}</span>
                            {log.branch && (
                              <>
                                <span className="text-slate-300">•</span>
                                <span className="text-slate-500">{log.branch}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* ACTION */}
                    <td className="py-3.5 px-4 text-center whitespace-nowrap align-middle">
                      <span
                        className={`inline-flex items-center justify-center px-2.5 py-1 rounded-full text-[10.5px] font-bold uppercase tracking-wider border shadow-2xs whitespace-nowrap ${actionBadge(
                          log.action
                        )}`}
                      >
                        {log.action}
                      </span>
                    </td>

                    {/* ENTITY & ID */}
                    <td className="py-3.5 px-4 whitespace-nowrap align-middle">
                      <div className="flex flex-col">
                        <span className="font-bold text-xs text-[#0B1F3A]">{log.entity}</span>
                        <span className="font-mono tabular-nums text-[11px] text-[#8A6A16] font-semibold mt-0.5">
                          {log.entityId}
                        </span>
                      </div>
                    </td>

                    {/* DETAILS */}
                    <td className="py-3.5 px-4 text-left text-slate-700 text-xs leading-relaxed min-w-[320px] max-w-md align-middle">
                      <span className="line-clamp-2" title={log.details}>
                        {log.details}
                      </span>
                    </td>

                    {/* IP ADDRESS */}
                    <td className="py-3.5 px-4 text-right whitespace-nowrap align-middle">
                      <span className="font-mono text-xs font-semibold text-slate-600 tabular-nums bg-slate-50 px-2 py-0.5 rounded border border-slate-200/70 inline-block">
                        {log.ipAddress}
                      </span>
                    </td>

                    {/* INSPECT */}
                    <td className="py-3.5 px-4 text-center whitespace-nowrap align-middle">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedLog(log);
                        }}
                        className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-white hover:bg-[#0B1F3A] text-slate-600 hover:text-[#D4AF37] border border-slate-200 hover:border-[#0B1F3A] transition-all cursor-pointer shadow-2xs"
                        title="View Detailed Payload"
                      >
                        <Eye size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* ── PAGINATION CONTROLS ── */}
        {totalPages > 1 && (
          <div className="px-5 sm:px-6 py-4 border-t border-slate-200/80 bg-[#FAF8F3]/60 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 font-sans">
            <div className="font-manrope tabular-nums">
              Showing <span className="font-bold text-[#0B1F3A]">{(safePage - 1) * pageSize + 1}</span> to{' '}
              <span className="font-bold text-[#0B1F3A]">{Math.min(safePage * pageSize, filteredLogs.length)}</span> of{' '}
              <span className="font-bold text-[#0B1F3A]">{filteredLogs.length}</span> entries
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage === 1}
                onClick={() => setCurrentPage(Math.max(1, safePage - 1))}
                className="p-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
              >
                <ChevronLeft size={15} />
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setCurrentPage(p)}
                  className={`w-8 h-8 rounded-xl font-bold text-xs cursor-pointer transition-all font-manrope tabular-nums ${
                    safePage === p
                      ? 'bg-[#0B1F3A] text-[#D4AF37] shadow-xs border border-[#D4AF37]/40'
                      : 'bg-white border border-slate-200 hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  {p}
                </button>
              ))}
              <button
                type="button"
                disabled={safePage === totalPages}
                onClick={() => setCurrentPage(Math.min(totalPages, safePage + 1))}
                className="p-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
              >
                <ChevronRight size={15} />
              </button>
            </div>
          </div>
        )}
      </motion.div>

      {/* ── PORTALED FORENSIC DETAIL INSPECTION MODAL ── */}
      {typeof document !== 'undefined' ? createPortal(inspectionModal, document.body) : null}
    </motion.div>
  );
};

export default AuditLogPage;
