// ──────────────────────────────────────────────────
// Golden Leaf Finance — Employee Performance Management
// Goals, KPI Tracking, Monthly Reviews, Manager Feedback, Training Records,
// Promotion History, Salary Revisions & Employee Recognition (No Fictional Auto-Scores)
// ──────────────────────────────────────────────────

import React, { useMemo, useState } from 'react';
import { Award, BookOpen, Star, Target, Trash2, TrendingUp } from 'lucide-react';
import { useAuthStore, useUIStore } from '../../../store';
import {
  addEmployeeGoal,
  addPerformanceReview,
  addRecognitionRecord,
  addTrainingRecord,
  deletePerformanceEntry,
  getPerformanceWorkspaceData,
  getUnifiedEmployeeDirectory,
  updateEmployeeGoalStatus,
} from '../../../services/hrEmployeeManagementService';
import { HREmployeeHeaderBar, useHREmployeeSync } from './HREmployeeShared';

type PerfTab = 'goals' | 'reviews' | 'training' | 'promotions_salary' | 'recognition';

export const EmployeePerformancePage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const { addToast, selectedBranchId } = useUIStore();
  const actorRole = user?.customClaims?.role;
  const { tick, isSyncing, triggerSync } = useHREmployeeSync();

  const [branchId, setBranchId] = useState(selectedBranchId || 'all');
  const [empFilter, setEmpFilter] = useState('all');
  const [activeTab, setActiveTab] = useState<PerfTab>('goals');

  // Form states
  const [goalForm, setGoalForm] = useState({ employeeId: '', title: '', kpiMetric: '', targetValue: '', achievedValue: '', dueDate: '' });
  const [reviewForm, setReviewForm] = useState({ employeeId: '', reviewPeriod: new Date().toISOString().slice(0, 7), kpiScoreSummary: '', managerFeedback: '', rating: '5' });
  const [trainingForm, setTrainingForm] = useState({ employeeId: '', programName: '', provider: 'Golden Leaf Academy', completionDate: new Date().toISOString().slice(0, 10), status: 'completed' as const });
  const [recForm, setRecForm] = useState({ employeeId: '', title: '', awardedDate: new Date().toISOString().slice(0, 10), notes: '' });

  const employees = useMemo(() => {
    void tick;
    return getUnifiedEmployeeDirectory(actorRole, { branchId });
  }, [actorRole, branchId, tick]);

  const data = useMemo(() => {
    void tick;
    return getPerformanceWorkspaceData(actorRole, empFilter);
  }, [actorRole, empFilter, tick]);

  const resolveEmp = (id: string) => employees.find((e) => e.id === id);

  const handleAddGoal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !goalForm.employeeId) return;
    const emp = resolveEmp(goalForm.employeeId);
    addEmployeeGoal(
      {
        employeeId: goalForm.employeeId,
        employeeName: emp?.name || goalForm.employeeId,
        branchId: emp?.branchId || 'BR-01',
        title: goalForm.title,
        kpiMetric: goalForm.kpiMetric,
        targetValue: goalForm.targetValue,
        achievedValue: goalForm.achievedValue,
        dueDate: goalForm.dueDate || new Date().toISOString().slice(0, 10),
        status: 'in_progress',
      },
      user
    );
    addToast({ type: 'success', title: 'Goal Recorded', message: 'Performance goal saved.' });
    setGoalForm({ employeeId: '', title: '', kpiMetric: '', targetValue: '', achievedValue: '', dueDate: '' });
  };

  const handleAddReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !reviewForm.employeeId) return;
    const emp = resolveEmp(reviewForm.employeeId);
    addPerformanceReview(
      {
        employeeId: reviewForm.employeeId,
        employeeName: emp?.name || reviewForm.employeeId,
        branchId: emp?.branchId || 'BR-01',
        reviewPeriod: reviewForm.reviewPeriod,
        kpiScoreSummary: reviewForm.kpiScoreSummary,
        managerFeedback: reviewForm.managerFeedback,
        rating: Number(reviewForm.rating) as 1 | 2 | 3 | 4 | 5,
      },
      user
    );
    addToast({ type: 'success', title: 'Review Saved', message: 'Monthly review and rating saved.' });
    setReviewForm({ ...reviewForm, employeeId: '', kpiScoreSummary: '', managerFeedback: '' });
  };

  const handleAddTraining = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !trainingForm.employeeId) return;
    const emp = resolveEmp(trainingForm.employeeId);
    addTrainingRecord(
      {
        ...trainingForm,
        employeeName: emp?.name || trainingForm.employeeId,
      },
      user
    );
    addToast({ type: 'success', title: 'Training Logged', message: 'Training record added.' });
    setTrainingForm({ ...trainingForm, employeeId: '', programName: '' });
  };

  const handleAddRecognition = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !recForm.employeeId) return;
    const emp = resolveEmp(recForm.employeeId);
    addRecognitionRecord(
      {
        ...recForm,
        employeeName: emp?.name || recForm.employeeId,
      },
      user
    );
    addToast({ type: 'success', title: 'Recognition Added', message: 'Employee recognition award recorded.' });
    setRecForm({ ...recForm, employeeId: '', title: '', notes: '' });
  };

  return (
    <div className="space-y-5">
      <HREmployeeHeaderBar
        title="Employee Performance Management"
        subtitle="Goals, KPI tracking, monthly performance reviews, trainings, promotions, salary history & recognition (recorded facts only)."
        branchId={branchId}
        onBranchChange={setBranchId}
        isSyncing={isSyncing}
        onSync={triggerSync}
        actions={
          <select
            value={empFilter}
            onChange={(e) => setEmpFilter(e.target.value)}
            className="h-9 px-3 rounded-xl bg-white text-[#0B1F3A] text-xs font-bold"
          >
            <option value="all">All Employees</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>{e.name}</option>
            ))}
          </select>
        }
      />

      <div className="flex flex-wrap gap-2">
        {[
          { id: 'goals', label: `Goals & KPIs (${data.goals.length})`, icon: <Target size={14} /> },
          { id: 'reviews', label: `Monthly Reviews (${data.reviews.length})`, icon: <Star size={14} /> },
          { id: 'training', label: `Training Records (${data.trainings.length})`, icon: <BookOpen size={14} /> },
          { id: 'promotions_salary', label: `Promotions & Salary History (${data.promotions.length + data.salaryRevisions.length})`, icon: <TrendingUp size={14} /> },
          { id: 'recognition', label: `Recognition (${data.recognitions.length})`, icon: <Award size={14} /> },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id as PerfTab)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer border ${
              activeTab === t.id
                ? 'bg-[#0B1F3A] text-[#F5D061] border-[#0B1F3A]'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {activeTab === 'goals' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
          <form onSubmit={handleAddGoal} className="bg-white rounded-2xl border p-5 space-y-3 text-xs">
            <h3 className="text-sm font-extrabold text-[#0B1F3A]">Assign Recorded Goal / KPI</h3>
            <EmpSelect value={goalForm.employeeId} onChange={(v) => setGoalForm({ ...goalForm, employeeId: v })} employees={employees} />
            <input required placeholder="Goal Title" value={goalForm.title} onChange={(e) => setGoalForm({ ...goalForm, title: e.target.value })} className="w-full h-9 px-3 rounded-xl border" />
            <input required placeholder="KPI Metric (e.g. Monthly Recovery %)" value={goalForm.kpiMetric} onChange={(e) => setGoalForm({ ...goalForm, kpiMetric: e.target.value })} className="w-full h-9 px-3 rounded-xl border" />
            <input required placeholder="Target Value" value={goalForm.targetValue} onChange={(e) => setGoalForm({ ...goalForm, targetValue: e.target.value })} className="w-full h-9 px-3 rounded-xl border" />
            <input placeholder="Current Achieved Value" value={goalForm.achievedValue} onChange={(e) => setGoalForm({ ...goalForm, achievedValue: e.target.value })} className="w-full h-9 px-3 rounded-xl border" />
            <input type="date" value={goalForm.dueDate} onChange={(e) => setGoalForm({ ...goalForm, dueDate: e.target.value })} className="w-full h-9 px-3 rounded-xl border" />
            <button type="submit" className="w-full py-2.5 rounded-xl bg-[#0B1F3A] text-[#F5D061] font-extrabold cursor-pointer">Save Goal</button>
          </form>

          <div className="xl:col-span-2 bg-white rounded-2xl border p-5 space-y-3">
            {data.goals.length === 0 ? (
              <p className="text-xs text-slate-500">No goals recorded yet.</p>
            ) : (
              data.goals.map((g) => (
                <div key={g.id} className="rounded-xl border border-slate-200 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-extrabold text-[#0B1F3A]">{g.title} — <span className="text-slate-500">{g.employeeName}</span></p>
                    <p className="text-slate-600 mt-0.5">KPI: {g.kpiMetric} • Target: {g.targetValue} • Achieved: {g.achievedValue || 'Pending'} • Due: {g.dueDate}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={g.status}
                      onChange={(e) => user && updateEmployeeGoalStatus(g.id, e.target.value as any, g.achievedValue, user)}
                      className="h-8 px-2 rounded-lg border font-bold text-[11px]"
                    >
                      <option value="in_progress">In Progress</option>
                      <option value="completed">Completed</option>
                      <option value="needs_review">Needs Review</option>
                    </select>
                    {user && (
                      <button type="button" onClick={() => deletePerformanceEntry('GOAL', g.id, user)} className="p-1.5 rounded-lg bg-rose-50 text-rose-700 cursor-pointer"><Trash2 size={13} /></button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {activeTab === 'reviews' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
          <form onSubmit={handleAddReview} className="bg-white rounded-2xl border p-5 space-y-3 text-xs">
            <h3 className="text-sm font-extrabold text-[#0B1F3A]">Record Performance Review</h3>
            <EmpSelect value={reviewForm.employeeId} onChange={(v) => setReviewForm({ ...reviewForm, employeeId: v })} employees={employees} />
            <input type="month" value={reviewForm.reviewPeriod} onChange={(e) => setReviewForm({ ...reviewForm, reviewPeriod: e.target.value })} className="w-full h-9 px-3 rounded-xl border" />
            <input required placeholder="KPI Summary" value={reviewForm.kpiScoreSummary} onChange={(e) => setReviewForm({ ...reviewForm, kpiScoreSummary: e.target.value })} className="w-full h-9 px-3 rounded-xl border" />
            <textarea required rows={3} placeholder="Manager Feedback" value={reviewForm.managerFeedback} onChange={(e) => setReviewForm({ ...reviewForm, managerFeedback: e.target.value })} className="w-full p-3 rounded-xl border" />
            <select value={reviewForm.rating} onChange={(e) => setReviewForm({ ...reviewForm, rating: e.target.value })} className="w-full h-9 px-3 rounded-xl border font-bold">
              {[5, 4, 3, 2, 1].map((r) => (
                <option key={r} value={r}>Rating: {r} / 5</option>
              ))}
            </select>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-[#0B1F3A] text-[#F5D061] font-extrabold cursor-pointer">Save Monthly Review</button>
          </form>

          <div className="xl:col-span-2 bg-white rounded-2xl border p-5 space-y-3">
            {data.reviews.length === 0 ? (
              <p className="text-xs text-slate-500">No monthly performance reviews recorded yet.</p>
            ) : (
              data.reviews.map((r) => (
                <div key={r.id} className="rounded-xl border border-slate-200 p-4 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-[#0B1F3A]">{r.employeeName} ({r.reviewPeriod})</span>
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-[#FAF8F3] text-[#7A5A0B] border border-[#E6D5A7] font-extrabold">{r.rating} / 5</span>
                      {user && <button type="button" onClick={() => deletePerformanceEntry('REVIEW', r.id, user)} className="p-1 text-rose-600 cursor-pointer"><Trash2 size={13} /></button>}
                    </div>
                  </div>
                  <p className="font-semibold text-slate-700">KPI: {r.kpiScoreSummary}</p>
                  <p className="text-slate-600">{r.managerFeedback}</p>
                  <p className="text-[10.5px] text-slate-400">Reviewed by {r.reviewerName}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {activeTab === 'training' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
          <form onSubmit={handleAddTraining} className="bg-white rounded-2xl border p-5 space-y-3 text-xs">
            <h3 className="text-sm font-extrabold text-[#0B1F3A]">Log Training Completion</h3>
            <EmpSelect value={trainingForm.employeeId} onChange={(v) => setTrainingForm({ ...trainingForm, employeeId: v })} employees={employees} />
            <input required placeholder="Program Name" value={trainingForm.programName} onChange={(e) => setTrainingForm({ ...trainingForm, programName: e.target.value })} className="w-full h-9 px-3 rounded-xl border" />
            <input required placeholder="Provider" value={trainingForm.provider} onChange={(e) => setTrainingForm({ ...trainingForm, provider: e.target.value })} className="w-full h-9 px-3 rounded-xl border" />
            <input type="date" value={trainingForm.completionDate} onChange={(e) => setTrainingForm({ ...trainingForm, completionDate: e.target.value })} className="w-full h-9 px-3 rounded-xl border" />
            <button type="submit" className="w-full py-2.5 rounded-xl bg-[#0B1F3A] text-[#F5D061] font-extrabold cursor-pointer">Save Training</button>
          </form>
          <div className="xl:col-span-2 bg-white rounded-2xl border p-5 space-y-2.5">
            {data.trainings.length === 0 ? (
              <p className="text-xs text-slate-500">No training records recorded yet.</p>
            ) : (
              data.trainings.map((t) => (
                <div key={t.id} className="rounded-xl border p-3 flex justify-between items-center text-xs">
                  <div>
                    <p className="font-extrabold text-[#0B1F3A]">{t.programName}</p>
                    <p className="text-slate-500">{t.employeeName} • {t.provider} • {t.completionDate}</p>
                  </div>
                  {user && <button type="button" onClick={() => deletePerformanceEntry('TRAINING', t.id, user)} className="p-1.5 text-rose-600 cursor-pointer"><Trash2 size={13} /></button>}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {activeTab === 'promotions_salary' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          <div className="bg-white rounded-2xl border p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-[#0B1F3A]">Promotion History ({data.promotions.length})</h3>
            {data.promotions.length === 0 ? (
              <p className="text-xs text-slate-500">No promotions recorded yet (updating an employee designation logs promotion history automatically).</p>
            ) : (
              data.promotions.map((p) => (
                <div key={p.id} className="rounded-xl border p-3 text-xs flex justify-between items-center">
                  <div>
                    <p className="font-extrabold text-[#0B1F3A]">{p.employeeName}</p>
                    <p className="text-slate-600">{p.previousDesignation} → <b>{p.newDesignation}</b> ({p.effectiveDate})</p>
                  </div>
                  {user && <button type="button" onClick={() => deletePerformanceEntry('PROMOTION', p.id, user)} className="p-1 text-rose-600 cursor-pointer"><Trash2 size={13} /></button>}
                </div>
              ))
            )}
          </div>

          <div className="bg-white rounded-2xl border p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-[#0B1F3A]">Live Salary Revision History ({data.salaryRevisions.length})</h3>
            {data.salaryRevisions.length === 0 ? (
              <p className="text-xs text-slate-500">No salary revisions recorded.</p>
            ) : (
              data.salaryRevisions.map((s) => (
                <div key={s.id} className="rounded-xl border p-3 text-xs">
                  <div className="flex justify-between font-bold text-[#0B1F3A]">
                    <span>{s.employeeId} • {s.designation}</span>
                    <span>₹{s.ctcAnnual.toLocaleString('en-IN')}/yr</span>
                  </div>
                  <p className="text-slate-500 mt-0.5">Effective: {s.effectiveFrom} • Basic ₹{s.baseMonthly.toLocaleString('en-IN')} • {s.revisionReason}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {activeTab === 'recognition' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
          <form onSubmit={handleAddRecognition} className="bg-white rounded-2xl border p-5 space-y-3 text-xs">
            <h3 className="text-sm font-extrabold text-[#0B1F3A]">Award Employee Recognition</h3>
            <EmpSelect value={recForm.employeeId} onChange={(v) => setRecForm({ ...recForm, employeeId: v })} employees={employees} />
            <input required placeholder="Award Title" value={recForm.title} onChange={(e) => setRecForm({ ...recForm, title: e.target.value })} className="w-full h-9 px-3 rounded-xl border" />
            <input type="date" value={recForm.awardedDate} onChange={(e) => setRecForm({ ...recForm, awardedDate: e.target.value })} className="w-full h-9 px-3 rounded-xl border" />
            <textarea required rows={3} placeholder="Recognition Notes" value={recForm.notes} onChange={(e) => setRecForm({ ...recForm, notes: e.target.value })} className="w-full p-3 rounded-xl border" />
            <button type="submit" className="w-full py-2.5 rounded-xl bg-[#0B1F3A] text-[#F5D061] font-extrabold cursor-pointer">Record Award</button>
          </form>
          <div className="xl:col-span-2 bg-white rounded-2xl border p-5 space-y-2.5">
            {data.recognitions.length === 0 ? (
              <p className="text-xs text-slate-500">No recognition awards recorded yet.</p>
            ) : (
              data.recognitions.map((r) => (
                <div key={r.id} className="rounded-xl border p-3.5 flex justify-between items-start text-xs">
                  <div>
                    <p className="font-extrabold text-[#0B1F3A]">{r.title} — {r.employeeName}</p>
                    <p className="text-slate-600 mt-0.5">{r.notes}</p>
                    <p className="text-[10.5px] text-slate-400 mt-1">{r.awardedDate} • Awarded by {r.awardedBy}</p>
                  </div>
                  {user && <button type="button" onClick={() => deletePerformanceEntry('RECOGNITION', r.id, user)} className="p-1 text-rose-600 cursor-pointer"><Trash2 size={13} /></button>}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

const EmpSelect: React.FC<{ value: string; onChange: (v: string) => void; employees: Array<{ id: string; name: string }> }> = ({
  value,
  onChange,
  employees,
}) => (
  <select required value={value} onChange={(e) => onChange(e.target.value)} className="w-full h-9 px-3 rounded-xl border font-semibold">
    <option value="">Select Employee</option>
    {employees.map((e) => (
      <option key={e.id} value={e.id}>{e.name} ({e.id})</option>
    ))}
  </select>
);

export default EmployeePerformancePage;
