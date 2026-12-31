const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5001/api';

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let memoryAccessToken: string | null = null;

export function setMemoryAccessToken(token: string | null) {
  memoryAccessToken = token;
}

export function getMemoryAccessToken(): string | null {
  return memoryAccessToken;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (memoryAccessToken && !headers['Authorization']) {
    headers['Authorization'] = `Bearer ${memoryAccessToken}`;
  }

  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, data.error || 'Request failed', data.code);
  }
  return data as T;
}

export const ROLE_LABELS: Record<string, string> = {
  master_admin: 'Master Admin',
  admin: 'Admin',
  teacher: 'Teacher',
  student: 'Student',
};

export const ROLE_BADGE_STYLES: Record<string, string> = {
  master_admin: 'bg-amber-100 text-amber-800 border-amber-200',
  admin: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  teacher: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  student: 'bg-sky-100 text-sky-800 border-sky-200',
};

export const PERMISSION_METADATA: {
  key: keyof import('./types').AdminPermissions;
  label: string;
  description: string;
}[] = [
  {
    key: 'canApproveUsers',
    label: 'Approve Signups',
    description: 'Approve or reject pending WhatsApp registrations',
  },
  {
    key: 'canManageTeachers',
    label: 'Manage Teachers',
    description: 'Create, edit, suspend, or delete teacher accounts',
  },
  {
    key: 'canManageStudents',
    label: 'Manage Students',
    description: 'Create, edit, suspend, or delete student accounts',
  },
  {
    key: 'canAssignTeacherStudent',
    label: 'Assign Teachers & Students',
    description: 'Link or unlink students and teachers (many-to-many)',
  },
  {
    key: 'canCreateMeetLinks',
    label: 'Create Google Meet Links',
    description: 'Generate and share Google Meet links from the platform',
  },
  {
    key: 'canAuditChats',
    label: 'Audit Teacher–Student Chats',
    description: 'Read-only access to inspect teacher–student conversations',
  },
  {
    key: 'canResetPasswords',
    label: 'Reset User Passwords',
    description: 'Issue one-time temporary passwords for teachers and students',
  },
];
