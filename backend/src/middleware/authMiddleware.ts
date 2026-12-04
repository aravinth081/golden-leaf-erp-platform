// ──────────────────────────────────────────────────
// Golden Leaf Finance — Backend Auth Middleware
// JWT Verification & Strict Admin RBAC Guard
// ──────────────────────────────────────────────────

import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

export interface AuthenticatedUser {
  uid: string;
  email: string;
  role: 'admin' | 'hr_payroll_manager' | 'branch_manager' | 'credit_manager' | 'collection_agent';
  branchId?: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

/**
 * Validates the signed (HS256) JWT Bearer token and attaches the user payload.
 * Refuses every request while JWT_SECRET is not configured.
 */
export function authenticateToken(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    res.status(503).json({
      success: false,
      error: '503 Service Unavailable: Authentication is not configured on this server.',
    });
    return;
  }

  const [scheme, token] = (req.headers['authorization'] || '').split(' ');

  if (scheme !== 'Bearer' || !token) {
    res.status(401).json({
      success: false,
      error: '401 Unauthorized: Authorization token is required.',
    });
    return;
  }

  try {
    const decoded = jwt.verify(token, secret, { algorithms: ['HS256'], maxAge: '12h' });
    if (typeof decoded === 'string' || !decoded.uid || !decoded.role) {
      throw new Error('Token is missing required claims.');
    }
    req.user = {
      uid: decoded.uid,
      email: decoded.email,
      role: decoded.role,
      branchId: decoded.branchId,
    };
    next();
  } catch {
    res.status(403).json({
      success: false,
      error: '403 Forbidden: Invalid or expired access token.',
    });
  }
}

/**
 * Strict RBAC Middleware: Only allows users with ADMIN role.
 * Returns 403 Forbidden for any non-admin role.
 */
export function requireAdminRole(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({
      success: false,
      error: '401 Unauthorized: Authentication required.',
    });
    return;
  }

  if (req.user.role !== 'admin') {
    res.status(403).json({
      success: false,
      error: '403 Forbidden: Only Admin users are authorized to manage staff profiles.',
    });
    return;
  }

  next();
}

/**
 * Sliding window rate-limiter middleware for staff profile creation.
 */
const rateLimitMap = new Map<string, number[]>();
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const MAX_REQUESTS = 10;

export function staffCreationRateLimiter(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const ip = req.ip || req.socket.remoteAddress || 'unknown-ip';
  const now = Date.now();
  const timestamps = rateLimitMap.get(ip) || [];

  const validTimestamps = timestamps.filter((t) => t > now - RATE_LIMIT_WINDOW_MS);
  if (validTimestamps.length >= MAX_REQUESTS) {
    res.status(429).json({
      success: false,
      error: '429 Too Many Requests: Staff profile creation rate limit exceeded. Please wait a minute.',
    });
    return;
  }

  validTimestamps.push(now);
  rateLimitMap.set(ip, validTimestamps);
  next();
}

