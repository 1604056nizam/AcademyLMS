import mongoose, { Schema, Document, Types } from 'mongoose';

export interface IConversation extends Document {
  _id: Types.ObjectId;
  participants: Types.ObjectId[];
  participantKey: string;
  lastMessagePreview: string;
  lastMessageAt: Date;
  lastMessageSenderId?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export function buildParticipantKey(idA: string, idB: string): {
  key: string;
  sortedIds: [string, string];
} {
  const sorted = [idA, idB].sort() as [string, string];
  return { key: `${sorted[0]}:${sorted[1]}`, sortedIds: sorted };
}

const conversationSchema = new Schema<IConversation>(
  {
    participants: {
      type: [{ type: Schema.Types.ObjectId, ref: 'User', required: true }],
      validate: [(arr: Types.ObjectId[]) => arr.length === 2, '1-on-1 conversations must have exactly 2 participants'],
      index: true,
    },
    participantKey: { type: String, required: true, unique: true, index: true },
    lastMessagePreview: { type: String, default: '' },
    lastMessageAt: { type: Date, default: Date.now, index: true },
    lastMessageSenderId: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

export const Conversation = mongoose.model<IConversation>('Conversation', conversationSchema);
