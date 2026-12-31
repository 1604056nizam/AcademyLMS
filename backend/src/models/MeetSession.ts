import mongoose, { Schema, Document, Types } from 'mongoose';

export interface IMeetSession extends Document {
  _id: Types.ObjectId;
  createdBy: Types.ObjectId;
  title: string;
  meetUrl: string;
  googleEventId?: string;
  source: 'google_api' | 'manual';
  sharedWith: Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

const meetSessionSchema = new Schema<IMeetSession>(
  {
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    meetUrl: { type: String, required: true, trim: true },
    googleEventId: { type: String },
    source: { type: String, enum: ['google_api', 'manual'], required: true },
    sharedWith: [{ type: Schema.Types.ObjectId, ref: 'User', index: true }],
  },
  { timestamps: true }
);

export const MeetSession = mongoose.model<IMeetSession>('MeetSession', meetSessionSchema);
