import { Router, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import mongoose from 'mongoose';
import {
  User,
  serializeUser,
  getEffectivePermissions,
  DEFAULT_ADMIN_PERMISSIONS,
  UserRole,
} from '../models/User';
import { Assignment } from '../models/Assignment';
import { AuditLog } from '../models/AuditLog';
import { normalizeWhatsAppNumber, isValidWhatsAppNumber } from '../utils/whatsapp';
import { generateTemporaryPassword } from '../utils/crypto';
import {
  authenticate,
  AuthRequest,
  requireRoles,
  requirePermission,
} from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';

const router = Router();
router.use(authenticate);

const permissionsUpdateSchema = z.object({
  canApproveUsers: z.boolean().optional(),
  canManageTeachers: z.boolean().optional(),
  canManageStudents: z.boolean().optional(),
  canAssignTeacherStudent: z.boolean().optional(),
  canCreateMeetLinks: z.boolean().optional(),
  canAuditChats: z.boolean().optional(),
  canResetPasswords: z.boolean().optional(),
});

const createUserSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  whatsappNumber: z.string().min(7),
  password: z.string().min(8).max(128),
  role: z.enum(['admin', 'teacher', 'student']),
  permissions: permissionsUpdateSchema.optional(),
});

const updateStatusSchema = z.object({
  status: z.enum(['active', 'suspended', 'rejected']),
});

const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(100).optional(),
  whatsappNumber: z.string().min(7).optional(),
});

function assertValidObjectId(id: string): void {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(400, 'Invalid user ID');
  }
}

function canManageTargetRole(actor: NonNullable<AuthRequest['user']>, targetRole: UserRole): boolean {
  if (targetRole === 'master_admin') return false;
  if (actor.role === 'master_admin') return true;
  if (actor.role !== 'admin') return false;
  const perms = getEffectivePermissions(actor);
  if (targetRole === 'teacher') return perms.canManageTeachers;
  if (targetRole === 'student') return perms.canManageStudents;
  return false;
}

// List users (Master Admin & Admins with relevant permissions)
router.get('/', requireRoles('master_admin', 'admin'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const actor = req.user!;
    const perms = getEffectivePermissions(actor);
    const roleFilter = typeof req.query.role === 'string' ? req.query.role : undefined;
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const query: Record<string, unknown> = {};

    if (actor.role === 'admin') {
      const allowedRoles: UserRole[] = [];
      if (perms.canManageTeachers || perms.canAssignTeacherStudent || perms.canApproveUsers) {
        allowedRoles.push('teacher');
      }
      if (perms.canManageStudents || perms.canAssignTeacherStudent || perms.canApproveUsers) {
        allowedRoles.push('student');
      }
      if (allowedRoles.length === 0) {
        throw new AppError(403, 'You do not have permission to view managed users.');
      }
      if (roleFilter) {
        if (!allowedRoles.includes(roleFilter as UserRole)) {
          throw new AppError(403, `You do not have permission to list ${roleFilter} accounts.`);
        }
        query.role = roleFilter;
      } else {
        query.role = { $in: allowedRoles };
      }
    } else if (roleFilter) {
      query.role = roleFilter;
    }

    if (statusFilter) {
      query.status = statusFilter;
    }

    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.$or = [
        { fullName: { $regex: escaped, $options: 'i' } },
        { whatsappNumber: { $regex: escaped, $options: 'i' } },
      ];
    }

    const users = await User.find(query).sort({ createdAt: -1 });
    res.json({ users: users.map(serializeUser) });
  } catch (err) {
    next(err);
  }
});

// List pending signups
router.get(
  '/pending',
  requirePermission('canApproveUsers'),
  async (_req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const pending = await User.find({ status: 'pending' }).sort({ createdAt: 1 });
      res.json({ users: pending.map(serializeUser) });
    } catch (err) {
      next(err);
    }
  }
);

// Create a pre-approved user account
router.post(
  '/',
  requireRoles('master_admin', 'admin'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const data = createUserSchema.parse(req.body);
      const actor = req.user!;

      if (!canManageTargetRole(actor, data.role)) {
        throw new AppError(403, `You do not have permission to create ${data.role} accounts.`);
      }

      const whatsappNumber = normalizeWhatsAppNumber(data.whatsappNumber);
      if (!isValidWhatsAppNumber(whatsappNumber)) {
        throw new AppError(400, 'Valid WhatsApp number with country code is required.');
      }

      const existing = await User.findOne({ whatsappNumber });
      if (existing) {
        throw new AppError(409, 'An account with this WhatsApp number already exists.');
      }

      const passwordHash = await bcrypt.hash(data.password, 12);
      const permissions =
        data.role === 'admin'
          ? { ...DEFAULT_ADMIN_PERMISSIONS, ...(data.permissions || {}) }
          : { ...DEFAULT_ADMIN_PERMISSIONS };

      const user = await User.create({
        fullName: data.fullName,
        whatsappNumber,
        passwordHash,
        role: data.role,
        status: 'active',
        permissions,
        createdBy: actor._id,
      });

      await AuditLog.create({
        actorId: actor._id,
        action: 'USER_CREATED',
        targetId: user._id,
        metadata: { role: user.role, whatsappNumber: user.whatsappNumber },
      });

      res.status(201).json({ user: serializeUser(user) });
    } catch (err) {
      next(err);
    }
  }
);

