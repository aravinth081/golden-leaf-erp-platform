import React, { useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Search, CheckSquare, Square, Building2, Users, CheckCircle2, ChevronDown, ChevronRight } from 'lucide-react';
import { BranchSwitchPill } from '../../components/layout/BranchSwitchPill';
import { useAuthStore, useUIStore } from '../../store';
import { isDailyClosingEnabledForRole } from '../../utils/featureFlags';
import {
  getBranchCollectionGroups,
  getMonitoredCustomers,
  getMonitoredLoans,
  type MonitoredLoan,
} from '../../services/monitoringDataService';

export const TotalGroupClosingPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const rawRole = user?.customClaims?.role || (user as any)?.role;
  if (!isDailyClosingEnabledForRole(rawRole)) {
    return <Navigate to="/dashboard" replace />;
  }
  return <TotalGroupClosingPageInner />;
};

const TotalGroupClosingPageInner: React.FC = () => {
  const selectedBranchId = useUIStore((s) => s.selectedBranchId);
  const addToast = useUIStore((s) => s.addToast);

  const [searchQuery, setSearchQuery] = useState('');
  const [expandedGroup, setExpandedGroup] = useState<string | null>(null);
  const [selectedLoanIds, setSelectedLoanIds] = useState<Record<string, boolean>>({});
  const [closedLoanIds, setClosedLoanIds] = useState<Record<string, boolean>>({});

  const branchFilter = selectedBranchId && selectedBranchId !== 'all' ? selectedBranchId : null;

  const groupsWithMembers = useMemo(() => {
    const groups = getBranchCollectionGroups(branchFilter);
    const customers = getMonitoredCustomers(branchFilter);
    const loans = getMonitoredLoans(branchFilter);

    const customerById = new Map(customers.map((c) => [c.id, c]));
    const loansByGroup = new Map<string, { groupName: string; groupId: string; loans: MonitoredLoan[] }>();

    for (const g of groups) {
      loansByGroup.set(g.id.toLowerCase(), {
        groupId: g.id,
        groupName: g.name,
        loans: [],
      });
    }

    for (const loan of loans) {
      if (closedLoanIds[loan.id] || loan.status === 'Closed') continue;
      const cust = customerById.get(loan.customerId);
      const rawGroup = cust?.groupId || cust?.groupName || 'Unassigned Group';
      const matchGroup = groups.find(
        (g) =>
          g.id.toLowerCase() === rawGroup.toLowerCase() ||
          g.name.toLowerCase() === rawGroup.toLowerCase() ||
          rawGroup.toLowerCase().includes(g.id.toLowerCase())
      );
      const key = matchGroup ? matchGroup.id.toLowerCase() : rawGroup.toLowerCase();
      if (!loansByGroup.has(key)) {
        loansByGroup.set(key, {
          groupId: matchGroup?.id || rawGroup,
          groupName: matchGroup?.name || rawGroup,
          loans: [],
        });
      }
      loansByGroup.get(key)!.loans.push(loan);
    }

    const q = searchQuery.trim().toLowerCase();
    return Array.from(loansByGroup.values())
      .filter((entry) => {
        if (!q) return entry.loans.length > 0;
        const groupMatches =
          entry.groupName.toLowerCase().includes(q) || entry.groupId.toLowerCase().includes(q);
        const memberMatches = entry.loans.some(
          (l) =>
            l.customerName.toLowerCase().includes(q) ||
            l.customerId.toLowerCase().includes(q) ||
            l.id.toLowerCase().includes(q)
        );
        return (groupMatches || memberMatches) && entry.loans.length > 0;
      });
  }, [branchFilter, searchQuery, closedLoanIds]);

  const toggleLoanTick = (loanId: string) => {
    setSelectedLoanIds((prev) => ({ ...prev, [loanId]: !prev[loanId] }));
  };

  const handleCloseSelected = (groupLoans: MonitoredLoan[]) => {
    const toClose = groupLoans.filter((l) => selectedLoanIds[l.id]);
    if (toClose.length === 0) {
      addToast({
        type: 'warning',
        title: 'No Members Selected',
        message: 'Please tick at least one member to close.',
      });
      return;
    }
    const nextClosed = { ...closedLoanIds };
    const nextSelected = { ...selectedLoanIds };
    for (const l of toClose) {
      nextClosed[l.id] = true;
      delete nextSelected[l.id];
    }
    setClosedLoanIds(nextClosed);
    setSelectedLoanIds(nextSelected);
    addToast({
      type: 'success',
      title: 'Group Members Closed',
      message: `${toClose.length} member loan(s) marked as closed.`,
    });
  };

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#0B1F3A] font-display">
            Total Group Closing
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Search by House / Group Name or Member Name, tick members, and close individual or group loans
          </p>
        </div>
        <BranchSwitchPill allowAllForAdmin />
      </div>

      {/* Search Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-xs flex items-center gap-3">
        <Search size={16} className="text-slate-400 shrink-0" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search by Group / House Name or Member Name..."
          className="w-full text-sm text-[#0B1F3A] bg-transparent focus:outline-none"
        />
      </div>

      {/* Groups List */}
      <div className="space-y-3">
        {groupsWithMembers.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
            No active groups or members found for the selected branch.
          </div>
        ) : (
          groupsWithMembers.map((grp) => {
            const isOpen = expandedGroup === grp.groupId;
            const totalLoanAmt = grp.loans.reduce((s, l) => s + Number(l.principalAmount || 0), 0);
            const totalOutstanding = grp.loans.reduce((s, l) => s + Number(l.outstandingAmount || 0), 0);
            const selectedCount = grp.loans.filter((l) => selectedLoanIds[l.id]).length;

            return (
              <div
                key={grp.groupId}
                className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setExpandedGroup(isOpen ? null : grp.groupId)}
                  className="w-full px-5 py-4 flex items-center justify-between gap-3 bg-slate-50/80 hover:bg-amber-50/50 transition-colors text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {isOpen ? (
                      <ChevronDown size={16} className="text-[#0B1F3A] shrink-0" />
                    ) : (
                      <ChevronRight size={16} className="text-[#0B1F3A] shrink-0" />
                    )}
                    <span className="px-2.5 py-0.5 rounded-lg bg-[#0B1F3A] text-[#D4AF37] text-xs font-bold shrink-0">
                      {grp.groupId}
                    </span>
                    <span className="font-bold text-[#0B1F3A] text-sm truncate">
                      {grp.groupName}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-bold shrink-0">
                      <Users size={11} className="inline mr-1" />
                      {grp.loans.length} Members
                    </span>
                  </div>
                  <div className="text-xs font-bold text-slate-600 shrink-0">
                    Outstanding: ₹{totalOutstanding.toLocaleString('en-IN')}
                  </div>
                </button>

                {isOpen && (
                  <div className="p-4 space-y-3 border-t border-slate-200">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse min-w-[900px]">
                        <thead>
                          <tr className="bg-[#0B1F3A] text-white">
                            <th className="py-2.5 px-3 text-center">Tick</th>
                            <th className="py-2.5 px-3">CID</th>
                            <th className="py-2.5 px-3">Client Name</th>
                            <th className="py-2.5 px-3">Disb Date</th>
                            <th className="py-2.5 px-3 text-right">Loan Amt</th>
                            <th className="py-2.5 px-3 text-right">Outstanding</th>
                            <th className="py-2.5 px-3 text-center">Dues (Curr/Coll)</th>
                            <th className="py-2.5 px-3 text-right">Arrear</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {grp.loans.map((loan, idx) => {
                            const ticked = !!selectedLoanIds[loan.id];
                            return (
                              <tr
                                key={loan.id}
                                onClick={() => toggleLoanTick(loan.id)}
                                className={`cursor-pointer transition-colors ${
                                  ticked ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                                }`}
                              >
                                <td className="py-2.5 px-3 text-center">
                                  {ticked ? (
                                    <CheckSquare size={16} className="text-emerald-600 mx-auto" />
                                  ) : (
                                    <Square size={16} className="text-slate-400 mx-auto" />
                                  )}
                                </td>
                                <td className="py-2.5 px-3 font-mono text-slate-600">
                                  1.{idx + 1}
                                </td>
                                <td className="py-2.5 px-3 font-bold text-[#0B1F3A]">
                                  {loan.customerName}
                                </td>
                                <td className="py-2.5 px-3 text-slate-600">
                                  {loan.startDate || '—'}
                                </td>
                                <td className="py-2.5 px-3 text-right font-semibold">
                                  {Number(loan.principalAmount || 0).toLocaleString('en-IN')}
                                </td>
                                <td className="py-2.5 px-3 text-right font-bold text-[#0B1F3A]">
                                  {Number(loan.outstandingAmount || 0).toLocaleString('en-IN')}
                                </td>
                                <td className="py-2.5 px-3 text-center">
                                  {loan.weeksCompleted ? `${loan.weeksCompleted} / ${loan.tenorWeeks || 18}` : ''}
                                </td>
                                <td className="py-2.5 px-3 text-right">
                                  {Number((loan as any).overdueAmount || 0).toLocaleString('en-IN')}
                                </td>
                              </tr>
                            );
                          })}
                          <tr className="bg-slate-100 font-bold text-[#0B1F3A]">
                            <td colSpan={4} className="py-2.5 px-3 text-right">
                              GRAND TOTAL ({grp.loans.length} Clients)
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              {totalLoanAmt.toLocaleString('en-IN')}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              {totalOutstanding.toLocaleString('en-IN')}
                            </td>
                            <td colSpan={2} />
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    <div className="flex items-center justify-end gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => handleCloseSelected(grp.loans)}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer shadow-sm"
                      >
                        <CheckCircle2 size={15} />
                        <span>Close Selected Members ({selectedCount})</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default TotalGroupClosingPage;
