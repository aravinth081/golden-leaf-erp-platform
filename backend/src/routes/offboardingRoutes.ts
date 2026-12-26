// ──────────────────────────────────────────────────
// Golden Leaf Finance — Security & Employee Offboarding Routes
// ──────────────────────────────────────────────────

import { Router } from 'express';
import { authenticateToken } from '../middleware/authMiddleware';
import {
  finalizeEmployeeOffboardingHandler,
  getOffboardingSecurityAuditLogsHandler,
  getSessionSecurityStatusHandler,
  rehireRelievedEmployeeHandler,
} from '../controllers/offboardingSecurityController';

const router = Router();

router.use(authenticateToken);

router.get('/offboarding/session-status', getSessionSecurityStatusHandler);
router.post('/offboarding/finalize', finalizeEmployeeOffboardingHandler);
router.post('/offboarding/rehire', rehireRelievedEmployeeHandler);
router.get('/offboarding/audit-logs', getOffboardingSecurityAuditLogsHandler);

export default router;
