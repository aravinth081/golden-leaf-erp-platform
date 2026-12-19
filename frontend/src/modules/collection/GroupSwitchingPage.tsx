import React, { useMemo, useState } from 'react';
import { ArrowRightLeft, Search, Save, Users, CheckCircle2 } from 'lucide-react';
import { BranchSwitchPill } from '../../components/layout/BranchSwitchPill';
import { useUIStore } from '../../store';
import {
  getBranchCollectionGroups,
  getMonitoredCustomers,
  type MonitoredCustomer,
} from '../../services/monitoringDataService';

export const GroupSwitchingPage: React.FC = () => {
  const selectedBranchId = useUIStore((s) => s.selectedBranchId);
  const addToast = useUIStore((s) => s.addToast);

  const branchFilter = selectedBranchId && selectedBranchId !== 'all' ? selectedBranchId : null;

  const [rev, setRev] = useState(0);
  const [sourceGroupId, setSourceGroupId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingCustomer, setEditingCustomer] = useState<MonitoredCustomer | null>(null);

  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editHouseName, setEditHouseName] = useState('');
  const [targetGroupId, setTargetGroupId] = useState('');

  const groups = useMemo(() => getBranchCollectionGroups(branchFilter), [branchFilter, rev]);
  const customers = useMemo(() => getMonitoredCustomers(branchFilter), [branchFilter, rev]);

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return customers.filter((c) => {
      if (sourceGroupId !== 'all') {
        const gId = (c.groupId || '').toLowerCase();
        const gName = (c.groupName || '').toLowerCase();
        const sel = sourceGroupId.toLowerCase();
        if (gId !== sel && !gName.includes(sel)) return false;
      }
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q) ||
        (c.groupName || '').toLowerCase().includes(q)
      );
    });
  }, [customers, sourceGroupId, searchQuery]);

  const startEditAndSwitch = (cust: MonitoredCustomer) => {
    setEditingCustomer(cust);
    setEditName(cust.name || '');
    setEditPhone(cust.phone || '');
    setEditHouseName(cust.centerName || cust.groupName || '');
    setTargetGroupId(cust.groupId || groups[0]?.id || '');
  };

  const handleSaveSwitch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCustomer) return;

    const chosenGroup = groups.find((g) => g.id === targetGroupId);
    const newGroupName = chosenGroup ? `${chosenGroup.id} (${chosenGroup.name})` : targetGroupId;

    try {
      const raw = localStorage.getItem('glf_monitored_customers_master');
      const list: any[] = raw ? JSON.parse(raw) : [];
      const idx = list.findIndex((c) => c.id === editingCustomer.id);
      const updatedRecord = {
        ...(idx >= 0 ? list[idx] : editingCustomer),
        name: editName.trim() || editingCustomer.name,
        phone: editPhone.trim() || editingCustomer.phone,
        centerName: editHouseName.trim() || chosenGroup?.name || editingCustomer.centerName,
        groupId: chosenGroup?.id || targetGroupId,
        groupName: newGroupName,
      };
      if (idx >= 0) {
        list[idx] = updatedRecord;
      } else {
        list.push(updatedRecord);
      }
      localStorage.setItem('glf_monitored_customers_master', JSON.stringify(list));
      window.dispatchEvent(new Event('glf-customers-updated'));
      setRev((n) => n + 1);
      setEditingCustomer(null);
      addToast({
        type: 'success',
        title: 'Group Switched & Details Saved',
        message: `${updatedRecord.name} moved to ${newGroupName}.`,
      });
    } catch {
      addToast({
        type: 'error',
        title: 'Update Failed',
        message: 'Could not save group switch changes.',
      });
    }
  };

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#0B1F3A] font-display flex items-center gap-2">
            <ArrowRightLeft size={22} className="text-[#D4AF37]" />
            <span>Group Switching</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Switch members between groups and manually edit member &amp; house details
          </p>
        </div>
        <BranchSwitchPill allowAllForAdmin />
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-col sm:flex-row gap-3">
        <select
          value={sourceGroupId}
          onChange={(e) => setSourceGroupId(e.target.value)}
          className="px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37]"
        >
          <option value="all">All Groups ({groups.length})</option>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.id} — {g.name}
            </option>
          ))}
        </select>

        <div className="flex-1 flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50">
          <Search size={15} className="text-slate-400 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search member name, ID, phone, or group..."
            className="w-full text-xs text-[#0B1F3A] bg-transparent focus:outline-none"
          />
        </div>
      </div>

      {/* Edit & Switch Panel */}
      {editingCustomer && (
        <form
          onSubmit={handleSaveSwitch}
          className="bg-white rounded-2xl border-2 border-[#D4AF37] p-5 shadow-md space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0B1F3A] uppercase tracking-wider flex items-center gap-2">
              <CheckCircle2 size={16} className="text-emerald-600" />
              <span>Edit Member &amp; Switch Group — {editingCustomer.id}</span>
            </h2>
            <button
              type="button"
              onClick={() => setEditingCustomer(null)}
              className="text-xs font-bold text-slate-500 hover:text-red-600 cursor-pointer"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                Member Name
              </label>
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-[#0B1F3A]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                Mobile Number
              </label>
              <input
                type="text"
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-[#0B1F3A]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                House / Center Name
              </label>
              <input
                type="text"
                value={editHouseName}
                onChange={(e) => setEditHouseName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-[#0B1F3A]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                Target Group (Switch To)
              </label>
              <select
                value={targetGroupId}
                onChange={(e) => setTargetGroupId(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-[#0B1F3A] bg-amber-50/40"
              >
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.id} — {g.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#162D4A] text-white text-xs font-bold cursor-pointer shadow-sm"
            >
              <Save size={14} className="text-[#D4AF37]" />
              <span>Save Details &amp; Switch Group</span>
            </button>
          </div>
        </form>
      )}

      {/* Members Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 bg-[#0B1F3A] text-white flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider flex items-center gap-2">
            <Users size={15} className="text-[#D4AF37]" />
            <span>Branch Members ({filteredCustomers.length})</span>
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse min-w-[760px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[11px]">
                <th className="py-3 px-4">Member</th>
                <th className="py-3 px-4">Phone</th>
                <th className="py-3 px-4">Current Group</th>
                <th className="py-3 px-4">House / Center</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredCustomers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    No members found.
                  </td>
                </tr>
              ) : (
                filteredCustomers.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-bold text-[#0B1F3A]">{c.name}</div>
                      <div className="text-[11px] text-slate-400 font-mono">{c.id}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600">{c.phone || '—'}</td>
                    <td className="py-3 px-4 font-semibold text-[#0B1F3A]">{c.groupName || c.groupId || '—'}</td>
                    <td className="py-3 px-4 text-slate-600">{c.centerName || '—'}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => startEditAndSwitch(c)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B1F3A] hover:bg-[#162D4A] text-white text-[11px] font-bold cursor-pointer"
                      >
                        <ArrowRightLeft size={12} className="text-[#D4AF37]" />
                        <span>Edit &amp; Switch</span>
                      </button>
                    </td>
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

export default GroupSwitchingPage;
