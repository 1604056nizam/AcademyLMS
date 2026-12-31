import mongoose, { Schema, Document, Types } from 'mongoose';

export type MessageType = 'text' | 'meet_link';

export interface IMeetData {
  url: string;
  title: string;
  source: 'google_api' | 'manual';
  meetSessionId?: Types.ObjectId;
}

export interface IMessage extends Document {
  _id: Types.ObjectId;
  conversationId: Types.ObjectId;
  senderId: Types.ObjectId;
  recipientId: Types.ObjectId;
  type: MessageType;
  content: string;
  meetData?: IMeetData;
  readAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const meetDataSchema = new Schema<IMeetData>(
  {
    url: { type: String, required: true },
    title: { type: String, required: true },
    source: { type: String, enum: ['google_api', 'manual'], required: true },
    meetSessionId: { type: Schema.Types.ObjectId, ref: 'MeetSession' },
  },
  { _id: false }
);

const messageSchema = new Schema<IMessage>(
  {
    conversationId: {
      type: Schema.Types.ObjectId,
      ref: 'Conversation',
      required: true,
      index: true,
    },
    senderId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    recipientId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: { type: String, enum: ['text', 'meet_link'], default: 'text' },
    content: { type: String, required: true, trim: true, maxlength: 4000 },
    meetData: { type: meetDataSchema },
    readAt: { type: Date },
  },
  { timestamps: true }
);

messageSchema.index({ conversationId: 1, createdAt: 1 });

export const Message = mongoose.model<IMessage>('Message', messageSchema);
