// ──────────────────────────────────────────────────
// Golden Leaf Finance — Employee Resignation & Exit Clearance Service
// Role-Based Multi-Stage Approval Pipelines:
// • CRO:            Stage 1 (BM) → Stage 2 (HR) → Stage 3 (Admin) → Stage 4 (HR Final)
// • Branch Manager: Stage 1 (BM) → Stage 2 (HR) → Stage 3 (Admin) → Stage 4 (HR Final)
// • Credit Manager: Stage 1 (CM) → Stage 2 (HR) → Stage 3 (Admin) → Stage 4 (HR Final)
// • HR Official:    1-Step Final Approval (HR Submit → Admin Final Approval Only)
// ──────────────────────────────────────────────────

import {
  type ResignationRecord,
  type ResignationStatus,
  type ResignationCategory,
  type ResignationPortfolioItem,
  type ResignationWorkflowType,
} from '../types/resignation.types';
import { type UserRole } from '../types';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { filterVisibleRecordsForActor } from '../utils/adminVisibility';
import {
  auditAndRemediateExistingRelievedEmployees,
  executeAtomicRelievingDeactivation,
  getTodayISTIsoDate,
} from './employeeOffboardingSecurityService';

const STORAGE_KEY = 'glf_resignation_records_v2';

export const INITIAL_RESIGNATIONS: ResignationRecord[] = [];

export function isHRRole(role?: string | null): boolean {
  const normalized = (role || '').toString().toLowerCase().trim();
  return normalized === 'hr_payroll_manager' || normalized === 'hr';
}

export function isResignationRelievedStatus(status?: string | null): boolean {
  return status === 'FINAL_APPROVED_RELIEVED' || status === 'STAGE_3_APPROVED_RELIEVED';
}

export function resolveWorkflowType(role: UserRole): ResignationWorkflowType {
  if (role === 'branch_manager') return 'BM_FOUR_STAGE';
  if (role === 'credit_manager') return 'CM_FOUR_STAGE';
  if (isHRRole(role)) return 'HR_ONE_STEP';
  return 'CRO_FOUR_STAGE';
}

export function getWorkflowTypeForRecord(record: Pick<ResignationRecord, 'workflowType' | 'role'>): ResignationWorkflowType {
  return record.workflowType || resolveWorkflowType(record.role);
}

export interface ResignationWorkflowStepView {
  stageNumber: number;
  title: string;
  roleLabel: string;
  subtitle: string;
  isCompleted: boolean;
  isCurrent: boolean;
  approvedBy?: string;
  approvedAt?: string;
}

