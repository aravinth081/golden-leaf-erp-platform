// ──────────────────────────────────────────────────
// Golden Leaf Finance — Loan Workflow Notification Store
// Deduplicated role-targeted & branch-scoped notifications across
// CRO -> Credit Manager -> Branch Manager -> Admin -> BM Disbursement
// ──────────────────────────────────────────────────

import { supabase, isSupabaseConfigured } from '../lib/supabase';

function branchMatchesScope(scopeBranchId?: string | null, itemBranchId?: string | null): boolean {
  const s = String(scopeBranchId || '').trim().toLowerCase();
  const b = String(itemBranchId || '').trim().toLowerCase();
  if (!s || s === 'all') return true;
  if (!b) return false;
  if (s === b) return true;
  const sNum = s.replace(/\D/g, '');
  const bNum = b.replace(/\D/g, '');
  return Boolean(sNum && bNum && sNum === bNum);
}

export type WorkflowNotificationTargetRole =
  | 'collection_agent'
  | 'credit_manager'
  | 'branch_manager'
  | 'admin';

export interface LoanWorkflowNotification {
  id: string;
  dedupeKey: string;
  applicationId: string;
  customerId: string;
  customerName: string;
  branchId: string;
  targetRole: WorkflowNotificationTargetRole;
  title: string;
  message: string;
  statusLabel: string;
  actorName: string;
  createdAtIso: string;
  createdAtLabel: string;
  isRead: boolean;
}

const STORAGE_KEY = 'glf_loan_workflow_notifications_v1';
export const LOAN_WORKFLOW_NOTIFICATIONS_EVENT = 'glf-loan-workflow-notifications-updated';

function readStoredNotifications(): LoanWorkflowNotification[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeStoredNotifications(items: LoanWorkflowNotification[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, 200)));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(LOAN_WORKFLOW_NOTIFICATIONS_EVENT));
    }
  } catch {
    // ignore storage errors
  }
}

export function emitLoanWorkflowNotification(params: {
  dedupeKey: string;
  applicationId: string;
  customerId: string;
  customerName: string;
  branchId: string;
  targetRole: WorkflowNotificationTargetRole;
  title: string;
  message: string;
  statusLabel: string;
  actorName: string;
}): LoanWorkflowNotification | null {
  const existing = readStoredNotifications();
  if (existing.some((n) => n.dedupeKey === params.dedupeKey)) {
    return null;
  }

  const now = new Date();
  const item: LoanWorkflowNotification = {
    id: `LWN-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    dedupeKey: params.dedupeKey,
    applicationId: params.applicationId,
    customerId: params.customerId,
    customerName: params.customerName,
    branchId: params.branchId,
    targetRole: params.targetRole,
    title: params.title,
    message: params.message,
    statusLabel: params.statusLabel,
    actorName: params.actorName,
    createdAtIso: now.toISOString(),
    createdAtLabel: now.toLocaleString('en-IN'),
    isRead: false,
  };

  const next = [item, ...existing].slice(0, 200);
  writeStoredNotifications(next);

  if (isSupabaseConfigured() && supabase) {
    supabase
      .from('documents')
      .upsert({
        collection: 'loan_workflow_notifications',
        id: item.id,
        data: item,
        is_deleted: false,
        created_at: item.createdAtIso,
        updated_at: item.createdAtIso,
      })
      .then(
        () => {},
        () => {}
      );
  }

  return item;
}

export function getNotificationsForRole(
  role?: string | null,
  branchId?: string | null
): LoanWorkflowNotification[] {
  const normRole = String(role || '').trim().toLowerCase();
  const mappedRole: WorkflowNotificationTargetRole | null =
    normRole === 'admin' || normRole === 'super_admin'
      ? 'admin'
      : normRole === 'branch_manager' || normRole === 'bm'
      ? 'branch_manager'
      : normRole === 'credit_manager' || normRole === 'cm'
      ? 'credit_manager'
      : normRole === 'collection_agent' || normRole === 'cro' || normRole === 'agent' || normRole === 'field_officer'
      ? 'collection_agent'
      : null;

  if (!mappedRole) return [];

  const all = readStoredNotifications();
  return all.filter((item) => {
    if (item.targetRole !== mappedRole) return false;
    if (
      mappedRole !== 'admin' &&
      branchId &&
      branchId !== 'all' &&
      item.branchId &&
      !branchMatchesScope(branchId, item.branchId)
    ) {
      return false;
    }
    return true;
  });
}

export function markWorkflowNotificationRead(id: string): void {
  const all = readStoredNotifications();
  const next = all.map((n) => (n.id === id ? { ...n, isRead: true } : n));
  writeStoredNotifications(next);
}

export function markAllWorkflowNotificationsRead(role?: string | null, branchId?: string | null): void {
  const visibleIds = new Set(getNotificationsForRole(role, branchId).map((n) => n.id));
  if (visibleIds.size === 0) return;
  const next = readStoredNotifications().map((n) =>
    visibleIds.has(n.id) ? { ...n, isRead: true } : n
  );
  writeStoredNotifications(next);
}
