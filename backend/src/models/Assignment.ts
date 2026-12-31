import mongoose, { Schema, Document, Types } from 'mongoose';

export interface IAssignment extends Document {
  _id: Types.ObjectId;
  teacherId: Types.ObjectId;
  studentId: Types.ObjectId;
  assignedBy: Types.ObjectId;
  status: 'active' | 'removed';
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const assignmentSchema = new Schema<IAssignment>(
  {
    teacherId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    assignedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: ['active', 'removed'], default: 'active', index: true },
    notes: { type: String, trim: true, maxlength: 300 },
  },
  { timestamps: true }
);

assignmentSchema.index({ teacherId: 1, studentId: 1 }, { unique: true });

export const Assignment = mongoose.model<IAssignment>('Assignment', assignmentSchema);