export function getWorkflowStepsForRecord(
  record: Pick<ResignationRecord, 'workflowType' | 'role' | 'status' | 'stage1' | 'stage2' | 'stage3' | 'stage4' | 'employeeName' | 'initiationDate'>
): ResignationWorkflowStepView[] {
  const wf = getWorkflowTypeForRecord(record);
  const isRelieved = isResignationRelievedStatus(record.status);

  if (wf === 'HR_ONE_STEP') {
    const adminApproved = Boolean(record.stage3?.isApproved || isRelieved);
    return [
      {
        stageNumber: 1,
        title: 'Admin Final Approval (1-Step)',
        roleLabel: 'Admin',
        subtitle: adminApproved
          ? `Approved by ${record.stage3?.approvedBy || 'Admin'} • Ref: ${record.stage3?.officialRelievingLetterRefNo || 'Issued'}`
          : 'Submitted by HR — Awaiting Admin Approval Only',
        isCompleted: adminApproved,
        isCurrent: record.status === 'PENDING_ADMIN_SINGLE_STEP',
        approvedBy: record.stage3?.approvedBy,
        approvedAt: record.stage3?.approvedAt,
      },
    ];
  }

  const stage1Title =
    wf === 'BM_FOUR_STAGE'
      ? 'Stage 1: BM Role'
      : wf === 'CM_FOUR_STAGE'
      ? 'Stage 1: CM Role'
      : 'Stage 1: BM Role Approval';

  const stage1Sub = record.stage1?.isApproved
    ? record.stage1.isSelfInitiatedStage1
      ? `Submitted by ${record.employeeName} on ${record.initiationDate}`
      : `Accepted by BM (${record.stage1.approvedBy || 'Branch Manager'}) • Handover: ${record.stage1.replacementEmployeeName || record.stage1.replacementEmployeeId || 'Cleared'}`
    : 'Awaiting Branch Manager acceptance & handover';

  const stage2Done = Boolean(record.stage2?.isApproved);
  const stage3Done = Boolean(record.stage3?.isApproved);
  const stage4Done = Boolean(record.stage4?.isApproved || isRelieved);

  return [
    {
      stageNumber: 1,
      title: stage1Title,
      roleLabel: wf === 'CM_FOUR_STAGE' ? 'Credit Manager' : 'Branch Manager',
      subtitle: stage1Sub,
      isCompleted: Boolean(record.stage1?.isApproved),
      isCurrent: record.status === 'SUBMITTED_STAGE_1_PENDING',
      approvedBy: record.stage1?.approvedBy,
      approvedAt: record.stage1?.approvedAt,
    },
    {
      stageNumber: 2,
      title: 'Stage 2: HR Approval',
      roleLabel: 'HR Department',
      subtitle: stage2Done
        ? `Accepted by ${record.stage2.approvedBy || 'HR'} — Forwarded to Admin`
        : record.status === 'STAGE_1_APPROVED_STAGE_2_PENDING'
        ? 'Awaiting HR acceptance to move to Admin'
        : 'Locked until Stage 1 completes',
      isCompleted: stage2Done,
      isCurrent: record.status === 'STAGE_1_APPROVED_STAGE_2_PENDING',
      approvedBy: record.stage2?.approvedBy,
      approvedAt: record.stage2?.approvedAt,
    },
    {
      stageNumber: 3,
      title: 'Stage 3: Admin Approval',
      roleLabel: 'Admin',
      subtitle: stage3Done
        ? `Accepted by ${record.stage3.approvedBy || 'Admin'} — Returned to HR Final`
        : record.status === 'STAGE_2_APPROVED_STAGE_3_PENDING'
        ? 'Awaiting Admin acceptance to move to Stage 4 HR'
        : 'Locked until HR accepts Stage 2',
      isCompleted: stage3Done,
      isCurrent: record.status === 'STAGE_2_APPROVED_STAGE_3_PENDING',
      approvedBy: record.stage3?.approvedBy,
      approvedAt: record.stage3?.approvedAt,
    },
    {
      stageNumber: 4,
      title: 'Stage 4: HR Final Resignation',
      roleLabel: 'HR Final Clearance',
      subtitle: stage4Done
        ? `Finalized by ${record.stage4?.approvedBy || 'HR'} • Ref: ${record.stage4?.officialRelievingLetterRefNo || record.stage3?.officialRelievingLetterRefNo || 'Issued'}`
        : record.status === 'STAGE_3_APPROVED_STAGE_4_PENDING'
        ? 'Returned to HR — Awaiting Final Resignation Approval'
        : 'Locked until Admin accepts Stage 3',
      isCompleted: stage4Done,
      isCurrent: record.status === 'STAGE_3_APPROVED_STAGE_4_PENDING',
      approvedBy: record.stage4?.approvedBy,
      approvedAt: record.stage4?.approvedAt,
    },
  ];
}

function assertNotSelfApproval(record: ResignationRecord, actorEmpId?: string, actorUid?: string) {
  if (actorUid && record.userUid && actorUid === record.userUid) {
    throw new Error('Self-approval is not permitted. Another authorized approver must process this stage.');
  }
  if (actorEmpId && record.employeeId && actorEmpId.toLowerCase() === record.employeeId.toLowerCase()) {
    throw new Error('Self-approval is not permitted. Another authorized approver must process this stage.');
  }
}

class ResignationService {
  private records: ResignationRecord[] = [];

  constructor() {
    this.loadState();
  }

  private normalizeRecord(raw: any): ResignationRecord {
    const role = (raw.role || 'collection_agent') as UserRole;
    const workflowType = raw.workflowType || resolveWorkflowType(role);
    return {
      ...raw,
      workflowType,
      stage4: raw.stage4 || {
        isApproved: raw.status === 'STAGE_3_APPROVED_RELIEVED',
        fnfFinalized: raw.status === 'STAGE_3_APPROVED_RELIEVED',
        loginDeactivated: Boolean(raw.stage3?.loginDeactivated),
        officialRelievingLetterRefNo: raw.stage3?.officialRelievingLetterRefNo,
      },
    };
  }

