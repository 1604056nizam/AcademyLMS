import { Router, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { Conversation } from '../models/Conversation';
import { Message } from '../models/Message';
import { AuditLog } from '../models/AuditLog';
import { IUser, serializeUser } from '../models/User';
import {
  authenticate,
  AuthRequest,
  requirePermission,
  requireRoles,
} from '../middleware/auth';
import { serializeMessage } from '../services/chatService';
import { AppError } from '../middleware/errorHandler';

const router = Router();
router.use(authenticate);

// List teacher-student conversations for read-only audit (Master Admin or Admin with canAuditChats)
router.get(
  '/conversations',
  requirePermission('canAuditChats'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

      const conversations = await Conversation.find({})
        .populate('participants')
        .sort({ lastMessageAt: -1 })
        .limit(150);

      const teacherStudentThreads = conversations
        .filter((conv) => {
          const parts = conv.participants as unknown as IUser[];
          if (parts.length !== 2 || !parts[0] || !parts[1]) return false;
          const roles = new Set([parts[0].role, parts[1].role]);
          // Include teacher-student conversations (and allow Master Admin to see all if requested)
          const isTeacherStudent = roles.has('teacher') && roles.has('student');
          if (!isTeacherStudent && req.query.scope !== 'all') return false;
          if (!isTeacherStudent && req.user!.role !== 'master_admin') return false;

          if (search) {
            return parts.some(
              (p) =>
                p.fullName.toLowerCase().includes(search) ||
                p.whatsappNumber.toLowerCase().includes(search)
            );
          }
          return true;
        })
        .map((conv) => {
          const parts = conv.participants as unknown as IUser[];
          return {
            id: conv._id.toString(),
            participants: parts.map(serializeUser),
            lastMessagePreview: conv.lastMessagePreview,
            lastMessageAt: conv.lastMessageAt,
          };
        });

      res.json({ conversations: teacherStudentThreads });
    } catch (err) {
      next(err);
    }
  }
);

// Read-only view of messages in a conversation (logs audit event)
router.get(
  '/conversations/:id/messages',
  requirePermission('canAuditChats'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        throw new AppError(400, 'Invalid conversation ID');
      }

      const conversation = await Conversation.findById(req.params.id).populate('participants');
      if (!conversation) {
        throw new AppError(404, 'Conversation not found');
      }

      const parts = conversation.participants as unknown as IUser[];
      const roles = new Set(parts.filter(Boolean).map((p) => p.role));
      const isTeacherStudent = roles.has('teacher') && roles.has('student');

      if (!isTeacherStudent && req.user!.role !== 'master_admin') {
        throw new AppError(
          403,
          'Admins may only audit Teacher-Student conversations.'
        );
      }

      const messages = await Message.find({ conversationId: conversation._id })
        .sort({ createdAt: 1 })
        .limit(300);

      await AuditLog.create({
        actorId: req.user!._id,
        action: 'CHAT_AUDIT_VIEWED',
        targetId: conversation._id,
        metadata: {
          participants: parts.filter(Boolean).map((p) => ({
            id: p._id.toString(),
            fullName: p.fullName,
            role: p.role,
          })),
        },
      });

      res.json({
        conversationId: conversation._id.toString(),
        participants: parts.filter(Boolean).map(serializeUser),
        messages: messages.map(serializeMessage),
      });
    } catch (err) {
      next(err);
    }
  }
);

// Master Admin only: view system audit log
router.get(
  '/logs',
  requireRoles('master_admin'),
  async (_req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const logs = await AuditLog.find({})
        .populate('actorId', 'fullName role whatsappNumber')
        .sort({ createdAt: -1 })
        .limit(100);

      res.json({
        logs: logs.map((l) => ({
          id: l._id.toString(),
          actor: l.actorId,
          action: l.action,
          targetId: l.targetId?.toString() || null,
          metadata: l.metadata || {},
          createdAt: l.createdAt,
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
