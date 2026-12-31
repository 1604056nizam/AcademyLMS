import mongoose from 'mongoose';
import { User, IUser } from '../models/User';
import { Conversation, buildParticipantKey, IConversation } from '../models/Conversation';
import { Message, IMeetData, IMessage, MessageType } from '../models/Message';
import { canUsersChat } from '../policies/chatPolicy';
import { emitToUser } from '../sockets';
import { sendPushToUser } from './pushService';
import { AppError } from '../middleware/errorHandler';

export function serializeMessage(msg: IMessage) {
  return {
    id: msg._id.toString(),
    conversationId: msg.conversationId.toString(),
    senderId: msg.senderId.toString(),
    recipientId: msg.recipientId.toString(),
    type: msg.type,
    content: msg.content,
    meetData: msg.meetData
      ? {
          url: msg.meetData.url,
          title: msg.meetData.title,
          source: msg.meetData.source,
          meetSessionId: msg.meetData.meetSessionId?.toString(),
        }
      : null,
    readAt: msg.readAt || null,
    createdAt: msg.createdAt,
  };
}

export async function getOrCreateConversation(
  sender: IUser,
  recipientId: string
): Promise<{ conversation: IConversation; recipient: IUser }> {
  if (!mongoose.Types.ObjectId.isValid(recipientId)) {
    throw new AppError(400, 'Invalid recipient ID');
  }

  const recipient = await User.findById(recipientId);
  if (!recipient || recipient.status !== 'active') {
    throw new AppError(404, 'Recipient not found or inactive');
  }

  const allowed = await canUsersChat(sender, recipient);
  if (!allowed) {
    throw new AppError(
      403,
      'You are not permitted to chat with this user.',
      'CHAT_FORBIDDEN'
    );
  }

  const { key, sortedIds } = buildParticipantKey(sender._id.toString(), recipient._id.toString());
  let conversation = await Conversation.findOne({ participantKey: key });
  if (!conversation) {
    conversation = await Conversation.create({
      participants: sortedIds.map((id) => new mongoose.Types.ObjectId(id)),
      participantKey: key,
      lastMessagePreview: '',
      lastMessageAt: new Date(),
    });
  }

  return { conversation, recipient };
}

export async function sendMessageToRecipient(params: {
  sender: IUser;
  recipientId: string;
  type: MessageType;
  content: string;
  meetData?: IMeetData;
}): Promise<{ conversation: IConversation; message: IMessage }> {
  const { conversation, recipient } = await getOrCreateConversation(
    params.sender,
    params.recipientId
  );

  const message = await Message.create({
    conversationId: conversation._id,
    senderId: params.sender._id,
    recipientId: recipient._id,
    type: params.type,
    content: params.content,
    meetData: params.meetData,
  });

  conversation.lastMessagePreview =
    params.type === 'meet_link'
      ? `Google Meet: ${params.meetData?.title || params.content}`
      : params.content.slice(0, 120);
  conversation.lastMessageAt = message.createdAt;
  conversation.lastMessageSenderId = params.sender._id;
  await conversation.save();

  const serialized = serializeMessage(message);
  const payload = {
    message: serialized,
    conversationId: conversation._id.toString(),
    sender: {
      id: params.sender._id.toString(),
      fullName: params.sender.fullName,
      role: params.sender.role,
    },
  };

  emitToUser(recipient._id.toString(), 'chat:new_message', payload);
  emitToUser(params.sender._id.toString(), 'chat:new_message', payload);

  // Fire-and-forget Web Push notification to recipient's subscribed browser(s)
  void sendPushToUser(recipient._id.toString(), {
    title:
      params.type === 'meet_link'
        ? `ক্লাস লিংক: ${params.meetData?.title || 'গুগল মিট'}`
        : `নতুন বার্তা — ${params.sender.fullName}`,
    body:
      params.type === 'meet_link'
        ? `${params.sender.fullName} গুগল মিট ক্লাস লিংক পাঠিয়েছেন। যোগ দিতে ক্লিক করুন।`
        : params.content.slice(0, 140),
    url: `/chat?contact=${params.sender._id.toString()}`,
    tag: `geq-chat-${conversation._id.toString()}`,
  });

  return { conversation, message };
}