  public reconcileScheduledRelievings(todayIso: string = getTodayISTIsoDate()): number {
    let transitioned = 0;
    let changed = false;
    for (const r of this.records) {
      if (!r) continue;
      if (
        r.status === 'SCHEDULED_RELIEVING' ||
        r.status === 'RESIGNATION_APPROVED_NOTICE_PERIOD'
      ) {
        const effectiveDate = r.effectiveRelievingDate || r.finalLastWorkingDay;
        if (effectiveDate && todayIso >= effectiveDate) {
          const nowDisplay = new Date().toLocaleString('en-IN');
          r.status = 'FINAL_APPROVED_RELIEVED';
          r.relievedTimestampIso = new Date().toISOString();
          if (r.stage4) {
            r.stage4 = {
              ...r.stage4,
              loginDeactivated: true,
              relievedAt: nowDisplay,
            };
          }
          if (r.stage3) {
            r.stage3 = {
              ...r.stage3,
              loginDeactivated: true,
              relievedAt: nowDisplay,
            };
          }
          r.updatedAt = nowDisplay;
          this.deactivateEmployeeLogin(r.employeeId, r, 'SCHEDULED_RELIEVING_AUTO_TRANSITION');
          changed = true;
          transitioned += 1;
        }
      }
    }
    if (changed) {
      this.saveState();
    }
    return transitioned;
  }

  private loadState() {
    try {
      if (typeof localStorage !== 'undefined') {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored) {
          const parsed = JSON.parse(stored);
          this.records = Array.isArray(parsed) ? parsed.map((r) => this.normalizeRecord(r)) : [];
        } else {
          this.records = [];
        }
      }
    } catch {
      this.records = [];
    }

    // Immediate startup reconciliation & existing relieved-employee audit
    this.reconcileScheduledRelievings();
    try {
      auditAndRemediateExistingRelievedEmployees('RESIGNATION_SERVICE_INIT');
    } catch (e) {
      console.warn('[OffboardingSecurity] Init audit warning:', e);
    }