// Approve, reject, suspend, or activate a user
router.patch(
  '/:id/status',
  requireRoles('master_admin', 'admin'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      assertValidObjectId(req.params.id);
      const data = updateStatusSchema.parse(req.body);
      const actor = req.user!;
      const perms = getEffectivePermissions(actor);

      const target = await User.findById(req.params.id);
      if (!target) throw new AppError(404, 'User not found');
      if (target.role === 'master_admin') {
        throw new AppError(403, 'Master Admin status cannot be modified.');
      }

      if (target.status === 'pending') {
        if (actor.role !== 'master_admin' && !perms.canApproveUsers) {
          throw new AppError(403, 'Missing permission to approve or reject signups.');
        }
      } else {
        if (!canManageTargetRole(actor, target.role)) {
          throw new AppError(403, `You do not have permission to change ${target.role} status.`);
        }
      }

      const previousStatus = target.status;
      target.status = data.status;
      await target.save();

      await AuditLog.create({
        actorId: actor._id,
        action: 'USER_STATUS_UPDATED',
        targetId: target._id,
        metadata: { previousStatus, newStatus: data.status, targetRole: target.role },
      });

      res.json({ user: serializeUser(target) });
    } catch (err) {
      next(err);
    }
  }
);

// Master Admin only: set granular powers of an Admin
router.patch(
  '/:id/permissions',
  requireRoles('master_admin'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      assertValidObjectId(req.params.id);
      const updates = permissionsUpdateSchema.parse(req.body);

      const target = await User.findById(req.params.id);
      if (!target) throw new AppError(404, 'Admin user not found');
      if (target.role !== 'admin') {
        throw new AppError(400, 'Granular permissions can only be configured for Admin accounts.');
      }

      target.permissions = {
        ...getEffectivePermissions(target),
        ...updates,
      };
      await target.save();

      await AuditLog.create({
        actorId: req.user!._id,
        action: 'ADMIN_PERMISSIONS_UPDATED',
        targetId: target._id,
        metadata: { permissions: target.permissions },
      });

      res.json({ user: serializeUser(target) });
    } catch (err) {
      next(err);
    }
  }
);

// Edit basic user details
router.patch(
  '/:id',
  requireRoles('master_admin', 'admin'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      assertValidObjectId(req.params.id);
      const data = updateUserSchema.parse(req.body);
      const actor = req.user!;

      const target = await User.findById(req.params.id);
      if (!target) throw new AppError(404, 'User not found');

      if (!canManageTargetRole(actor, target.role)) {
        throw new AppError(403, `You do not have permission to edit this ${target.role} account.`);
      }

      if (data.fullName) target.fullName = data.fullName;
      if (data.whatsappNumber) {
        const normalized = normalizeWhatsAppNumber(data.whatsappNumber);
        if (!isValidWhatsAppNumber(normalized)) {
          throw new AppError(400, 'Valid WhatsApp number with country code is required.');
        }
        target.whatsappNumber = normalized;
      }

      await target.save();
      res.json({ user: serializeUser(target) });
    } catch (err) {
      next(err);
    }
  }
);

// Issue one-time temporary password (free password recovery)
router.post(
  '/:id/reset-password',
  requireRoles('master_admin', 'admin'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      assertValidObjectId(req.params.id);
      const actor = req.user!;
      const perms = getEffectivePermissions(actor);

      const target = await User.findById(req.params.id).select('+passwordHash');
      if (!target) throw new AppError(404, 'User not found');
      if (target.role === 'master_admin') {
        throw new AppError(403, 'Master Admin password cannot be reset via this endpoint.');
      }
      if (target.role === 'admin' && actor.role !== 'master_admin') {
        throw new AppError(403, 'Only Master Admin can reset an Admin password.');
      }
      if (actor.role === 'admin' && !perms.canResetPasswords) {
        throw new AppError(403, 'Missing permission to reset passwords.');
      }

      const temporaryPassword = generateTemporaryPassword(10);
      target.passwordHash = await bcrypt.hash(temporaryPassword, 12);
      target.mustChangePassword = true;
      await target.save();

      await AuditLog.create({
        actorId: actor._id,
        action: 'USER_PASSWORD_RESET',
        targetId: target._id,
        metadata: { targetRole: target.role },
      });

      res.json({
        message: 'Temporary password generated. Share it securely with the user.',
        temporaryPassword,
      });
    } catch (err) {
      next(err);
    }
  }
);

// Delete user
router.delete(
  '/:id',
  requireRoles('master_admin', 'admin'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      assertValidObjectId(req.params.id);
      const actor = req.user!;

      const target = await User.findById(req.params.id);
      if (!target) throw new AppError(404, 'User not found');
      if (!canManageTargetRole(actor, target.role)) {
        throw new AppError(403, `You do not have permission to delete this ${target.role} account.`);
      }

      await Assignment.updateMany(
        { $or: [{ teacherId: target._id }, { studentId: target._id }] },
        { status: 'removed' }
      );
      await target.deleteOne();

      await AuditLog.create({
        actorId: actor._id,
        action: 'USER_DELETED',
        targetId: target._id,
        metadata: { role: target.role, whatsappNumber: target.whatsappNumber },
      });

      res.json({ message: 'User deleted successfully.' });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
