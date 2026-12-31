'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  MessageSquare,
  Video,
  Users,
  Link2,
  ShieldCheck,
  GraduationCap,
  BookOpen,
  ArrowRight,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { apiFetch } from '@/lib/api';
import { AssignmentItem, Contact } from '@/lib/types';

export default function DashboardPage() {
  const { user } = useAuth();
  const { t, roleLabel, permissionList } = useLanguage();
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [assignments, setAssignments] = useState<AssignmentItem[]>([]);
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    let active = true;

    async function load() {
      try {
        const [contactsRes, assignRes] = await Promise.all([
          apiFetch<{ contacts: Contact[] }>('/chat/contacts'),
          apiFetch<{ assignments: AssignmentItem[] }>('/assignments'),
        ]);
        if (!active) return;
        setContacts(contactsRes.contacts);
        setAssignments(assignRes.assignments);

        if (user?.role === 'master_admin' || user?.permissions.canApproveUsers) {
          const pend = await apiFetch<{ users: unknown[] }>('/users/pending').catch(() => ({
            users: [],
          }));
          if (active) setPendingCount(pend.users.length);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [user]);

  if (!user) return null;

  const canCreateMeet =
    user.role === 'master_admin' ||
    user.role === 'teacher' ||
    (user.role === 'admin' && user.permissions.canCreateMeetLinks);

  const unreadTotal = contacts.reduce((sum, c) => sum + c.unreadCount, 0);

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-600">
              {roleLabel(user.role)} {t('portal')}
            </p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">
              {t('welcomeBack')}, {user.fullName}
            </h1>
            {user.whatsappNumber && (
              <p className="mt-1 text-sm text-slate-500">
                {t('whatsappId')}:{' '}
                <span className="font-mono text-slate-700">{user.whatsappNumber}</span>
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/chat"
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
            >
              <MessageSquare className="h-4 w-4" />
              {t('openChat')}
              {unreadTotal > 0 && (
                <span className="rounded-full bg-white px-2 py-0.5 text-xs font-bold text-emerald-700">
                  {unreadTotal}
                </span>
              )}
            </Link>
            {canCreateMeet && (
              <Link
                href="/meetings"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Video className="h-4 w-4 text-emerald-600" />
                {t('createGoogleMeet')}
              </Link>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">{t('chatContacts')}</span>
            <MessageSquare className="h-5 w-5 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {loading ? '—' : contacts.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {user.role === 'student'
              ? t('studentContactsHint')
              : user.role === 'teacher'
                ? t('teacherContactsHint')
                : t('adminContactsHint')}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">
              {user.role === 'student'
                ? t('assignedTeachers')
                : user.role === 'teacher'
                  ? t('assignedStudents')
                  : t('activeAssignments')}
            </span>
            <Link2 className="h-5 w-5 text-sky-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {loading ? '—' : assignments.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">{t('manyToManyHint')}</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">{t('unreadMessages')}</span>
            <BookOpen className="h-5 w-5 text-indigo-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">{loading ? '—' : unreadTotal}</p>
          <p className="mt-1 text-xs text-slate-500">{t('directChatHint')}</p>
        </div>

        {(user.role === 'master_admin' || user.permissions.canApproveUsers) && (
          <Link
            href="/admin/users"
            className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5 shadow-sm transition hover:bg-amber-50"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-amber-800">{t('pendingSignups')}</span>
              <Users className="h-5 w-5 text-amber-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-amber-900">
              {loading ? '—' : pendingCount}
            </p>
            <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-amber-700">
              {t('reviewRequests')} <ArrowRight className="h-3 w-3" />
            </p>
          </Link>
        )}
      </div>

      {user.role === 'admin' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-4 flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-semibold text-slate-900">{t('yourAdminPowers')}</h2>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {permissionList.map((perm) => {
              const enabled = user.permissions[perm.key];
              return (
                <div
                  key={perm.key}
                  className={`rounded-xl border p-3.5 ${
                    enabled
                      ? 'border-emerald-200 bg-emerald-50/60'
                      : 'border-slate-200 bg-slate-50/60 opacity-65'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900">{perm.label}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                        enabled
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {enabled ? t('enabled') : t('disabled')}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{perm.description}</p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {(user.role === 'teacher' || user.role === 'student') && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <GraduationCap className="h-5 w-5 text-emerald-600" />
              <h2 className="text-base font-semibold text-slate-900">
                {user.role === 'teacher' ? t('yourAssignedStudents') : t('yourAssignedTeachers')}
              </h2>
            </div>
            <Link
              href="/chat"
              className="text-sm font-medium text-emerald-600 hover:text-emerald-700"
            >
              {t('messageInChat')}
            </Link>
          </div>
          {assignments.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
              {user.role === 'teacher' ? t('noStudentsAssigned') : t('noTeachersAssigned')}
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {assignments.map((a) => {
                const person = user.role === 'teacher' ? a.student : a.teacher;
                return (
                  <div
                    key={a.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 p-4"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">{person.fullName}</p>
                      {person.whatsappNumber && (
                        <p className="text-xs text-slate-500">{person.whatsappNumber}</p>
                      )}
                      {a.notes && <p className="mt-1 text-xs text-emerald-700">{a.notes}</p>}
                    </div>
                    <Link
                      href={`/chat?contact=${person.id}`}
                      className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                    >
                      {t('chatBtn')}
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