    if (typeof window !== 'undefined' && isSupabaseConfigured() && supabase) {
      void (async () => {
        try {
          const { data: rows, error } = await supabase!
            .from('documents')
            .select('data')
            .eq('collection', 'resignations')
            .eq('is_deleted', false);
          if (!error && Array.isArray(rows) && rows.length > 0) {
            const cloudRecords = rows
              .map((r: any) => r.data)
              .filter(Boolean)
              .map((r: any) => this.normalizeRecord(r));
            this.records = cloudRecords;
            try {
              localStorage.setItem(STORAGE_KEY, JSON.stringify(cloudRecords));
            } catch {}
            this.reconcileScheduledRelievings();
            auditAndRemediateExistingRelievedEmployees('RESIGNATION_CLOUD_SYNC_AUDIT');
            window.dispatchEvent(new Event('glf_resignation_updated'));
          }
        } catch (e: unknown) {
          console.warn('[Supabase] Failed to fetch resignations:', e);
        }
      })();
    }
  }

  private async saveState() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.records));
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('glf_resignation_updated'));
      }
    } catch (e) {
      console.error('Failed to save resignation state:', e);
    }

    if (typeof window !== 'undefined' && isSupabaseConfigured() && supabase && this.records.length > 0) {
      try {
        const upsertRows = this.records.map((r) => ({
          collection: 'resignations',
          id: r.id,
          data: r,
          is_deleted: false,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }));
        const { error } = await supabase.from('documents').upsert(upsertRows);
        if (error) {
          console.warn('[Supabase] Resignation save error:', error.message);
        }
      } catch (err) {
        console.warn('[Supabase] Resignation save network error:', err);
      }
    }
  }

  public getResignations(actorRole?: string | null): ResignationRecord[] {
    return filterVisibleRecordsForActor([...this.records], actorRole, undefined, {
      allowWhenUnauthenticated: true,
    });
  }

  public getResignationById(id: string): ResignationRecord | undefined {
    return this.records.find((r) => r.id.toLowerCase() === id.toLowerCase());
  }

  public getResignationByEmployeeId(empId: string, userUid?: string): ResignationRecord | undefined {
    return this.records.find(
      (r) =>
        r.status !== 'WITHDRAWN' &&
        r.status !== 'REJECTED' &&
        ((userUid && r.userUid && r.userUid === userUid) ||
          r.employeeId.toLowerCase() === empId.toLowerCase())
    );
  }

  // Notice Period Norm by Role: CRO = 30, CM/HR = 60, BM = 90
  public getNoticeDaysForRole(role: UserRole): 30 | 60 | 90 {
    switch (role) {
      case 'collection_agent':
        return 30;
      case 'credit_manager':
      case 'hr_payroll_manager':
      case 'accountant':
      case 'auditor':
        return 60;
      case 'branch_manager':
      case 'area_manager':
        return 90;
      default:
        return 60;
    }
  }

  // Calculate Last Working Day skipping Sundays
  public calculateEstimatedLastWorkingDay(startDateStr: string, requiredWorkingDays: number): string {
    const d = new Date(startDateStr);
    if (isNaN(d.getTime())) return startDateStr;

    let daysCounted = 0;
    while (daysCounted < requiredWorkingDays) {
      d.setDate(d.getDate() + 1);
      const dayOfWeek = d.getDay(); // 0 is Sunday
      if (dayOfWeek !== 0) {
        daysCounted++;
      }
    }
    return d.toISOString().slice(0, 10);
  }

  // Employee Self-Service: Submit Resignation
  public submitResignation(data: {
    employeeId: string;
    userUid?: string;
    employeeName: string;
    designation: 'Customer Relationship Officer (CRO)' | 'Credit Manager' | 'HR Official' | 'Branch Manager';
    role: UserRole;
    branchId: string;
    branchName: string;
    dateOfJoining: string;
    category: ResignationCategory;
    reason: string;
    handoverNotes?: string;
    proposedLastWorkingDay?: string;
    emergencyMedicalRefNo?: string;
    emergencyHospitalDetails?: string;
    emergencyProofDocUrl?: string;
  }): ResignationRecord {
    const existingActive = this.getResignationByEmployeeId(data.employeeId, data.userUid);
    if (existingActive) {
      throw new Error(`An active resignation request (${existingActive.id}) already exists.`);
    }

    const year = new Date().getFullYear();
    const count = this.records.length + 1;
    const newId = `GLF/EXIT/${year}/${count.toString().padStart(3, '0')}`;
    const today = new Date().toISOString().slice(0, 10);
    const nowDisplay = new Date().toLocaleString('en-IN');
    const noticeDays = this.getNoticeDaysForRole(data.role);
    const calculatedLWD =
      data.category === 'IMMEDIATE_EMERGENCY'
        ? today
        : this.calculateEstimatedLastWorkingDay(today, noticeDays);
    const finalLWD = data.proposedLastWorkingDay?.trim() || calculatedLWD;

    const workflowType = resolveWorkflowType(data.role);
    const isSelfStage1Role = workflowType === 'BM_FOUR_STAGE' || workflowType === 'CM_FOUR_STAGE';
    const isHROneStep = workflowType === 'HR_ONE_STEP';

    const initialStatus: ResignationStatus = isHROneStep
      ? 'PENDING_ADMIN_SINGLE_STEP'
      : isSelfStage1Role
      ? 'STAGE_1_APPROVED_STAGE_2_PENDING'
      : 'SUBMITTED_STAGE_1_PENDING';

    const initialPortfolio: ResignationPortfolioItem[] = [];

    const newRecord: ResignationRecord = {
      id: newId,
      employeeId: data.employeeId,
      userUid: data.userUid,
      employeeName: data.employeeName,
      designation: data.designation,
      role: data.role,
      workflowType,
      branchId: data.branchId,
      branchName: data.branchName,
      dateOfJoining: data.dateOfJoining || '2024-01-01',
      initiationDate: today,
      resignationDate: today,
      category: data.category,
      roleNoticeRequirementDays: noticeDays,
      actualWorkingDaysServed: 1,
      finalLastWorkingDay: finalLWD,
      reason: data.reason.trim(),
      handoverNotes: data.handoverNotes?.trim() || undefined,
      emergencyMedicalRefNo: data.emergencyMedicalRefNo,
      emergencyHospitalDetails: data.emergencyHospitalDetails,
      emergencyProofDocUrl: data.emergencyProofDocUrl,
      status: initialStatus,
      stage1: isSelfStage1Role
        ? {
            isApproved: true,
            isSelfInitiatedStage1: true,
            stage1Label: workflowType === 'BM_FOUR_STAGE' ? 'Stage 1: BM Role' : 'Stage 1: CM Role',
            approvedBy: data.employeeName,
            approvedAt: nowDisplay,
            comments:
              data.handoverNotes?.trim() ||
              `${workflowType === 'BM_FOUR_STAGE' ? 'Branch Manager' : 'Credit Manager'} resignation & handover submitted.`,
            portfolioReassigned: true,
            replacementEmployeeId: 'PENDING-HR-COORD',
            replacementEmployeeName: 'Handover Scope Declared',
            transferredItemsCount: 0,
            reassignedRouteDetails: data.handoverNotes?.trim() || 'Branch handover declared by applicant',
            fieldCashZeroDuesConfirmed: true,
            receiptBooksSurrendered: true,
            vaultKeysAppraisalFilesHandedOver: true,
          }
        : {
            isApproved: false,
            portfolioReassigned: false,
            transferredItemsCount: 0,
            fieldCashZeroDuesConfirmed: false,
            receiptBooksSurrendered: false,
            vaultKeysAppraisalFilesHandedOver: false,
          },
      stage2: {
        isApproved: false,
        workingDaysServedVerified: false,
        medicalEmergencyWaiverApproved: false,
        companyIdCardAssetsReturned: false,
        leaveOdFnfSettlementCalculated: false,
      },
      stage3: {
        isApproved: false,
        loginDeactivated: false,
      },
      stage4: {
        isApproved: false,
        fnfFinalized: false,
        loginDeactivated: false,
      },
      activePortfolioItems: initialPortfolio,
      createdAt: nowDisplay,
      updatedAt: nowDisplay,
    };

    this.records.unshift(newRecord);
    this.saveState();
    return newRecord;
  }

  // ─── Stage 1 (CRO Only): Branch Manager Portfolio Reassignment & Clearance Gate ───
  public reassignPortfolioAndApproveStage1(
    resignationId: string,
    replacementEmployeeId: string,
    replacementEmployeeName: string,
    approverName: string,
    comments: string,
    routeDetails?: string,
    actorRole?: UserRole,
    actorEmpId?: string,
    actorUid?: string
  ): ResignationRecord {
    const record = this.getResignationById(resignationId);
    if (!record) throw new Error('Resignation record not found');

    if (record.status !== 'SUBMITTED_STAGE_1_PENDING') {
      throw new Error('This resignation is not pending Stage 1 Branch Manager approval.');
    }

    if (actorRole && actorRole !== 'branch_manager' && actorRole !== 'admin') {
      throw new Error('Only the Branch Manager can approve Stage 1 handover clearance.');
    }
    assertNotSelfApproval(record, actorEmpId, actorUid);

    const transferredCount = record.activePortfolioItems.length;

    record.stage1 = {
      isApproved: true,
      isSelfInitiatedStage1: false,
      stage1Label: 'Stage 1: BM Role Approval',
      approvedBy: approverName,
      approvedAt: new Date().toLocaleString('en-IN'),
      comments: comments.trim() || 'Portfolio reassignment and handover clearances accepted by BM.',
      portfolioReassigned: true,
      replacementEmployeeId: replacementEmployeeId || 'BRANCH-POOL',
      replacementEmployeeName: replacementEmployeeName || 'Branch Custody Pool',
      transferredItemsCount: transferredCount,
      reassignedRouteDetails: routeDetails || 'Branch operational territory handover',
      fieldCashZeroDuesConfirmed: true,
      receiptBooksSurrendered: true,
      vaultKeysAppraisalFilesHandedOver: true,
    };

    record.activePortfolioItems = [];
    record.status = 'STAGE_1_APPROVED_STAGE_2_PENDING';
    record.updatedAt = new Date().toLocaleString('en-IN');

    this.saveState();
    return record;
  }

  // ─── Stage 2: HR Review & Acceptance Gate (Moves to Stage 3 Admin ONLY when HR accepts) ───
  public approveStage2HR(
    resignationId: string,
    approverName: string,
    comments: string,
    isMedicalWaiver: boolean = false,
    actorRole?: UserRole,
    actorEmpId?: string,
    actorUid?: string
  ): ResignationRecord {
    const record = this.getResignationById(resignationId);
    if (!record) throw new Error('Resignation record not found');

    if (getWorkflowTypeForRecord(record) === 'HR_ONE_STEP') {
      throw new Error('HR resignations follow a 1-step Admin-only approval flow and skip Stage 2.');
    }

    if (!record.stage1.isApproved || record.status !== 'STAGE_1_APPROVED_STAGE_2_PENDING') {
      throw new Error('Stage 1 must be completed before HR can accept Stage 2.');
    }

    if (actorRole && !isHRRole(actorRole)) {
      throw new Error('Only HR Department can accept Stage 2 and forward the request to Admin.');
    }
    assertNotSelfApproval(record, actorEmpId, actorUid);

    const isWorkingDaysComplete = record.actualWorkingDaysServed >= record.roleNoticeRequirementDays;

    record.stage2 = {
      isApproved: true,
      approvedBy: approverName,
      approvedAt: new Date().toLocaleString('en-IN'),
      comments: comments.trim() || 'Stage 2 accepted by HR and forwarded to Admin for Stage 3 approval.',
      workingDaysServedVerified: isWorkingDaysComplete,
      medicalEmergencyWaiverApproved: isMedicalWaiver,
      companyIdCardAssetsReturned: true,
      leaveOdFnfSettlementCalculated: true,
    };

    record.status = 'STAGE_2_APPROVED_STAGE_3_PENDING';
    record.updatedAt = new Date().toLocaleString('en-IN');

    this.saveState();
    return record;
  }

  // ─── Stage 3: Admin Acceptance (Moves 4-stage to Stage 4 HR Final; approves HR 1-step immediately) ───
  public approveStage3Admin(
    resignationId: string,
    approverName: string,
    comments: string,
    actorRole?: UserRole,
    actorEmpId?: string,
    actorUid?: string
  ): ResignationRecord {
    const record = this.getResignationById(resignationId);
    if (!record) throw new Error('Resignation record not found');

    if (actorRole && actorRole !== 'admin') {
      throw new Error('Only Admin can approve this stage.');
    }
    assertNotSelfApproval(record, actorEmpId, actorUid);

    const wf = getWorkflowTypeForRecord(record);
    const nowDisplay = new Date().toLocaleString('en-IN');

    // Case A: HR 1-Step Approval → Directly Relieved upon Admin Approval
    if (wf === 'HR_ONE_STEP' || record.status === 'PENDING_ADMIN_SINGLE_STEP') {
      if (record.status !== 'PENDING_ADMIN_SINGLE_STEP') {
        throw new Error('HR 1-step resignation is not pending Admin approval.');
      }

      const year = new Date().getFullYear();
      const relSeq = this.records.filter((r) => isResignationRelievedStatus(r.status)).length + 1;
      const relievingRefNo = `GLF/HR/REL/${year}/${relSeq.toString().padStart(3, '0')}`;
      const effectiveDate = getTodayISTIsoDate();

      record.stage3 = {
        isApproved: true,
        approvedBy: approverName,
        approvedAt: nowDisplay,
        comments: comments.trim() || 'HR 1-Step Resignation approved by Admin. Official exit finalized.',
        loginDeactivated: true,
        relievedAt: nowDisplay,
        officialRelievingLetterRefNo: relievingRefNo,
      };
      record.stage4 = {
        isApproved: true,
        approvedBy: approverName,
        approvedAt: nowDisplay,
        comments: 'Completed under 1-Step Admin Approval.',
        fnfFinalized: true,
        loginDeactivated: true,
        relievedAt: nowDisplay,
        officialRelievingLetterRefNo: relievingRefNo,
      };
      record.effectiveRelievingDate = effectiveDate;
      record.relievedTimestampIso = new Date().toISOString();
      record.status = 'FINAL_APPROVED_RELIEVED';
      record.updatedAt = nowDisplay;

      this.deactivateEmployeeLogin(record.employeeId, record, actorUid || approverName);
      this.saveState();
      return record;
    }

    // Case B: 4-Stage Pipeline (BM / CM / CRO) → Advances to Stage 4 HR Final
    if (!record.stage1.isApproved || !record.stage2.isApproved || record.status !== 'STAGE_2_APPROVED_STAGE_3_PENDING') {
      throw new Error('Stage 1 and Stage 2 (HR acceptance) must be completed before Admin Stage 3 approval.');
    }

    record.stage3 = {
      isApproved: true,
      approvedBy: approverName,
      approvedAt: nowDisplay,
      comments: comments.trim() || 'Stage 3 approved by Admin. Returned to HR for Stage 4 final resignation release.',
      loginDeactivated: false,
    };

    record.status = 'STAGE_3_APPROVED_STAGE_4_PENDING';
    record.updatedAt = nowDisplay;

    this.saveState();
    return record;
  }

  // ─── Stage 4: HR Final Verification, Effective Relieving Date Check & Login Deactivation ───
  public approveStage4HRFinal(
    resignationId: string,
    approverName: string,
    comments: string,
    actorRole?: UserRole,
    actorEmpId?: string,
    actorUid?: string,
    options?: {
      effectiveRelievingDate?: string;
      scheduleForFutureLwd?: boolean;
    }
  ): ResignationRecord {
    const record = this.getResignationById(resignationId);
    if (!record) throw new Error('Resignation record not found');

    if (getWorkflowTypeForRecord(record) === 'HR_ONE_STEP') {
      throw new Error('HR resignations are finalized directly by Admin approval.');
    }

    if (
      !record.stage3.isApproved ||
      (record.status !== 'STAGE_3_APPROVED_STAGE_4_PENDING' &&
        record.status !== 'SCHEDULED_RELIEVING' &&
        record.status !== 'RESIGNATION_APPROVED_NOTICE_PERIOD')
    ) {
      throw new Error('Stage 3 Admin approval must be completed before HR Stage 4 final release.');
    }

    if (actorRole && !isHRRole(actorRole)) {
      throw new Error('Only HR Department can issue Stage 4 final resignation clearance.');
    }
    assertNotSelfApproval(record, actorEmpId, actorUid);

    const year = new Date().getFullYear();
    const relSeq = this.records.filter((r) => isResignationRelievedStatus(r.status)).length + 1;
    const relievingRefNo = `GLF/HR/REL/${year}/${relSeq.toString().padStart(3, '0')}`;
    const nowDisplay = new Date().toLocaleString('en-IN');
    const todayIso = getTodayISTIsoDate();
    const effectiveRelievingDate = options?.effectiveRelievingDate || todayIso;
    const isFutureScheduled =
      Boolean(options?.scheduleForFutureLwd) && effectiveRelievingDate > todayIso;

    record.effectiveRelievingDate = effectiveRelievingDate;

    if (isFutureScheduled) {
      record.stage4 = {
        isApproved: true,
        approvedBy: approverName,
        approvedAt: nowDisplay,
        comments:
          comments.trim() ||
          `Resignation approved by HR. Employee remains in notice period until effective relieving date (${effectiveRelievingDate}).`,
        fnfFinalized: true,
        loginDeactivated: false,
        officialRelievingLetterRefNo: relievingRefNo,
      };
      record.scheduledRelievingApprovedAt = new Date().toISOString();
      record.status = 'SCHEDULED_RELIEVING';
      record.updatedAt = nowDisplay;
      this.saveState();
      return record;
    }

    record.stage4 = {
      isApproved: true,
      approvedBy: approverName,
      approvedAt: nowDisplay,
      comments: comments.trim() || 'Stage 4 final verification completed by HR. Official resignation granted.',
      fnfFinalized: true,
      loginDeactivated: true,
      relievedAt: nowDisplay,
      officialRelievingLetterRefNo: relievingRefNo,
    };

    record.stage3 = {
      ...record.stage3,
      loginDeactivated: true,
      relievedAt: nowDisplay,
      officialRelievingLetterRefNo: relievingRefNo,
    };

    record.relievedTimestampIso = new Date().toISOString();
    record.status = 'FINAL_APPROVED_RELIEVED';
    record.updatedAt = nowDisplay;

    this.deactivateEmployeeLogin(record.employeeId, record, actorUid || approverName);
    this.saveState();
    return record;
  }

  // Reject at active pending stage
  public rejectResignationStage(
    resignationId: string,
    approverName: string,
    approverRoleLabel: string,
    reason: string,
    actorRole?: UserRole,
    actorEmpId?: string,
    actorUid?: string
  ): ResignationRecord {
    const record = this.getResignationById(resignationId);
    if (!record) throw new Error('Resignation record not found');

    if (isResignationRelievedStatus(record.status) || record.status === 'WITHDRAWN' || record.status === 'REJECTED') {
      throw new Error('This resignation cannot be rejected in its current state.');
    }

    assertNotSelfApproval(record, actorEmpId, actorUid);

    if (actorRole) {
      if (record.status === 'SUBMITTED_STAGE_1_PENDING' && actorRole !== 'branch_manager' && actorRole !== 'admin') {
        throw new Error('Only Branch Manager can process Stage 1.');
      }
      if (
        (record.status === 'STAGE_1_APPROVED_STAGE_2_PENDING' || record.status === 'STAGE_3_APPROVED_STAGE_4_PENDING') &&
        !isHRRole(actorRole)
      ) {
        throw new Error('Only HR Department can process this stage.');
      }
      if (
        (record.status === 'STAGE_2_APPROVED_STAGE_3_PENDING' || record.status === 'PENDING_ADMIN_SINGLE_STEP') &&
        actorRole !== 'admin'
      ) {
        throw new Error('Only Admin can process this stage.');
      }
    }

    const nowDisplay = new Date().toLocaleString('en-IN');
    record.rejectionInfo = {
      rejectedBy: approverName,
      rejectedRole: approverRoleLabel,
      rejectedAt: nowDisplay,
      reason: reason.trim() || 'Rejected by approving authority.',
      stage: record.status,
    };
    record.status = 'REJECTED';
    record.updatedAt = nowDisplay;

    this.saveState();
    return record;
  }

  // Deactivate login atomically across staff_users, employee master, HR profile, sessions, attendance & audit trail
  private deactivateEmployeeLogin(
    employeeId: string,
    record?: ResignationRecord,
    authorizedBy: string = 'HR'
  ) {
    try {
      executeAtomicRelievingDeactivation({
        employeeId,
        userUid: record?.userUid,
        employeeName: record?.employeeName || employeeId,
        resignationReference: record?.id || `EXIT-${employeeId}`,
        relievingRef:
          record?.stage4?.officialRelievingLetterRefNo ||
          record?.stage3?.officialRelievingLetterRefNo,
        effectiveRelievingDate:
          record?.effectiveRelievingDate || record?.finalLastWorkingDay || getTodayISTIsoDate(),
        previousRoles: record?.role ? [String(record.role)] : undefined,
        revokedBranchId: record?.branchId || null,
        replacementEmployeeId: record?.stage1?.replacementEmployeeId,
        hasUnresolvedResponsibilities:
          Array.isArray(record?.activePortfolioItems) && record.activePortfolioItems.length > 0,
        authorizedBy,
      });
    } catch (e) {
      console.error('Failed to deactivate employee login:', e);
    }
  }

  // Resignation Withdrawal
  public withdrawResignation(resignationId: string, reason: string): ResignationRecord {
    const record = this.getResignationById(resignationId);
    if (!record) throw new Error('Resignation record not found');

    if (isResignationRelievedStatus(record.status)) {
      throw new Error('Cannot withdraw resignation after final resignation approval and relieving.');
    }

    record.status = 'WITHDRAWN';
    record.withdrawnAt = new Date().toLocaleString('en-IN');
    record.withdrawalReason = reason.trim();
    record.updatedAt = new Date().toLocaleString('en-IN');

    this.saveState();
    return record;
  }

  // Demo utility: increment working days served
  public incrementWorkingDay(resignationId: string): ResignationRecord {
    const record = this.getResignationById(resignationId);
    if (!record) throw new Error('Resignation record not found');

    if (record.actualWorkingDaysServed < record.roleNoticeRequirementDays) {
      record.actualWorkingDaysServed += 1;
      record.updatedAt = new Date().toLocaleString('en-IN');
      this.saveState();
    }
    return record;
  }
}

export const resignationService = new ResignationService();
