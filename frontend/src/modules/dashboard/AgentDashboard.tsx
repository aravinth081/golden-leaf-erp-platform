// ──────────────────────────────────────────────────
// Golden Leaf Finance — Customer Relationship Officer (CRO) Overview Dashboard
// Displays strictly relevant field metrics & daily stop schedules
// ──────────────────────────────────────────────────

import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Users, Wallet, Clock, CheckCircle2,
  Phone, Navigation, Check,
  CreditCard, X, UserPlus, FileText,
  Banknote, Calendar, ArrowRight, ShieldCheck, RotateCcw, Send
} from 'lucide-react';
import { useAuthStore, useUIStore } from '../../store';
import {
  creditManagerService,
  type CreditApplicant,
} from '../../services/creditManagerService';
import {
  fetchAttendanceCheckInsFromSupabase,
  getTodayCheckInRecord,
} from '../../services/attendanceGateService';
import {
  fetchGPSAttendanceFromSupabase,
  getAllGPSRecords,
  getTodayStr,
} from '../../services/gpsAttendanceService';
import {
  getMonitoredCollections,
  getBranchCollectionGroups,
  getMonitoredCustomers,
  getMonitoredLoans,
  refreshMonitoringDataFromCloud,
  saveMonitoredCollections,
  subscribeToLiveCollectionUpdates,
  type BranchCollectionGroup,
  type MonitoredCollection,
} from '../../services/monitoringDataService';
import {
  getCyclePerInstallmentSuffix,
  getCycleUnitLabel,
} from '../../utils/loanCycleRules';
import {
  filterCollectionsForActor,
  filterCustomersForActor,
  filterGroupsForActor,
  filterLoansForActor,
  isCroFieldOfficerRole,
} from '../../utils/croAccessScope';
import { Avatar } from '../../components/ui/Avatar';

interface FieldStop {
  id: string;
  customerId?: string;
  customer: string;
  phone: string;
  loanId: string;
  center: string;
  group: string;
  branchName?: string;
  address: string;
  amount: number;
  collectedAmount: number;
  installmentNo: string;
  status: 'pending' | 'collected';
}

const initialStops: FieldStop[] = [];

