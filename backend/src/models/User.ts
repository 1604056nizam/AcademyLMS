import mongoose, { Schema, Document, Types } from 'mongoose';

export type UserRole = 'master_admin' | 'admin' | 'teacher' | 'student';
export type UserStatus = 'pending' | 'active' | 'suspended' | 'rejected';

export interface AdminPermissions {
  canApproveUsers: boolean;
  canManageTeachers: boolean;
  canManageStudents: boolean;
  canAssignTeacherStudent: boolean;
  canCreateMeetLinks: boolean;
  canAuditChats: boolean;
  canResetPasswords: boolean;
}

export const ADMIN_PERMISSION_KEYS: (keyof AdminPermissions)[] = [
  'canApproveUsers',
  'canManageTeachers',
  'canManageStudents',
  'canAssignTeacherStudent',
  'canCreateMeetLinks',
  'canAuditChats',
  'canResetPasswords',
];

export const DEFAULT_ADMIN_PERMISSIONS: AdminPermissions = {
  canApproveUsers: false,
  canManageTeachers: false,
  canManageStudents: false,
  canAssignTeacherStudent: false,
  canCreateMeetLinks: false,
  canAuditChats: false,
  canResetPasswords: false,
};

export const FULL_ADMIN_PERMISSIONS: AdminPermissions = {
  canApproveUsers: true,
  canManageTeachers: true,
  canManageStudents: true,
  canAssignTeacherStudent: true,
  canCreateMeetLinks: true,
  canAuditChats: true,
  canResetPasswords: true,
};

export interface IGoogleAuth {
  connected: boolean;
  email?: string;
  encryptedRefreshToken?: string;
  connectedAt?: Date;
}

export interface IUser extends Document {
  _id: Types.ObjectId;
  fullName: string;
  whatsappNumber: string;
  passwordHash: string;
  role: UserRole;
  status: UserStatus;
  permissions: AdminPermissions;
  googleAuth: IGoogleAuth;
  mustChangePassword: boolean;
  lastSeenAt?: Date;
  createdBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const permissionsSchema = new Schema<AdminPermissions>(
  {
    canApproveUsers: { type: Boolean, default: false },
    canManageTeachers: { type: Boolean, default: false },
    canManageStudents: { type: Boolean, default: false },
    canAssignTeacherStudent: { type: Boolean, default: false },
    canCreateMeetLinks: { type: Boolean, default: false },
    canAuditChats: { type: Boolean, default: false },
    canResetPasswords: { type: Boolean, default: false },
  },
  { _id: false }
);

const googleAuthSchema = new Schema<IGoogleAuth>(
  {
    connected: { type: Boolean, default: false },
    email: { type: String },
    encryptedRefreshToken: { type: String, select: false },
    connectedAt: { type: Date },
  },
  { _id: false }
);

const userSchema = new Schema<IUser>(
  {
    fullName: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    whatsappNumber: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    passwordHash: { type: String, required: true, select: false },
    role: {
      type: String,
      enum: ['master_admin', 'admin', 'teacher', 'student'],
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['pending', 'active', 'suspended', 'rejected'],
      default: 'pending',
      index: true,
    },
    permissions: {
      type: permissionsSchema,
      default: () => ({ ...DEFAULT_ADMIN_PERMISSIONS }),
    },
    googleAuth: {
      type: googleAuthSchema,
      default: () => ({ connected: false }),
    },
    mustChangePassword: { type: Boolean, default: false },
    lastSeenAt: { type: Date },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

export function getEffectivePermissions(user: Pick<IUser, 'role' | 'permissions'>): AdminPermissions {
  if (user.role === 'master_admin') {
    return { ...FULL_ADMIN_PERMISSIONS };
  }
  if (user.role === 'admin') {
    return {
      canApproveUsers: Boolean(user.permissions?.canApproveUsers),
      canManageTeachers: Boolean(user.permissions?.canManageTeachers),
      canManageStudents: Boolean(user.permissions?.canManageStudents),
      canAssignTeacherStudent: Boolean(user.permissions?.canAssignTeacherStudent),
      canCreateMeetLinks: Boolean(user.permissions?.canCreateMeetLinks),
      canAuditChats: Boolean(user.permissions?.canAuditChats),
      canResetPasswords: Boolean(user.permissions?.canResetPasswords),
    };
  }
  return { ...DEFAULT_ADMIN_PERMISSIONS };
}

export function serializeUser(user: IUser) {
  return {
    id: user._id.toString(),
    fullName: user.fullName,
    whatsappNumber: user.whatsappNumber,
    role: user.role,
    status: user.status,
    permissions: getEffectivePermissions(user),
    googleConnected: Boolean(user.googleAuth?.connected),
    googleEmail: user.googleAuth?.email || null,
    mustChangePassword: Boolean(user.mustChangePassword),
    lastSeenAt: user.lastSeenAt || null,
    createdAt: user.createdAt,
  };
}

/**
 * Strict phone-number privacy masking:
 * - Master Admin, Admins, and a user viewing their own profile see full whatsappNumber.
 * - Teachers and Students NEVER receive another user's personal WhatsApp number.
 */
export function serializeUserForViewer(target: IUser, viewer: IUser) {
  const base = serializeUser(target);
  const canSeeNumber =
    viewer.role === 'master_admin' ||
    viewer.role === 'admin' ||
    viewer._id.equals(target._id);

  if (canSeeNumber) {
    return base;
  }

  return {
    ...base,
    whatsappNumber: null as string | null,
  };
}

export const User = mongoose.model<IUser>('User', userSchema);
