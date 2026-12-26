import cors from 'cors';
import express, { NextFunction, Request, Response } from 'express';
import staffRoutes from './routes/staffRoutes';
import hrRoutes from './routes/hrRoutes';
import hrAttendanceRoutes from './routes/hrAttendanceRoutes';
import hrEmployeeRoutes from './routes/hrEmployeeRoutes';
import loanRoutes from './routes/loanRoutes';
import offboardingRoutes from './routes/offboardingRoutes';
import onboardingRoutes from './routes/onboardingRoutes';
import { verifyOfferLetterByToken } from './controllers/onboardingOfferController';
import { authenticateToken, requireDailyClosingAccess } from './middleware/authMiddleware';

const app = express();

// Comma-separated list of frontend URLs allowed to call this API from a browser.
const allowedOrigins = (process.env.FRONTEND_ORIGIN || '')
  .split(',')
  .map((origin) => origin.trim().replace(/\/$/, ''))
  .filter(Boolean);

app.set('trust proxy', 1);
app.use(cors({ origin: allowedOrigins }));
app.use(express.json());

app.get(['/', '/api/health'], (_req: Request, res: Response) => {
  res.json({ success: true, service: 'golden-leaf-backend', status: 'ok' });
});

app.use('/api/admin', staffRoutes);
app.use('/api/hr/attendance', hrAttendanceRoutes);
app.use('/api/hr/employees', hrEmployeeRoutes);
app.use('/api/hr', hrRoutes);
app.use('/api/loans', loanRoutes);
app.use('/api/security', offboardingRoutes);
app.get('/api/verify-offer/:token', verifyOfferLetterByToken);
app.use('/api/onboarding', onboardingRoutes);
app.use('/api/daily-closing', authenticateToken, requireDailyClosingAccess('Daily Branch Closing'), (_req: Request, res: Response) => {
  res.json({ success: true, feature: 'daily-closing', enabled: true });
});

app.use((_req: Request, res: Response) => {
  res.status(404).json({ success: false, error: 'Not found.' });
});

app.use((error: { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
  const status = error.status && error.status < 500 ? error.status : 500;
  res.status(status).json({
    success: false,
    error: status === 500 ? 'Internal Server Error' : 'Invalid request.',
  });
});

export default app;
