import { Router, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Conversation } from '../models/Conversation';
import { Message } from '../models/Message';
import { IUser, serializeUserForViewer } from '../models/User';
import { authenticate, AuthRequest } from '../middleware/auth';
import { canUsersChat, getAllowedContacts } from '../policies/chatPolicy';
import {
  getOrCreateConversation,
  sendMessageToRecipient,
  serializeMessage,
} from '../services/chatService';
import { isUserOnline } from '../sockets';
import { AppError } from '../middleware/errorHandler';

const router = Router();
router.use(authenticate);

const startConversationSchema = z.object({
  recipientId: z.string().min(1),
});

const sendMessageSchema = z.object({
  content: z.string().trim().min(1, 'Message cannot be empty').max(4000),
});

// List strictly permitted 1-on-1 contacts for the logged-in user
router.get('/contacts', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const user = req.user!;
    const contacts = await getAllowedContacts(user);

    const unreadAgg = await Message.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
      {
        $match: {
          recipientId: user._id,
          readAt: { $exists: false },
        },
      },
      { $group: { _id: '$senderId', count: { $sum: 1 } } },
    ]);
    const unreadMap = new Map(unreadAgg.map((u) => [u._id.toString(), u.count]));

    res.json({
      contacts: contacts.map((c) => ({
        ...serializeUserForViewer(c, user),
        online: isUserOnline(c._id.toString()),
        unreadCount: unreadMap.get(c._id.toString()) || 0,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// List existing 1-on-1 conversations for the logged-in user
router.get('/conversations', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const user = req.user!;
    const conversations = await Conversation.find({ participants: user._id })
      .populate('participants')
      .sort({ lastMessageAt: -1 });

    const unreadAgg = await Message.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
      {
        $match: {
          recipientId: user._id,
          readAt: { $exists: false },
        },
      },
      { $group: { _id: '$conversationId', count: { $sum: 1 } } },
    ]);
    const unreadMap = new Map(unreadAgg.map((u) => [u._id.toString(), u.count]));

    const result = [];
    for (const conv of conversations) {
      const participants = conv.participants as unknown as IUser[];
      const other = participants.find((p) => p && !p._id.equals(user._id));
      if (!other) continue;

      const canSend = await canUsersChat(user, other);
      // Students should never see a conversation with another student or unassigned teacher
      if (user.role === 'student' && !canSend) continue;

      result.push({
        id: conv._id.toString(),
        otherUser: {
          ...serializeUserForViewer(other, user),
          online: isUserOnline(other._id.toString()),
        },
        canSend,
        lastMessagePreview: conv.lastMessagePreview,
        lastMessageAt: conv.lastMessageAt,
        unreadCount: unreadMap.get(conv._id.toString()) || 0,
      });
    }

    res.json({ conversations: result });
  } catch (err) {
    next(err);
  }
});

// Start or open a 1-on-1 conversation (strictly enforces canUsersChat)
router.post('/conversations', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { recipientId } = startConversationSchema.parse(req.body);
    const { conversation, recipient } = await getOrCreateConversation(req.user!, recipientId);

    res.json({
      conversation: {
        id: conversation._id.toString(),
        otherUser: {
          ...serializeUserForViewer(recipient, req.user!),
          online: isUserOnline(recipient._id.toString()),
        },
        canSend: true,
        lastMessagePreview: conversation.lastMessagePreview,
        lastMessageAt: conversation.lastMessageAt,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Fetch message history for a conversation the user belongs to
router.get(
  '/conversations/:id/messages',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        throw new AppError(400, 'Invalid conversation ID');
      }

      const user = req.user!;
      const conversation = await Conversation.findById(req.params.id).populate('participants');
      if (!conversation) {
        throw new AppError(404, 'Conversation not found');
      }

      const participants = conversation.participants as unknown as IUser[];
      const isParticipant = participants.some((p) => p && p._id.equals(user._id));
      if (!isParticipant) {
        throw new AppError(403, 'You are not a participant of this conversation.');
      }

      const other = participants.find((p) => p && !p._id.equals(user._id));
      const canSend = other ? await canUsersChat(user, other) : false;

      if (user.role === 'student' && !canSend) {
        throw new AppError(403, 'You are no longer permitted to access this conversation.');
      }

      await Message.updateMany(
        {
          conversationId: conversation._id,
          recipientId: user._id,
          readAt: { $exists: false },
        },
        { $set: { readAt: new Date() } }
      );

      const messages = await Message.find({ conversationId: conversation._id })
        .sort({ createdAt: 1 })
        .limit(200);

      res.json({
        conversationId: conversation._id.toString(),
        canSend,
        otherUser: other
          ? { ...serializeUserForViewer(other, user), online: isUserOnline(other._id.toString()) }
          : null,
        messages: messages.map(serializeMessage),
      });
    } catch (err) {
      next(err);
    }
  }
);

// Send a 1-on-1 message
router.post(
  '/conversations/:id/messages',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        throw new AppError(400, 'Invalid conversation ID');
      }

      const { content } = sendMessageSchema.parse(req.body);
      const user = req.user!;

      const conversation = await Conversation.findById(req.params.id);
      if (!conversation) {
        throw new AppError(404, 'Conversation not found');
      }

      const isParticipant = conversation.participants.some((id) => id.equals(user._id));
      if (!isParticipant) {
        throw new AppError(403, 'You are not a participant of this conversation.');
      }

      const otherId = conversation.participants.find((id) => !id.equals(user._id));
      if (!otherId) {
        throw new AppError(400, 'Invalid conversation participants');
      }

      const { message } = await sendMessageToRecipient({
        sender: user,
        recipientId: otherId.toString(),
        type: 'text',
        content,
      });

      res.status(201).json({ message: serializeMessage(message) });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
