import { Router, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../config/env';
import { User, serializeUser } from '../models/User';
import { normalizeWhatsAppNumber, isValidWhatsAppNumber } from '../utils/whatsapp';
import {
  authenticate,
  AuthRequest,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  setAuthCookies,
  clearAuthCookies,
} from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.NODE_ENV === 'test' ? 1000 : 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again later.' },
});

const signupSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(100),
  whatsappNumber: z.string().min(7, 'Valid WhatsApp number with country code is required'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  role: z.enum(['student', 'teacher']).default('student'),
});

const loginSchema = z.object({
  whatsappNumber: z.string().min(7, 'WhatsApp number is required'),
  password: z.string().min(1, 'Password is required'),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
});

router.post('/signup', authLimiter, async (req, res: Response, next: NextFunction) => {
  try {
    const data = signupSchema.parse(req.body);
    const whatsappNumber = normalizeWhatsAppNumber(data.whatsappNumber);
    if (!isValidWhatsAppNumber(whatsappNumber)) {
      throw new AppError(
        400,
        'Please enter a valid WhatsApp number with country code (e.g., +8801712345678).'
      );
    }

    const existing = await User.findOne({ whatsappNumber });
    if (existing) {
      throw new AppError(409, 'An account with this WhatsApp number already exists.');
    }

    const passwordHash = await bcrypt.hash(data.password, 12);
    const user = await User.create({
      fullName: data.fullName,
      whatsappNumber,
      passwordHash,
      role: data.role,
      status: 'pending',
    });

    res.status(201).json({
      message:
        'Signup request submitted successfully. An administrator must approve your account before you can sign in.',
      user: serializeUser(user),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/login', authLimiter, async (req, res: Response, next: NextFunction) => {
  try {
    const data = loginSchema.parse(req.body);
    const whatsappNumber = normalizeWhatsAppNumber(data.whatsappNumber);
    if (!isValidWhatsAppNumber(whatsappNumber)) {
      throw new AppError(400, 'Invalid WhatsApp number format.');
    }

    const user = await User.findOne({ whatsappNumber }).select('+passwordHash');
    if (!user) {
      throw new AppError(401, 'Invalid WhatsApp number or password.');
    }

    const valid = await bcrypt.compare(data.password, user.passwordHash);
    if (!valid) {
      throw new AppError(401, 'Invalid WhatsApp number or password.');
    }

    if (user.status === 'pending') {
      throw new AppError(
        403,
        'Your account is still pending admin approval. Please wait for approval.',
        'ACCOUNT_PENDING'
      );
    }
    if (user.status === 'rejected') {
      throw new AppError(
        403,
        'Your signup request was declined by an administrator.',
        'ACCOUNT_REJECTED'
      );
    }
    if (user.status === 'suspended') {
      throw new AppError(
        403,
        'Your account has been suspended. Please contact an administrator.',
        'ACCOUNT_SUSPENDED'
      );
    }

    user.lastSeenAt = new Date();
    await user.save();

    const accessToken = signAccessToken(user);
    const refreshToken = signRefreshToken(user);
    setAuthCookies(res, accessToken, refreshToken);

    res.json({
      user: serializeUser(user),
      accessToken,
      googleOAuthConfigured: env.isGoogleConfigured,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/refresh', async (req, res: Response, next: NextFunction) => {
  try {
    const token = req.cookies?.refreshToken;
    if (!token) {
      throw new AppError(401, 'Refresh token missing');
    }

    let payload;
    try {
      payload = verifyRefreshToken(token);
    } catch {
      clearAuthCookies(res);
      throw new AppError(401, 'Invalid or expired refresh token');
    }

    const user = await User.findById(payload.sub);
    if (!user || user.status !== 'active') {
      clearAuthCookies(res);
      throw new AppError(401, 'Account is no longer active');
    }

    const accessToken = signAccessToken(user);
    const refreshToken = signRefreshToken(user);
    setAuthCookies(res, accessToken, refreshToken);

    res.json({
      user: serializeUser(user),
      accessToken,
      googleOAuthConfigured: env.isGoogleConfigured,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', (_req, res: Response) => {
  clearAuthCookies(res);
  res.json({ message: 'Signed out successfully' });
});

router.get('/me', authenticate, (req: AuthRequest, res: Response) => {
  res.json({
    user: serializeUser(req.user!),
    googleOAuthConfigured: env.isGoogleConfigured,
  });
});

router.post(
  '/change-password',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const data = changePasswordSchema.parse(req.body);
      const user = await User.findById(req.user!._id).select('+passwordHash');
      if (!user) throw new AppError(404, 'User not found');

      const valid = await bcrypt.compare(data.currentPassword, user.passwordHash);
      if (!valid) {
        throw new AppError(400, 'Current password is incorrect.');
      }

      user.passwordHash = await bcrypt.hash(data.newPassword, 12);
      user.mustChangePassword = false;
      await user.save();

      res.json({
        message: 'Password updated successfully.',
        user: serializeUser(user),
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
