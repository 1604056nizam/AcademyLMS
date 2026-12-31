'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { Link2, Unlink, Plus } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { apiFetch, ApiError } from '@/lib/api';
import { AssignmentItem, User } from '@/lib/types';

export default function AssignmentsPage() {
  const { user } = useAuth();
  const { lang, t } = useLanguage();
  const [teachers, setTeachers] = useState<User[]>([]);
  const [students, setStudents] = useState<User[]>([]);
  const [assignments, setAssignments] = useState<AssignmentItem[]>([]);
  const [teacherId, setTeacherId] = useState('');
  const [studentId, setStudentId] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const canAssign =
    user?.role === 'master_admin' ||
    (user?.role === 'admin' && user.permissions.canAssignTeacherStudent);

  const loadAll = useCallback(async () => {
    try {
      const [tRes, sRes, aRes] = await Promise.all([
        apiFetch<{ users: User[] }>('/users?role=teacher&status=active'),
        apiFetch<{ users: User[] }>('/users?role=student&status=active'),
        apiFetch<{ assignments: AssignmentItem[] }>('/assignments'),
      ]);
      setTeachers(tRes.users);
      setStudents(sRes.users);
      setAssignments(aRes.assignments);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load assignments');
    }
  }, []);

  useEffect(() => {
    if (canAssign) loadAll();
  }, [canAssign, loadAll]);

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teacherId || !studentId) return;
    setError('');
    setNotice('');
    setSubmitting(true);
    try {
      await apiFetch('/assignments', {
        method: 'POST',
        body: JSON.stringify({ teacherId, studentId, notes: notes.trim() || undefined }),
      });
      setNotes('');
      setNotice(
        lang === 'bn'
          ? 'শিক্ষক ও শিক্ষার্থী সফলভাবে যুক্ত হয়েছে! এখন তারা ১-বনাম-১ চ্যাট করতে পারবেন।'
          : 'Teacher and student connected successfully! They can now chat 1-on-1.'
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create assignment');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemove = async (id: string) => {
    setError('');
    setNotice('');
    try {
      await apiFetch(`/assignments/${id}`, { method: 'DELETE' });
      setNotice(lang === 'bn' ? 'সংযোগ বিচ্ছিন্ন করা হয়েছে।' : 'Assignment removed.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to remove assignment');
    }
  };

  if (!canAssign) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
        {t('noAssignPermission')}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t('assignmentsTitle')}</h1>
        <p className="mt-1 text-sm text-slate-500">{t('assignmentsSubtitle')}</p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-700">
          {notice}
        </div>
      )}

      <form
        onSubmit={handleAssign}
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <h2 className="mb-4 flex items-center gap-2 font-semibold text-slate-900">
          <Link2 className="h-5 w-5 text-emerald-600" />
          {t('connectTeacherStudent')}
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              {t('activeTeacher')}
            </label>
            <select
              required
              value={teacherId}
              onChange={(e) => setTeacherId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
            >
              <option value="">{t('selectTeacher')}</option>
              {teachers.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.fullName} {item.whatsappNumber ? `(${item.whatsappNumber})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              {t('activeStudent')}
            </label>
            <select
              required
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
            >
              <option value="">{t('selectStudent')}</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName} {s.whatsappNumber ? `(${s.whatsappNumber})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              {t('subjectNote')}
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t('subjectNotePlaceholder')}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting || !teacherId || !studentId}
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          {submitting ? t('assigning') : t('createAssignment')}
        </button>
      </form>

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">{t('colTeacher')}</th>
              <th className="px-4 py-3">{t('colStudent')}</th>
              <th className="px-4 py-3">{t('colNotes')}</th>
              <th className="px-4 py-3 text-right">{t('colAction')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {assignments.length === 0 ? (
              <tr>
                <td colSpan={4} className="p-8 text-center text-slate-400">
                  {t('noAssignmentsYet')}
                </td>
              </tr>
            ) : (
              assignments.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50/60">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900">{a.teacher.fullName}</p>
                    {a.teacher.whatsappNumber && (
                      <p className="font-mono text-xs text-slate-500">{a.teacher.whatsappNumber}</p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900">{a.student.fullName}</p>
                    {a.student.whatsappNumber && (
                      <p className="font-mono text-xs text-slate-500">{a.student.whatsappNumber}</p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">{a.notes || '—'}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => handleRemove(a.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                    >
                      <Unlink className="h-3.5 w-3.5" /> {t('unassign')}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
