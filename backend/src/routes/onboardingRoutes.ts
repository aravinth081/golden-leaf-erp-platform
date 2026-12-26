// ──────────────────────────────────────────────────
// Golden Leaf Finance — Employee Onboarding & Offer Letter Routes
// Strictly enforces Admin-only employee creation, role/branch assignment,
// salary/offer approval, offer revision/revocation, and account activation.
// ──────────────────────────────────────────────────

import { Router } from 'express';
import { authenticateToken, requireAdminRole } from '../middleware/authMiddleware';
import {
  activateOnboardedEmployee,
  approveOnboardingAndGenerateOffer,
  assignOnboardingRoleAndBranch,
  configureOnboardingSalaryTerms,
  createOnboardingEmployee,
  downloadOfferLetterPdf,
  listOnboardingAuditLogs,
  listOnboardingRecords,
  listOfferLetters,
  resendOfferLetterEmail,
  respondToOfferLetter,
  reviseOfferLetter,
  revokeOfferLetter,
  updateCompanySignatoryConfig,
  updateOnboardingKycAndBgv,
  verifyOfferLetterByToken,
} from '../controllers/onboardingOfferController';

const router = Router();

// Public QR / Token Offer Verification (returns non-sensitive metadata ONLY)
router.get('/verify-offer/:token', verifyOfferLetterByToken);

// Authenticated onboarding & offer letter routes
router.use(authenticateToken);

// Admin-only mutations
router.post('/employees', requireAdminRole, createOnboardingEmployee);
router.put('/:id/assign', requireAdminRole, assignOnboardingRoleAndBranch);
router.put('/:id/salary-terms', requireAdminRole, configureOnboardingSalaryTerms);
router.post('/:id/approve', requireAdminRole, approveOnboardingAndGenerateOffer);
router.post('/offers/:offerId/revise', requireAdminRole, reviseOfferLetter);
router.post('/offers/:offerId/revoke', requireAdminRole, revokeOfferLetter);
router.post('/offers/:offerId/resend', requireAdminRole, resendOfferLetterEmail);
router.post('/:id/activate', requireAdminRole, activateOnboardedEmployee);
router.put('/company-signatory', requireAdminRole, updateCompanySignatoryConfig);

// HR & Admin KYC / BGV verification (never authorizes offer creation without Admin approval)
router.post('/:id/kyc-bgv', updateOnboardingKycAndBgv);

// Read & Tracking endpoints (Admin + HR read tracking; candidate download for own offer)
router.get('/records', listOnboardingRecords);
router.get('/offers', listOfferLetters);
router.get('/offers/:offerId/pdf', downloadOfferLetterPdf);
router.get('/audit-logs', listOnboardingAuditLogs);

// Candidate offer acceptance portal response endpoint
router.post('/offers/:tokenOrId/respond', respondToOfferLetter);

export default router;
