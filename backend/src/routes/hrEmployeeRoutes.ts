// ──────────────────────────────────────────────────
// Golden Leaf Finance — Centralized HR Employee Management Router
// Enforces JWT Auth, Role-Based Permissions & Branch Scoping
// ──────────────────────────────────────────────────

import { Router } from 'express';
import {
  authenticateToken,
  requireAdminRole,
  requireEmployeeManagementPermission,
} from '../middleware/authMiddleware';
import {
  advanceExitWorkflow,
  createPerformanceRecord,
  initiateExitWorkflow,
  listEmployeeDirectory,
  listEmployeeDocuments,
  listEmployeeLifecycleAudit,
  listExitWorkflows,
  listPerformanceRecords,
  onboardEmployee,
  transferEmployeeBranch,
  updateEmployeeProfile,
  uploadEmployeeDocument,
  verifyEmployeeDocument,
} from '../controllers/hrEmployeeController';

const router = Router();

router.use(authenticateToken);

// Employee Directory & Onboarding (creation and branch assignment strictly Admin-only)
router.get('/directory', requireEmployeeManagementPermission('employee:view'), listEmployeeDirectory);
router.post('/onboard', requireAdminRole, onboardEmployee);
router.put('/:employeeId/profile', requireEmployeeManagementPermission('employee:edit'), updateEmployeeProfile);
router.post('/:employeeId/transfer', requireAdminRole, transferEmployeeBranch);

// Private Employee Documents & KYC Verification (supports self view)
router.get(
  '/:employeeId/documents',
  requireEmployeeManagementPermission('employee:documents', { allowSelfEmployee: true }),
  listEmployeeDocuments
);
router.post(
  '/:employeeId/documents',
  requireEmployeeManagementPermission('employee:documents'),
  uploadEmployeeDocument
);
router.put(
  '/documents/:docId/verify',
  requireEmployeeManagementPermission('employee:kyc_verify'),
  verifyEmployeeDocument
);

// Employee Performance Records
router.get(
  '/:employeeId/performance',
  requireEmployeeManagementPermission('employee:performance', { allowSelfEmployee: true }),
  listPerformanceRecords
);
router.post(
  '/performance',
  requireEmployeeManagementPermission('employee:performance'),
  createPerformanceRecord
);

// Exit & Offboarding Lifecycle
router.get('/exits', requireEmployeeManagementPermission('employee:exit'), listExitWorkflows);
router.post('/exits', requireEmployeeManagementPermission('employee:exit', { allowSelfEmployee: true }), initiateExitWorkflow);
router.put('/exits/:id/advance', requireEmployeeManagementPermission('employee:exit'), advanceExitWorkflow);

// Audit Logs
router.get('/audit-logs', requireEmployeeManagementPermission('employee:reports'), listEmployeeLifecycleAudit);

export default router;
