// ──────────────────────────────────────────────────
// Golden Leaf Finance — Multi-Branch Loan Routes
// Consolidated viewing ('all') + strict physical branch enforcement on mutations
// ──────────────────────────────────────────────────

import { Router } from 'express';
import {
  authenticateToken,
  forbidHRFinancialOrMutationRole,
  requireAdminRole,
} from '../middleware/authMiddleware';
import {
  createBusinessLoanGuardHandler,
  createCollectionEntryGuardHandler,
  createGoldAppraisalGuardHandler,
  getAuthorizedBranchesHandler,
  getModulePendingCountsHandler,
  listBusinessLoansByScopeHandler,
  listCollectionsByScopeHandler,
  listGoldLoansByScopeHandler,
  listGroupLoansByScopeHandler,
} from '../controllers/loanBranchController';
import {
  adminApproveActionHandler,
  bmDisburseActionHandler,
  bmVerifyActionHandler,
  cmStageActionHandler,
  returnForCorrectionHandler,
} from '../controllers/loanApprovalWorkflowController';
import {
  createRateSlabHandler,
  listRateAuditLogsHandler,
  listRateHistoryHandler,
  listRateSlabsHandler,
  resetRateDefaultsHandler,
  resolveAndCalculateRateHandler,
  saveApprovedBaselineHandler,
  toggleRateSlabStatusHandler,
  updateRateSlabHandler,
} from '../controllers/loanRateConfigController';

const router = Router();

router.use(authenticateToken);

router.get('/branches', getAuthorizedBranchesHandler);
router.get('/pending-counts', getModulePendingCountsHandler);
router.get('/collections', listCollectionsByScopeHandler);
router.get('/gold', listGoldLoansByScopeHandler);
router.get('/business', listBusinessLoansByScopeHandler);
router.get('/group', listGroupLoansByScopeHandler);

// Centralized Loan Interest & Fee Configuration Routes
router.get('/rate-config/slabs', listRateSlabsHandler);
router.post('/rate-config/resolve-and-calculate', resolveAndCalculateRateHandler);
router.post('/rate-config/slabs', requireAdminRole, createRateSlabHandler);
router.put('/rate-config/slabs/:slabId', requireAdminRole, updateRateSlabHandler);
router.patch('/rate-config/slabs/:slabId/status', requireAdminRole, toggleRateSlabStatusHandler);
router.post('/rate-config/baseline', requireAdminRole, saveApprovedBaselineHandler);
router.post('/rate-config/reset-defaults', requireAdminRole, resetRateDefaultsHandler);
router.get('/rate-config/history', requireAdminRole, listRateHistoryHandler);
router.get('/rate-config/audit-logs', requireAdminRole, listRateAuditLogsHandler);

router.post(
  '/collections',
  forbidHRFinancialOrMutationRole('Collection Payment Entry'),
  createCollectionEntryGuardHandler
);

router.post(
  '/gold/appraisals',
  forbidHRFinancialOrMutationRole('Gold Loan Appraisal Creation'),
  createGoldAppraisalGuardHandler
);
router.post(
  '/business/applications',
  forbidHRFinancialOrMutationRole('Business Loan Origination'),
  createBusinessLoanGuardHandler
);

// Authoritative 4-Step Sequential Loan Verification & Approval Workflow Routes
router.post('/workflow/:applicationId/cm-stage', cmStageActionHandler);
router.post('/workflow/:applicationId/bm-verify', bmVerifyActionHandler);
router.post('/workflow/:applicationId/admin-approve', requireAdminRole, adminApproveActionHandler);
router.post('/workflow/:applicationId/bm-disburse', bmDisburseActionHandler);
router.post('/workflow/:applicationId/return', returnForCorrectionHandler);

export default router;
