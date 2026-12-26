// ──────────────────────────────────────────────────
// Golden Leaf Finance — HR Customer Cross-Verification Router
// Enforces Read-Only Customer Access & Cross-Verification Only Updates
// ──────────────────────────────────────────────────

import { Router } from 'express';
import {
  authenticateToken,
  forbidHRFinancialOrMutationRole,
  requireDailyClosingAccess,
  requireHRCustomerVerificationRole,
} from '../middleware/authMiddleware';
import {
  getCrossVerificationRecord,
  listCrossVerificationAuditLogs,
  listCrossVerifications,
  submitCrossVerificationRecord,
} from '../controllers/hrVerificationController';

const router = Router();

router.use(authenticateToken);
router.use(requireHRCustomerVerificationRole);

// Allowed HR Cross-Verification Endpoints
router.get('/verification/records', listCrossVerifications);
router.get('/verification/records/:loanType/:recordId', getCrossVerificationRecord);
router.put('/verification/records/:loanType/:recordId', submitCrossVerificationRecord);
router.post('/verification/records/:loanType/:recordId/submit', submitCrossVerificationRecord);
router.get('/verification/audit-logs', listCrossVerificationAuditLogs);

// Explicitly Forbidden HR Mutations (403 Forbidden)
router.post('/groups', forbidHRFinancialOrMutationRole('Create Group'));
router.delete('/groups/:id', forbidHRFinancialOrMutationRole('Delete Group'));
router.put('/groups/:id/members', forbidHRFinancialOrMutationRole('Modify Group Members'));
router.post('/loans', forbidHRFinancialOrMutationRole('Create Loan'));
router.post('/loans/:id/approve', forbidHRFinancialOrMutationRole('Approve Loan'));
router.post('/loans/:id/reject', forbidHRFinancialOrMutationRole('Reject Loan'));
router.post('/loans/:id/sanction', forbidHRFinancialOrMutationRole('Sanction Loan'));
router.post('/loans/:id/disburse', forbidHRFinancialOrMutationRole('Disburse Loan'));
router.post('/collections', forbidHRFinancialOrMutationRole('Collect Payment'));
router.put('/customers/:id', forbidHRFinancialOrMutationRole('Edit Original Customer Details'));

// Daily Branch Closing / EOD Operations — disabled for HR roles via feature flag (403 Forbidden)
router.all('/daily-closing', requireDailyClosingAccess('Daily Branch Closing'));
router.all('/daily-closing/*', requireDailyClosingAccess('Daily Branch Closing'));
router.all('/day-closing', requireDailyClosingAccess('Day Closing'));
router.all('/branch-closing', requireDailyClosingAccess('Branch Closing'));
router.all('/total-group-closing', requireDailyClosingAccess('Total Group Closing'));
router.all('/eod', requireDailyClosingAccess('End-of-Day Closing'));
router.all('/eod/*', requireDailyClosingAccess('End-of-Day Closing'));

export default router;
