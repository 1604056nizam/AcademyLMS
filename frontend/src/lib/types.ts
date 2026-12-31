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

export interface User {
  id: string;
  fullName: string;
  whatsappNumber: string | null;
  role: UserRole;
  status: UserStatus;
  permissions: AdminPermissions;
  googleConnected: boolean;
  googleEmail: string | null;
  mustChangePassword: boolean;
  lastSeenAt: string | null;
  createdAt: string;
}

export interface Contact extends User {
  online: boolean;
  unreadCount: number;
}

export interface AssignmentItem {
  id: string;
  teacher: User;
  student: User;
  notes: string;
  createdAt: string;
}

export interface MeetData {
  url: string;
  title: string;
  source: 'google_api' | 'manual';
  meetSessionId?: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  recipientId: string;
  type: 'text' | 'meet_link';
  content: string;
  meetData: MeetData | null;
  readAt: string | null;
  createdAt: string;
}

export interface ConversationSummary {
  id: string;
  otherUser: User & { online: boolean };
  canSend: boolean;
  lastMessagePreview: string;
  lastMessageAt: string;
  unreadCount: number;
}

export interface MeetSessionItem {
  id: string;
  title: string;
  meetUrl: string;
  source: 'google_api' | 'manual';
  createdBy: User | null;
  sharedWith: User[];
  createdAt: string;
}

export interface AuditConversationItem {
  id: string;
  participants: User[];
  lastMessagePreview: string;
  lastMessageAt: string;
}