export const AgentDashboard: React.FC = () => {
  const { addToast, selectedBranchId } = useUIStore();
  const currentUser = useAuthStore((s) => s.user);
  const userBranchClaim =
    (selectedBranchId && selectedBranchId !== 'all' ? selectedBranchId : '') ||
    currentUser?.customClaims?.branchId ||
    (currentUser as any)?.branchId ||
    currentUser?.customClaims?.branchName ||
    (currentUser as any)?.branchName ||
    'BR-01';
  const ownEmployeeId = ((currentUser as any)?.employeeId || currentUser?.uid || '').trim().toLowerCase();
  const ownDisplayName = (currentUser?.displayName || '').trim().toLowerCase();

  const [stops, setStops] = useState<FieldStop[]>(initialStops);
  const [branchGroups, setBranchGroups] = useState<BranchCollectionGroup[]>([]);
  const [filterTab, setFilterTab] = useState<'all' | 'pending' | 'collected'>('all');
  const [collectingStop, setCollectingStop] = useState<FieldStop | null>(null);
  const [collectMode, setCollectMode] = useState<'Cash' | 'UPI'>('UPI');
  const [attendanceTick, setAttendanceTick] = useState<number>(0);
  const [returnedApps, setReturnedApps] = useState<CreditApplicant[]>(() =>
    creditManagerService.getApplicationsReturnedForCro(userBranchClaim)
  );
  const [editingReturnedApp, setEditingReturnedApp] = useState<CreditApplicant | null>(null);
  const [resubmitForm, setResubmitForm] = useState({
    customerName: '',
    phone: '',
    address: '',
    loanAmount: '',
    resubmissionNotes: '',
  });
  const [isResubmitting, setIsResubmitting] = useState(false);

  useEffect(() => {
    const syncReturned = () => {
      setReturnedApps(creditManagerService.getApplicationsReturnedForCro(userBranchClaim));
    };
    syncReturned();
    const unsubCm = creditManagerService.subscribe(syncReturned);
    window.addEventListener('glf_credit_manager_updated', syncReturned);
    window.addEventListener('storage', syncReturned);
    return () => {
      unsubCm();
      window.removeEventListener('glf_credit_manager_updated', syncReturned);
      window.removeEventListener('storage', syncReturned);
    };
  }, [userBranchClaim]);

  const openResubmitModal = (app: CreditApplicant) => {
    setEditingReturnedApp(app);
    setResubmitForm({
      customerName: app.customerName || '',
      phone: app.phone || '',
      address: app.address || '',
      loanAmount: String(app.loanAmount || ''),
      resubmissionNotes: '',
    });
  };

  const handleResubmitReturnedApp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingReturnedApp || isResubmitting) return;
    setIsResubmitting(true);
    try {
      const officerName = currentUser?.displayName || 'Field Officer';
      creditManagerService.resubmitReturnedApplication(
        editingReturnedApp.id,
        {
          customerName: resubmitForm.customerName.trim() || editingReturnedApp.customerName,
          phone: resubmitForm.phone.trim() || editingReturnedApp.phone,
          address: resubmitForm.address.trim() || editingReturnedApp.address,
          loanAmount: Number(resubmitForm.loanAmount) || editingReturnedApp.loanAmount,
        },
        resubmitForm.resubmissionNotes.trim() || 'Corrected requested details and resubmitted.',
        officerName
      );
      addToast({
        type: 'success',
        title: 'Resubmitted to Credit Manager ✓',
        message: `${editingReturnedApp.customerName} sent back to Credit Manager for re-verification.`,
      });
      setEditingReturnedApp(null);
      setReturnedApps(creditManagerService.getApplicationsReturnedForCro(userBranchClaim));
    } catch (err: any) {
      addToast({
        type: 'warning',
        title: 'Resubmission Blocked',
        message: err?.message || 'Could not resubmit application.',
      });
    } finally {
      setIsResubmitting(false);
    }
  };

  // Load genuine field stops & BM-created Collection Groups from live sync
  useEffect(() => {
    const syncFieldState = () => {
      const allBranchGroups = getBranchCollectionGroups(userBranchClaim);
      const visibleGroups = isCroFieldOfficerRole(currentUser)
        ? filterGroupsForActor(allBranchGroups, currentUser)
        : allBranchGroups;
      const sortedGroups = [...visibleGroups].sort((a, b) => {
        const aMine =
          (ownEmployeeId && (a.assignedEmployeeId || '').trim().toLowerCase() === ownEmployeeId) ||
          (ownDisplayName && (a.assignedEmployeeName || '').trim().toLowerCase() === ownDisplayName);
        const bMine =
          (ownEmployeeId && (b.assignedEmployeeId || '').trim().toLowerCase() === ownEmployeeId) ||
          (ownDisplayName && (b.assignedEmployeeName || '').trim().toLowerCase() === ownDisplayName);
        if (aMine !== bMine) return aMine ? -1 : 1;
        return String(b.id || '').localeCompare(String(a.id || ''));
      });
      setBranchGroups(sortedGroups);

      const groupByKey = new Map<string, BranchCollectionGroup>();
      for (const g of sortedGroups) {
        if (g.id) groupByKey.set(g.id.trim().toLowerCase(), g);
        if (g.name) groupByKey.set(g.name.trim().toLowerCase(), g);
      }
      const findGroupPlan = (groupId?: string, groupName?: string) =>
        (groupId ? groupByKey.get(groupId.trim().toLowerCase()) : undefined) ||
        (groupName ? groupByKey.get(groupName.trim().toLowerCase()) : undefined);

      const rawBranchCustomers = getMonitoredCustomers(userBranchClaim);
      const branchCustomers = filterCustomersForActor(rawBranchCustomers, allBranchGroups, currentUser);
      const rawTodayCols = getMonitoredCollections(userBranchClaim, 'today');
      const todayCols = filterCollectionsForActor(rawTodayCols, allBranchGroups, currentUser, branchCustomers);
      const mappedStops: FieldStop[] = (todayCols || []).map((c) => {
        const matchedGroup = findGroupPlan(c.groupId, c.groupName);
        const dueAmt = c.expectedAmount || c.dueAmount || c.collectedAmount || matchedGroup?.installmentAmount || 0;
        const paidAmt =
          c.status === 'collected'
            ? Number(c.collectedAmount || dueAmt)
            : Number(c.collectedAmount || 0);
        return {
          id: c.id,
          customerId: c.customerId,
          customer: c.customerName,
          phone: c.customerPhone || '—',
          loanId: c.loanId,
          center: c.areaRoute || 'Center Route',
          group: c.groupName || 'Group',
          branchName: c.branchName,
          address: c.geoLocation || `${c.branchName}`,
          amount: dueAmt,
          collectedAmount: paidAmt,
          installmentNo: c.installment || 'Installment',
          status: c.status === 'collected' ? 'collected' : 'pending',
        };
      });

      const coveredCustomerIds = new Set(
        (todayCols || []).map((c) => (c.customerId || '').trim().toLowerCase()).filter(Boolean)
      );
      const coveredLoanIds = new Set(
        (todayCols || []).map((c) => (c.loanId || '').trim().toLowerCase()).filter(Boolean)
      );
      const todayWeekday = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][
        new Date().getDay()
      ];
      const branchLoans = filterLoansForActor(
        getMonitoredLoans(userBranchClaim),
        branchCustomers,
        allBranchGroups,
        currentUser
      );
      const loanByCustomer = new Map(branchLoans.map((l) => [l.customerId, l]));

      const nowDt = new Date();
      const todayIso = `${nowDt.getFullYear()}-${String(nowDt.getMonth() + 1).padStart(2, '0')}-${String(nowDt.getDate()).padStart(2, '0')}`;

      for (const cust of branchCustomers) {
        if (!cust || !cust.id) continue;
        const custIdKey = cust.id.trim().toLowerCase();
        const loan = loanByCustomer.get(cust.id);
        const loanIdKey = (loan?.id || cust.activeLoanId || '').trim().toLowerCase();
        if (coveredCustomerIds.has(custIdKey) || (loanIdKey && coveredLoanIds.has(loanIdKey))) continue;
        if (loan?.status === 'Closed') continue;

        // Day-1 Disbursal Guard: Same-day disbursed loans must NOT appear in Today's Collection.
        const rawLoanStart = (loan?.startDate || '').trim().slice(0, 10);
        if (rawLoanStart && rawLoanStart >= todayIso) continue;

        const nextUnpaidSched = Array.isArray(loan?.schedule)
          ? loan.schedule.find((s: any) => s.status !== 'Paid')
          : undefined;
        const nextDueIso = (nextUnpaidSched?.dueDate || '').trim().slice(0, 10);
        if (nextDueIso && nextDueIso > todayIso) continue;

        const matchedGroup = findGroupPlan(cust.groupId, cust.groupName);
        const isGroupDueToday =
          matchedGroup?.collectionDay && matchedGroup.collectionDay.toLowerCase() === todayWeekday.toLowerCase();
        const dueAmount = Number(loan?.weeklyAmount || matchedGroup?.installmentAmount || 0);
        const hasScheduledExposure = Boolean(loan?.status === 'Active' || (cust.activeLoanAmount || 0) > 0);
        if (!isGroupDueToday || !hasScheduledExposure || dueAmount <= 0) continue;

        const tenor = Math.max(1, Number(loan?.tenorWeeks || matchedGroup?.tenorWeeks || 18));
        const nextWeek = Math.min(
          tenor,
          Math.max(1, Number(nextUnpaidSched?.week || (loan?.weeksCompleted || 0) + 1))
        );
        mappedStops.push({
          id: `SCH-${cust.id}`,
          customerId: cust.id,
          customer: cust.name,
          phone: cust.phone || '—',
          loanId: loan?.id || cust.activeLoanId || 'Pending Disbursal',
          center: cust.centerName || matchedGroup?.name || 'Center Route',
          group: cust.groupName || matchedGroup?.name || 'Group',
          branchName: cust.branchName,
          address: cust.address || cust.branchName || userBranchClaim,
          amount: dueAmount,
          collectedAmount: 0,
          installmentNo: `${String(nextWeek).padStart(2, '0')} / ${tenor}`,
          status: 'pending',
        });
      }

      setStops(mappedStops);
    };

    const handleFocus = () => {
      void Promise.allSettled([
        refreshMonitoringDataFromCloud(false),
        fetchGPSAttendanceFromSupabase(),
        fetchAttendanceCheckInsFromSupabase(),
      ]).then(() => setAttendanceTick((t) => t + 1));
    };

    const handleAttendanceSync = () => {
      setAttendanceTick((t) => t + 1);
    };

    syncFieldState();
    void Promise.allSettled([
      refreshMonitoringDataFromCloud(false),
      fetchGPSAttendanceFromSupabase(),
      fetchAttendanceCheckInsFromSupabase(),
    ]).then(() => {
      syncFieldState();
      setAttendanceTick((t) => t + 1);
    });
    const unsubCol = subscribeToLiveCollectionUpdates(syncFieldState);
    window.addEventListener('glf-collection-groups-updated', syncFieldState);
    window.addEventListener('glf-collections-updated', syncFieldState);
    window.addEventListener('glf-loans-updated', syncFieldState);
    window.addEventListener('glf-customers-updated', syncFieldState);
    window.addEventListener('glf-attendance-updated', handleAttendanceSync);
    window.addEventListener('glf-attendance-synced', handleAttendanceSync);
    window.addEventListener('storage', syncFieldState);
    window.addEventListener('focus', handleFocus);
    return () => {
      unsubCol();
      window.removeEventListener('glf-collection-groups-updated', syncFieldState);
      window.removeEventListener('glf-collections-updated', syncFieldState);
      window.removeEventListener('glf-loans-updated', syncFieldState);
      window.removeEventListener('glf-customers-updated', syncFieldState);
      window.removeEventListener('glf-attendance-updated', handleAttendanceSync);
      window.removeEventListener('glf-attendance-synced', handleAttendanceSync);
      window.removeEventListener('storage', syncFieldState);
      window.removeEventListener('focus', handleFocus);
    };
  }, [userBranchClaim, ownEmployeeId, ownDisplayName, currentUser]);

  // Close modal on Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && collectingStop) {
        setCollectingStop(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [collectingStop]);

  void attendanceTick;
  const gateCheckIn = getTodayCheckInRecord(currentUser);
  const gpsCheckInToday = (() => {
    const todayIso = getTodayStr();
    return getAllGPSRecords().find((r) => {
      if (r.date !== todayIso) return false;
      const empId = String(r.employeeId || '').trim().toLowerCase();
      const empName = String(r.employeeName || '').trim().toLowerCase();
      return (
        (ownEmployeeId && empId === ownEmployeeId) ||
        (ownDisplayName && empName === ownDisplayName)
      );
    });
  })();
  const todayCheckInTime =
    gateCheckIn?.check_in_time ||
    gpsCheckInToday?.customTime ||
    (gpsCheckInToday?.punchInTime
      ? new Date(gpsCheckInToday.punchInTime).toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        })
      : undefined);

  // Computed metrics
  const totalTarget = stops.reduce((sum, s) => sum + s.amount, 0);
  const totalCollected = stops.reduce((sum, s) => sum + s.collectedAmount, 0);
  const totalPending = Math.max(0, totalTarget - totalCollected);
  const completedCount = stops.filter(s => s.status === 'collected').length;
  const pendingCount = stops.filter(s => s.status === 'pending').length;
  const progressPct = totalTarget > 0 ? Math.round((totalCollected / totalTarget) * 100) : 0;

  const filteredStops = stops.filter(s => {
    if (filterTab === 'pending') return s.status === 'pending';
    if (filterTab === 'collected') return s.status === 'collected';
    return true;
  });

  const handleConfirmCollection = () => {
    if (!collectingStop) return;
    const todayIso = getTodayStr();
    const nowTime = new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    const existingCols = getMonitoredCollections(null, 'all');
    const isScheduledStop = collectingStop.id.startsWith('SCH-');
    let nextCols: MonitoredCollection[];
    if (!isScheduledStop && existingCols.some((c) => c.id === collectingStop.id)) {
      nextCols = existingCols.map((c) =>
        c.id === collectingStop.id
          ? {
              ...c,
              status: 'collected',
              collectedAmount: collectingStop.amount,
              pendingAmount: 0,
              paymentMode: collectMode,
              date: c.date && /^\d{4}-\d{2}-\d{2}/.test(c.date) ? c.date : todayIso,
              time: nowTime,
              agentName: c.agentName || currentUser?.displayName || 'Field Officer',
              agentId: c.agentId || (currentUser as any)?.employeeId || currentUser?.uid,
            }
          : c
      );
    } else {
      const newRec: MonitoredCollection = {
        id: `COL-${Date.now()}`,
        customerId: collectingStop.customerId || collectingStop.id.replace(/^SCH-/, ''),
        customerName: collectingStop.customer,
        customerPhone: collectingStop.phone,
        branchId: userBranchClaim,
        branchName: collectingStop.branchName || userBranchClaim,
        areaRoute: collectingStop.center,
        groupName: collectingStop.group,
        loanId: collectingStop.loanId,
        installment: collectingStop.installmentNo,
        expectedAmount: collectingStop.amount,
        dueAmount: collectingStop.amount,
        collectedAmount: collectingStop.amount,
        pendingAmount: 0,
        agentName: currentUser?.displayName || 'Field Officer',
        agentId: (currentUser as any)?.employeeId || currentUser?.uid,
        date: todayIso,
        time: nowTime,
        status: 'collected',
        paymentMode: collectMode,
        receiptNumber: `RCP-${Math.floor(100000 + Math.random() * 900000)}`,
        geoLocation: collectingStop.address,
      };
      nextCols = [newRec, ...existingCols];
    }
    saveMonitoredCollections(nextCols);

    setStops(prev =>
      prev.map(s =>
        s.id === collectingStop.id
          ? { ...s, status: 'collected', collectedAmount: s.amount }
          : s
      )
    );
    addToast({
      type: 'success',
      title: 'EMI Collected',
      message: `₹${collectingStop.amount.toLocaleString('en-IN')} successfully collected from ${collectingStop.customer} via ${collectMode}!`,
    });
    setCollectingStop(null);
  };

  const handleUndoCollection = (stop: FieldStop) => {
    const existingCols = getMonitoredCollections(null, 'all');
    const updatedCols = existingCols.map((c) =>
      c.id === stop.id || (stop.loanId && c.loanId === stop.loanId && c.customerId === stop.customerId && c.status === 'collected')
        ? {
            ...c,
            status: 'pending' as const,
            collectedAmount: 0,
            pendingAmount: Number(c.dueAmount ?? c.expectedAmount ?? stop.amount),
          }
        : c
    );
    saveMonitoredCollections(updatedCols);
    setStops((prev) =>
      prev.map((s) => (s.id === stop.id ? { ...s, status: 'pending', collectedAmount: 0 } : s))
    );
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6 font-body pb-12 max-w-full overflow-x-hidden">
      {/* Top Header Card */}
      <div className="bg-[#FFFFFF] rounded-2xl border border-[#E5E7EB] shadow-[0_2px_10px_rgba(11,31,58,0.04)] overflow-hidden">
        <div className="bg-[#0B1F3A] px-4 sm:px-6 lg:px-8 py-4 sm:py-5 border-b border-[#E5E7EB]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <h1 className="text-sm sm:text-base font-bold text-white tracking-wide uppercase font-body leading-snug">
                Customer Relationship Officer (CRO) Field Overview
              </h1>
              <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#D4AF37]/20 text-[#D4AF37] border border-[#D4AF37]/40 shrink-0">
                Route Active
              </span>
            </div>
            <p className="text-xs text-gray-300 mt-1 sm:pl-4">
              Assigned to: <strong className="text-white">{currentUser?.displayName || currentUser?.email?.split('@')[0] || 'Field Officer'}</strong> • Route: <span className="text-[#D4AF37] font-semibold">{stops[0]?.center || (currentUser?.customClaims?.branchId ? `Branch ${currentUser.customClaims.branchId} Route` : 'Daily Field Route')}</span>
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right hidden sm:block">
              <span className="text-[10px] text-gray-400 uppercase font-bold tracking-wider block">Today's Shift</span>
              <span className={`text-xs font-bold flex items-center justify-end gap-1 ${todayCheckInTime ? 'text-emerald-400' : 'text-amber-400'}`}>
                {todayCheckInTime ? <CheckCircle2 size={13} /> : <Clock size={13} />} {todayCheckInTime ? `Checked In: ${todayCheckInTime}` : 'Not Checked In'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Returned Applications Requiring Correction (From Credit Manager) */}
      {returnedApps.length > 0 && (
        <div className="bg-amber-50/90 rounded-2xl border border-amber-300 p-4 sm:p-5 space-y-3 shadow-xs">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-amber-600 text-white flex items-center justify-center shrink-0">
                <RotateCcw size={16} />
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-amber-950 uppercase tracking-wide">
                  Returned for Correction ({returnedApps.length})
                </h2>
                <p className="text-xs text-amber-800">
                  Review Credit Manager remarks, correct the flagged details, and resubmit.
                </p>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {returnedApps.map((app) => (
              <div key={app.id} className="bg-white rounded-xl border border-amber-200 p-3.5 space-y-2 shadow-2xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-sm text-[#0B1F3A]">{app.customerName}</div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {app.id} • {app.customerId} • {app.correctionStage}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-200">
                    Returned for Correction
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-amber-50/80 border border-amber-100 text-xs text-amber-950">
                  <strong>Note ({app.correctionRequestedBy || 'Credit Manager'} · {app.correctionRequestedAt}):</strong>{' '}
                  {app.correctionRemarks}
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => openResubmitModal(app)}
                    className="px-3.5 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#142B4E] text-[#F5D061] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send size={13} /> Fix &amp; Resubmit
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4 Core Field Target & Recovery Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* TODAY TARGET */}
        <div className="bg-[#FFFFFF] rounded-2xl border border-[#E5E7EB] p-5 shadow-[0_2px_10px_rgba(11,31,58,0.04)] flex flex-col justify-between hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-bold text-[#6B7280] font-body uppercase tracking-wider">
              TODAY'S TARGET
            </span>
            <div className="w-9 h-9 rounded-xl bg-[#F1F5F9] text-[#0B1F3A] flex items-center justify-center">
              <Wallet size={18} />
            </div>
          </div>
          <div>
            <p className="text-2xl font-black text-[#0B1F3A] font-body tracking-tight">
              ₹{totalTarget.toLocaleString('en-IN')}
            </p>
            <p className="text-xs font-semibold text-gray-400 mt-1">
              {stops.length} Borrower Dues Allocated
            </p>
          </div>
        </div>

        {/* COLLECTED SO FAR */}
        <div className="bg-[#FFFFFF] rounded-2xl border border-[#E5E7EB] p-5 shadow-[0_2px_10px_rgba(11,31,58,0.04)] flex flex-col justify-between hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-bold text-[#059669] font-body uppercase tracking-wider">
              COLLECTED SO FAR
            </span>
            <div className="w-9 h-9 rounded-xl bg-[#ECFDF5] text-[#059669] flex items-center justify-center">
              <CheckCircle2 size={18} />
            </div>
          </div>
          <div>
            <p className="text-2xl font-black text-[#059669] font-body tracking-tight">
              ₹{totalCollected.toLocaleString('en-IN')}
            </p>
            <div className="flex items-center gap-2 mt-1">
              <div className="flex-1 bg-gray-100 h-1.5 rounded-full overflow-hidden">
                <div className="bg-[#059669] h-full rounded-full transition-all" style={{ width: `${progressPct}%` }}></div>
              </div>
              <span className="text-xs font-bold text-[#059669]">{progressPct}%</span>
            </div>
          </div>
        </div>

        {/* REMAINING TO COLLECT */}
        <div className="bg-[#FFFFFF] rounded-2xl border border-[#E5E7EB] p-5 shadow-[0_2px_10px_rgba(11,31,58,0.04)] flex flex-col justify-between hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-bold text-[#DC2626] font-body uppercase tracking-wider">
              REMAINING DUES
            </span>
            <div className="w-9 h-9 rounded-xl bg-[#FEF2F2] text-[#DC2626] flex items-center justify-center">
              <Clock size={18} />
            </div>
          </div>
          <div>
            <p className="text-2xl font-black text-[#DC2626] font-body tracking-tight">
              ₹{totalPending.toLocaleString('en-IN')}
            </p>
            <p className="text-xs font-semibold text-gray-400 mt-1">
              {pendingCount} borrowers remaining
            </p>
          </div>
        </div>

        {/* ROUTE PROGRESS */}
        <div className="bg-[#FFFFFF] rounded-2xl border border-[#E5E7EB] p-5 shadow-[0_2px_10px_rgba(11,31,58,0.04)] flex flex-col justify-between hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-bold text-[#D4AF37] font-body uppercase tracking-wider">
              STOPS COMPLETED
            </span>
            <div className="w-9 h-9 rounded-xl bg-[#FFFBEB] text-[#D4AF37] flex items-center justify-center">
              <Users size={18} />
            </div>
          </div>
          <div>
            <p className="text-2xl font-black text-[#0B1F3A] font-body tracking-tight">
              {completedCount} <span className="text-sm font-semibold text-gray-400">/ {stops.length} Stops</span>
            </p>
            <p className="text-xs font-semibold text-emerald-600 mt-1 flex items-center gap-1">
              ● {stops.length > 0 ? (stops[0]?.center || 'Scheduled Route') : 'No active route'}
            </p>
          </div>
        </div>
      </div>

      {/* Field Operations Quick Action Toolbar */}
      <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 shadow-[0_2px_10px_rgba(11,31,58,0.04)]">
        <div className="flex items-center justify-between mb-3">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider font-body">
            CRO Quick Actions & Workflows
          </span>
          <span className="text-[10.5px] font-semibold text-slate-400">
            Field Officer Operations Desk
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          <Link
            to="/client/enrollment"
            className="p-3 rounded-xl bg-slate-50 hover:bg-[#0B1F3A] text-slate-700 hover:text-white border border-slate-200 transition-all flex flex-col items-center justify-center text-center group cursor-pointer shadow-2xs hover:shadow-sm"
          >
            <UserPlus size={18} className="text-[#0B1F3A] group-hover:text-[#D4AF37] mb-1.5 transition-colors" />
            <span className="text-[11px] font-bold leading-tight">Enroll Customer</span>
          </Link>
          <Link
            to="/collections/weekly"
            className="p-3 rounded-xl bg-slate-50 hover:bg-[#0B1F3A] text-slate-700 hover:text-white border border-slate-200 transition-all flex flex-col items-center justify-center text-center group cursor-pointer shadow-2xs hover:shadow-sm"
          >
            <Calendar size={18} className="text-[#0B1F3A] group-hover:text-[#D4AF37] mb-1.5 transition-colors" />
            <span className="text-[11px] font-bold leading-tight">Weekly Route</span>
          </Link>
          <Link
            to="/collections/advance"
            className="p-3 rounded-xl bg-slate-50 hover:bg-[#0B1F3A] text-slate-700 hover:text-white border border-slate-200 transition-all flex flex-col items-center justify-center text-center group cursor-pointer shadow-2xs hover:shadow-sm"
          >
            <Banknote size={18} className="text-[#0B1F3A] group-hover:text-[#D4AF37] mb-1.5 transition-colors" />
            <span className="text-[11px] font-bold leading-tight">Advance Payment</span>
          </Link>
          <Link
            to="/attendance"
            className="p-3 rounded-xl bg-slate-50 hover:bg-[#0B1F3A] text-slate-700 hover:text-white border border-slate-200 transition-all flex flex-col items-center justify-center text-center group cursor-pointer shadow-2xs hover:shadow-sm"
          >
            <Clock size={18} className="text-[#0B1F3A] group-hover:text-[#D4AF37] mb-1.5 transition-colors" />
            <span className="text-[11px] font-bold leading-tight">Duty Timesheet</span>
          </Link>
          <Link
            to="/my-payslips"
            className="p-3 rounded-xl bg-slate-50 hover:bg-[#0B1F3A] text-slate-700 hover:text-white border border-slate-200 transition-all flex flex-col items-center justify-center text-center group cursor-pointer shadow-2xs hover:shadow-sm"
          >
            <FileText size={18} className="text-[#D4AF37] mb-1.5 transition-colors" />
            <span className="text-[11px] font-bold leading-tight">My Payslips</span>
          </Link>
        </div>
      </div>

      {/* BM-Created Branch Collection Groups (Auto-Synced to CRO) */}
      <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 sm:p-5 shadow-[0_2px_10px_rgba(11,31,58,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <span className="text-[11px] font-bold text-[#0B1F3A] uppercase tracking-wider font-body flex items-center gap-1.5">
              <Users size={14} className="text-[#D4AF37]" />
              <span>{isCroFieldOfficerRole(currentUser) ? 'My Assigned Collection Groups' : 'Branch Collection Groups (Assigned by BM)'}</span>
            </span>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Groups created in Branch Manager appear here with loan amount, cycle, phone &amp; payable schedule.
            </p>
          </div>
          <Link
            to="/client/enrollment"
            className="text-[11px] font-bold text-[#0B1F3A] hover:text-[#9A7209] inline-flex items-center gap-1"
          >
            <span>Open Enrollment Hub</span>
            <ArrowRight size={13} />
          </Link>
        </div>

        {branchGroups.length === 0 ? (
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-500 flex items-center justify-between gap-3">
            <span>No collection groups created for this branch yet. Ask Branch Manager or create one inside Enrollment Hub.</span>
            <Link
              to="/client/enrollment"
              className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white font-bold text-[11px] shrink-0"
            >
              Enroll Member
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {branchGroups.map((grp) => {
              const freq = grp.collectionFrequency || 'Weekly';
              return (
                <div
                  key={grp.id}
                  className="rounded-xl border border-slate-200 bg-[#FAFBFD] p-3.5 flex flex-col justify-between gap-2.5 hover:border-[#D4AF37]/70 transition-colors"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-[#0B1F3A] text-[#F5D061] text-[10px] font-bold font-manrope tabular-nums">
                        {grp.id}
                      </span>
                      <span className="text-[10.5px] font-semibold text-blue-700 bg-blue-50 border border-blue-200/70 px-2 py-0.5 rounded-full">
                        {freq}
                        {grp.collectionDay ? ` • ${grp.collectionDay}` : ''}
                      </span>
                    </div>
                    <h3 className="text-xs font-extrabold text-[#0B1F3A] uppercase truncate mt-2">
                      {grp.name}
                    </h3>
                    <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1">
                      {grp.assignedEmployeeName && (
                        <span>Staff: <strong className="text-slate-700">{grp.assignedEmployeeName}</strong></span>
                      )}
                      {grp.groupPhone && (
                        <span className="font-manrope tabular-nums">Ph: <strong>{grp.groupPhone}</strong></span>
                      )}
                    </div>
                  </div>

                  {(grp.loanAmount || grp.installmentAmount) ? (
                    <div className="rounded-lg bg-white border border-slate-200 px-2.5 py-2 flex items-center justify-between text-[11px] font-manrope tabular-nums">
                      <div>
                        <span className="text-[9.5px] text-slate-400 font-bold uppercase block">Loan &amp; Tenure</span>
                        <span className="font-extrabold text-[#0B1F3A]">
                          {grp.loanAmount ? `₹${grp.loanAmount.toLocaleString('en-IN')} • ` : ''}
                          {grp.tenorWeeks ? `${grp.tenorWeeks} ${getCycleUnitLabel(freq)}` : ''}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-[9.5px] text-slate-400 font-bold uppercase block">Payable</span>
                        <span className="font-extrabold text-emerald-700">
                          ₹{(grp.installmentAmount || 0).toLocaleString('en-IN')} {getCyclePerInstallmentSuffix(freq)}
                        </span>
                      </div>
                    </div>
                  ) : null}

                  <Link
                    to={`/client/enrollment?groupId=${encodeURIComponent(grp.id)}`}
                    className="w-full py-1.5 rounded-lg bg-[#0B1F3A] hover:bg-[#132F58] text-white font-bold text-[11px] text-center transition-colors"
                  >
                    Enroll Member in Group
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Main Stop Schedule & Direct Collection Table */}
      <div className="bg-[#FFFFFF] rounded-2xl border border-[#E5E7EB] shadow-[0_2px_10px_rgba(11,31,58,0.04)] overflow-hidden">
        {/* Table Banner with Filter Tabs */}
        <div className="bg-[#0B1F3A] px-4 sm:px-6 lg:px-8 py-4 border-b border-[#E5E7EB]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-body font-semibold text-[#FFFFFF] tracking-wide uppercase">
              Today's Field Collection Stops ({filteredStops.length})
            </h2>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => setFilterTab('all')}
              className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-bold transition-all ${
                filterTab === 'all' ? 'bg-[#D4AF37] text-[#0B1F3A]' : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              All Stops ({stops.length})
            </button>
            <button
              onClick={() => setFilterTab('pending')}
              className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-bold transition-all ${
                filterTab === 'pending' ? 'bg-[#EF4444] text-white' : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              Pending ({pendingCount})
            </button>
            <button
              onClick={() => setFilterTab('collected')}
              className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-bold transition-all ${
                filterTab === 'collected' ? 'bg-[#059669] text-white' : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              Collected ({completedCount})
            </button>
          </div>
        </div>

        {/* Stop Cards List */}
        <div className="p-3 sm:p-5 lg:p-6">
          {filteredStops.length === 0 ? (
            <div className="py-10 px-4 text-center max-w-md mx-auto">
              <div className="w-12 h-12 rounded-full bg-slate-100 text-[#0B1F3A] mx-auto flex items-center justify-center mb-3 shadow-inner">
                <Users size={22} className="text-[#D4AF37]" />
              </div>
              <h3 className="text-sm font-bold text-[#0B1F3A] font-body">No Active Dues Pending On Route</h3>
              <p className="text-xs text-slate-500 mt-1">
                {filterTab === 'all'
                  ? 'All scheduled borrower collections for your assigned center have been recorded, or no active dues were scheduled for today.'
                  : `There are no stops currently marked as "${filterTab}".`}
              </p>
              <div className="mt-5 flex items-center justify-center gap-2.5 flex-wrap">
                <Link
                  to="/client/enrollment"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132F58] transition-colors"
                >
                  <UserPlus size={14} className="text-[#D4AF37]" />
                  <span>Register Customer</span>
                </Link>
                <Link
                  to="/collections/weekly"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold hover:bg-slate-200 transition-colors"
                >
                  <span>Open Weekly Route Sheet</span>
                  <ArrowRight size={13} />
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredStops.map((stop, idx) => {
                const isDone = stop.status === 'collected';
                return (
                  <div
                    key={stop.id}
                    className={`p-4 rounded-xl border transition-all flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                      isDone
                        ? 'bg-[#F9FAFB] border-[#E5E7EB] opacity-90'
                        : 'bg-white border-[#E5E7EB] hover:border-[#D4AF37] shadow-sm'
                    }`}
                  >
                    <div className="flex items-start gap-3.5">
                      <Avatar name={stop.customer} size="sm" className="!rounded-xl !w-9 !h-9 shadow-2xs mt-0.5" />

                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="font-bold text-[#0B1F3A] text-sm font-body">{stop.customer}</h4>
                          <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded bg-gray-100 text-gray-700">
                            {stop.loanId}
                          </span>
                          <span className="text-[11px] text-gray-500 font-semibold">
                            ({stop.installmentNo})
                          </span>
                        </div>

                        <div className="flex items-center gap-4 text-xs text-gray-500 mt-1.5 flex-wrap">
                          <span className="flex items-center gap-1">
                            <Navigation size={12} className="text-[#D4AF37]" />
                            {stop.address}
                          </span>
                          <span className="font-semibold text-[#0B1F3A]">
                            Group: {stop.group}
                          </span>
                          <a
                            href={`tel:${stop.phone}`}
                            className="inline-flex items-center gap-1 text-blue-600 hover:underline font-semibold"
                          >
                            <Phone size={12} /> {stop.phone}
                          </a>
                        </div>
                      </div>
                    </div>

                    {/* Right Side: Amount & Collect Action */}
                    <div className="flex items-center justify-between lg:justify-end gap-4 pt-2 lg:pt-0 border-t lg:border-t-0 border-gray-100">
                      <div className="text-left lg:text-right">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block">
                          Due Amount
                        </span>
                        <span className="text-base font-black text-[#0B1F3A] font-body">
                          ₹{stop.amount.toLocaleString('en-IN')}
                        </span>
                      </div>

                      <div>
                        {isDone ? (
                          <div className="flex items-center gap-2">
                            <span className="px-3 py-1.5 rounded-lg bg-[#ECFDF5] text-[#059669] text-xs font-bold border border-[#059669]/20 flex items-center gap-1">
                              <CheckCircle2 size={13} /> Collected
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                handleUndoCollection(stop);
                                addToast({ type: 'info', title: 'Status Updated', message: `Marked ${stop.customer} as Pending.` });
                              }}
                              className="text-xs text-gray-400 hover:text-red-500 underline"
                            >
                              Undo
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setCollectingStop(stop)}
                            className="px-5 py-2.5 min-h-[44px] rounded-xl bg-[#D4AF37] hover:bg-[#C9A227] text-[#0B1F3A] font-bold text-xs shadow-md transition-all cursor-pointer transform active:scale-95 flex items-center justify-center"
                          >
                            Collect EMI →
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Quick Collect Payment Modal */}
      <AnimatePresence>
        {collectingStop && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 select-none"
            role="dialog"
            aria-modal="true"
          >
            {/* Clickable Backdrop Overlay — Clicking anywhere outside closes modal */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={() => setCollectingStop(null)}
              className="fixed inset-0 bg-black/60 backdrop-blur-xs cursor-pointer"
              aria-label="Close modal backdrop"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.15 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl border border-[#E5E7EB] shadow-2xl w-[min(94vw,448px)] max-h-[90dvh] overflow-hidden font-body flex flex-col relative z-10 select-text"
            >
              <div className="bg-[#0B1F3A] px-4 sm:px-6 py-4 border-b border-white/10 flex items-center justify-between text-white">
                <div className="flex items-center gap-2.5">
                  <h3 className="text-sm font-bold tracking-wide uppercase">
                    Collect EMI Payment
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setCollectingStop(null)}
                  className="w-10 h-10 min-h-[40px] flex items-center justify-center rounded-lg hover:bg-white/10 text-gray-300 transition-colors cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1 custom-scrollbar">
                <div className="bg-[#FAFBFD] p-4 rounded-xl border border-[#E5E7EB]">
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-xs text-gray-500">Customer</span>
                    <span className="text-sm font-bold text-[#0B1F3A]">{collectingStop.customer}</span>
                  </div>
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-xs text-gray-500">Loan ID</span>
                    <span className="text-xs font-mono font-bold text-[#D4AF37]">{collectingStop.loanId}</span>
                  </div>
                  <div className="flex justify-between items-center pt-2 border-t border-gray-200">
                    <span className="text-xs font-bold text-gray-700">Collection Amount</span>
                    <span className="text-lg font-black text-[#059669]">₹{collectingStop.amount.toLocaleString('en-IN')}</span>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                    Payment Mode
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setCollectMode('UPI')}
                      className={`p-3 rounded-xl border text-xs font-bold transition-all flex items-center justify-center gap-2 ${
                        collectMode === 'UPI'
                          ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                          : 'bg-white text-gray-700 border-gray-200 hover:border-gray-300'
                      }`}
                    >
                      <CreditCard size={15} /> UPI / QR Scan
                    </button>
                    <button
                      type="button"
                      onClick={() => setCollectMode('Cash')}
                      className={`p-3 rounded-xl border text-xs font-bold transition-all flex items-center justify-center gap-2 ${
                        collectMode === 'Cash'
                          ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                          : 'bg-white text-gray-700 border-gray-200 hover:border-gray-300'
                      }`}
                    >
                      <Wallet size={15} /> Cash Received
                    </button>
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={handleConfirmCollection}
                    className="w-full py-3 rounded-xl bg-[#D4AF37] hover:bg-[#C9A227] text-[#0B1F3A] font-black text-sm uppercase tracking-wider shadow-md transition-all cursor-pointer"
                  >
                    Confirm ₹{collectingStop.amount.toLocaleString('en-IN')} Received
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {/* CRO Edit & Resubmit Returned Application Modal */}
      <AnimatePresence>
        {editingReturnedApp && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs font-body">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden"
            >
              <div className="bg-[#0B1F3A] px-5 py-4 flex items-center justify-between text-white">
                <div>
                  <h3 className="text-sm font-bold uppercase tracking-wider">Correct &amp; Resubmit Application</h3>
                  <p className="text-[11px] text-slate-300">{editingReturnedApp.id} • {editingReturnedApp.correctionStage}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingReturnedApp(null)}
                  className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
              <form onSubmit={handleResubmitReturnedApp} className="p-5 space-y-3.5 text-xs">
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950">
                  <strong>Correction Required:</strong> {editingReturnedApp.correctionRemarks}
                </div>
                <div>
                  <label className="block font-bold text-[#0B1F3A] mb-1">Customer Full Name</label>
                  <input
                    type="text"
                    required
                    value={resubmitForm.customerName}
                    onChange={(e) => setResubmitForm((p) => ({ ...p, customerName: e.target.value }))}
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 text-[#0B1F3A] font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#0B1F3A] mb-1">Mobile Number</label>
                  <input
                    type="tel"
                    maxLength={10}
                    required
                    value={resubmitForm.phone}
                    onChange={(e) => setResubmitForm((p) => ({ ...p, phone: e.target.value.replace(/\D/g, '') }))}
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 font-mono font-bold text-[#0B1F3A]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#0B1F3A] mb-1">Address</label>
                  <input
                    type="text"
                    required
                    value={resubmitForm.address}
                    onChange={(e) => setResubmitForm((p) => ({ ...p, address: e.target.value }))}
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 text-[#0B1F3A]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#0B1F3A] mb-1">Requested Amount (₹)</label>
                  <input
                    type="number"
                    required
                    value={resubmitForm.loanAmount}
                    onChange={(e) => setResubmitForm((p) => ({ ...p, loanAmount: e.target.value }))}
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 font-mono font-bold text-[#0B1F3A]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#0B1F3A] mb-1">Resubmission Notes *</label>
                  <textarea
                    rows={2}
                    required
                    value={resubmitForm.resubmissionNotes}
                    onChange={(e) => setResubmitForm((p) => ({ ...p, resubmissionNotes: e.target.value }))}
                    placeholder="Describe what was corrected before resubmitting to Credit Manager..."
                    className="w-full p-2.5 rounded-xl border border-slate-200 text-[#0B1F3A]"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setEditingReturnedApp(null)}
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isResubmitting}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send size={13} /> Resubmit to Credit Manager
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

export default AgentDashboard;
