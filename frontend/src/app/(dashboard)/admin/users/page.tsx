'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  UserPlus,
  Check,
  X,
  KeyRound,
  Shield,
  Trash2,
  Ban,
  CheckCircle2,
  Copy,
  Search,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { apiFetch, ApiError, ROLE_BADGE_STYLES } from '@/lib/api';
import { User, AdminPermissions } from '@/lib/types';

export default function AdminUsersPage() {
  const { user } = useAuth();
  const { lang, t, roleLabel, statusLabel, permissionList } = useLanguage();
  const [tab, setTab] = useState<'pending' | 'directory' | 'admins'>('directory');
  const [users, setUsers] = useState<User[]>([]);
  const [pendingUsers, setPendingUsers] = useState<User[]>([]);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newWhatsapp, setNewWhatsapp] = useState('+880');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<'admin' | 'teacher' | 'student'>('student');
  const [creating, setCreating] = useState(false);

  const [resetResult, setResetResult] = useState<{ name: string; password: string } | null>(null);

  const isMaster = user?.role === 'master_admin';
  const perms = user?.permissions;

  const loadData = useCallback(async () => {
    setError('');
    try {
      const promises: Promise<void>[] = [];

      promises.push(
        apiFetch<{ users: User[] }>(
          `/users?${new URLSearchParams({
            ...(roleFilter ? { role: roleFilter } : {}),
            ...(search ? { search } : {}),
          }).toString()}`
        )
          .then((res) => setUsers(res.users))
          .catch(() => setUsers([]))
      );

      if (isMaster || perms?.canApproveUsers) {
        promises.push(
          apiFetch<{ users: User[] }>('/users/pending')
            .then((res) => setPendingUsers(res.users))
            .catch(() => setPendingUsers([]))
        );
      }

      await Promise.all(promises);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load users');
    }
  }, [isMaster, perms?.canApproveUsers, roleFilter, search]);

  useEffect(() => {
    if (user) loadData();
  }, [user, loadData]);

  const handleStatusChange = async (id: string, status: 'active' | 'suspended' | 'rejected') => {
    setError('');
    setNotice('');
    try {
      await apiFetch(`/users/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setNotice(
        lang === 'bn'
          ? `অ্যাকাউন্টের অবস্থা "${statusLabel(status)}" করা হয়েছে।`
          : `Account updated to ${status}.`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update status');
    }
  };

  const handleTogglePermission = async (
    adminUser: User,
    key: keyof AdminPermissions,
    value: boolean
  ) => {
    setError('');
    try {
      const res = await apiFetch<{ user: User }>(`/users/${adminUser.id}/permissions`, {
        method: 'PATCH',
        body: JSON.stringify({ [key]: value }),
      });
      setUsers((prev) => prev.map((u) => (u.id === adminUser.id ? res.user : u)));
      setNotice(
        lang === 'bn'
          ? `${adminUser.fullName}-এর ক্ষমতা আপডেট করা হয়েছে।`
          : `Updated permissions for ${adminUser.fullName}.`
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update permission');
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError('');
    try {
      await apiFetch('/users', {
        method: 'POST',
        body: JSON.stringify({
          fullName: newName.trim(),
          whatsappNumber: newWhatsapp.trim(),
          password: newPassword,
          role: newRole,
        }),
      });
      setShowCreate(false);
      setNewName('');
      setNewWhatsapp('+880');
      setNewPassword('');
      setNotice(
        lang === 'bn'
          ? `${roleLabel(newRole)} অ্যাকাউন্ট সফলভাবে তৈরি হয়েছে।`
          : `Created ${roleLabel(newRole)} account successfully.`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create account');
    } finally {
      setCreating(false);
    }
  };

  const handleResetPassword = async (target: User) => {
    setError('');
    try {
      const res = await apiFetch<{ temporaryPassword: string }>(
        `/users/${target.id}/reset-password`,
        { method: 'POST' }
      );
      setResetResult({ name: target.fullName, password: res.temporaryPassword });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to reset password');
    }
  };

  const handleDelete = async (target: User) => {
    const confirmText =
      lang === 'bn'
        ? `${target.fullName} (${target.whatsappNumber || ''})-এর অ্যাকাউন্ট স্থায়ীভাবে মুছে ফেলবেন?`
        : `Permanently delete ${target.fullName} (${target.whatsappNumber || ''})?`;
    if (!confirm(confirmText)) return;
    setError('');
    try {
      await apiFetch(`/users/${target.id}`, { method: 'DELETE' });
      setNotice(
        lang === 'bn' ? `${target.fullName}-কে মুছে ফেলা হয়েছে।` : `Deleted ${target.fullName}.`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete user');
    }
  };

  if (!user || (user.role !== 'master_admin' && user.role !== 'admin')) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
        {t('onlyAdminUsersAccess')}
      </div>
    );
  }

  const canCreateAny = isMaster || perms?.canManageTeachers || perms?.canManageStudents;
  const adminAccounts = users.filter((u) => u.role === 'admin');
  const directoryUsers = users.filter((u) => u.status !== 'pending');

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t('usersTitle')}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {isMaster ? t('usersMasterSubtitle') : t('usersAdminSubtitle')}
          </p>
        </div>

        {canCreateAny && (
          <button
            onClick={() => {
              if (!isMaster) {
                setNewRole(perms?.canManageStudents ? 'student' : 'teacher');
              }
              setShowCreate(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            <UserPlus className="h-4 w-4" />
            {t('createAccount')}
          </button>
        )}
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

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          onClick={() => setTab('directory')}
          className={`rounded-xl px-4 py-2 text-sm font-semibold ${
            tab === 'directory'
              ? 'bg-emerald-600 text-white'
              : 'bg-white text-slate-600 hover:bg-slate-100'
          }`}
        >
          {t('tabDirectory')} ({directoryUsers.length})
        </button>

        {(isMaster || perms?.canApproveUsers) && (
          <button
            onClick={() => setTab('pending')}
            className={`rounded-xl px-4 py-2 text-sm font-semibold ${
              tab === 'pending'
                ? 'bg-amber-500 text-white'
                : 'bg-white text-slate-600 hover:bg-slate-100'
            }`}
          >
            {t('tabPending')} ({pendingUsers.length})
          </button>
        )}

        {isMaster && (
          <button
            onClick={() => setTab('admins')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold ${
              tab === 'admins'
                ? 'bg-indigo-600 text-white'
                : 'bg-white text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Shield className="h-4 w-4" />
            {t('tabAdminPowers')} ({adminAccounts.length})
          </button>
        )}
      </div>

      {tab === 'pending' && (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          {pendingUsers.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">{t('noPendingSignups')}</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {pendingUsers.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900">{p.fullName}</span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${
                          ROLE_BADGE_STYLES[p.role]
                        }`}
                      >
                        {roleLabel(p.role)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {t('whatsappNumber')}: {p.whatsappNumber} • {t('requestedAt')}:{' '}
                      {new Date(p.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleStatusChange(p.id, 'active')}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <Check className="h-3.5 w-3.5" /> {t('approve')}
                    </button>
                    <button
                      onClick={() => handleStatusChange(p.id, 'rejected')}
                      className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
                    >
                      <X className="h-3.5 w-3.5" /> {t('reject')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'directory' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('searchUsersPlaceholder')}
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-4 text-sm outline-none focus:border-emerald-500"
              />
            </div>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm outline-none focus:border-emerald-500"
            >
              <option value="">{t('allRoles')}</option>
              {isMaster && <option value="admin">{roleLabel('admin')}</option>}
              <option value="teacher">{roleLabel('teacher')}</option>
              <option value="student">{roleLabel('student')}</option>
            </select>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">{t('colUser')}</th>
                  <th className="px-4 py-3">{t('colRole')}</th>
                  <th className="px-4 py-3">{t('colStatus')}</th>
                  <th className="px-4 py-3 text-right">{t('colActions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {directoryUsers.map((u) => {
                  const canManageThis =
                    u.role !== 'master_admin' &&
                    (isMaster ||
                      (u.role === 'teacher' && perms?.canManageTeachers) ||
                      (u.role === 'student' && perms?.canManageStudents));
                  const canResetThis =
                    u.role !== 'master_admin' &&
                    (isMaster || (u.role !== 'admin' && perms?.canResetPasswords));

                  return (
                    <tr key={u.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{u.fullName}</p>
                        {u.whatsappNumber && (
                          <p className="font-mono text-xs text-slate-500">{u.whatsappNumber}</p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                            ROLE_BADGE_STYLES[u.role]
                          }`}
                        >
                          {roleLabel(u.role)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            u.status === 'active'
                              ? 'bg-emerald-100 text-emerald-700'
                              : u.status === 'suspended'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-red-100 text-red-700'
                          }`}
                        >
                          {statusLabel(u.status)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {canResetThis && (
                            <button
                              onClick={() => handleResetPassword(u)}
                              title={t('changePassword')}
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                            >
                              <KeyRound className="h-4 w-4" />
                            </button>
                          )}
                          {canManageThis && u.status === 'active' && (
                            <button
                              onClick={() => handleStatusChange(u.id, 'suspended')}
                              title={statusLabel('suspended')}
                              className="rounded-lg border border-amber-200 p-1.5 text-amber-700 hover:bg-amber-50"
                            >
                              <Ban className="h-4 w-4" />
                            </button>
                          )}
                          {canManageThis && u.status !== 'active' && (
                            <button
                              onClick={() => handleStatusChange(u.id, 'active')}
                              title={statusLabel('active')}
                              className="rounded-lg border border-emerald-200 p-1.5 text-emerald-700 hover:bg-emerald-50"
                            >
                              <CheckCircle2 className="h-4 w-4" />
                            </button>
                          )}
                          {canManageThis && (
                            <button
                              onClick={() => handleDelete(u)}
                              className="rounded-lg border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'admins' && isMaster && (
        <div className="space-y-4">
          {adminAccounts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <p className="text-sm text-slate-500">{t('noAdminsYet')}</p>
            </div>
          ) : (
            adminAccounts.map((admin) => (
              <div
                key={admin.id}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
              >
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">{admin.fullName}</h3>
                    <p className="font-mono text-xs text-slate-500">{admin.whatsappNumber}</p>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      admin.status === 'active'
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {statusLabel(admin.status)}
                  </span>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {permissionList.map((perm) => {
                    const checked = admin.permissions[perm.key];
                    return (
                      <label
                        key={perm.key}
                        className={`flex cursor-pointer items-start justify-between gap-3 rounded-xl border p-3.5 transition ${
                          checked
                            ? 'border-indigo-200 bg-indigo-50/50'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div>
                          <p className="text-sm font-semibold text-slate-900">{perm.label}</p>
                          <p className="mt-0.5 text-xs text-slate-500">{perm.description}</p>
                        </div>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            handleTogglePermission(admin, perm.key, e.target.checked)
                          }
                          className="mt-1 h-4 w-4 accent-indigo-600"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">{t('createPreApprovedTitle')}</h3>
              <button
                onClick={() => setShowCreate(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCreateUser} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {t('roleLabel')}
                </label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as 'admin' | 'teacher' | 'student')}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-emerald-500"
                >
                  {isMaster && <option value="admin">{roleLabel('admin')}</option>}
                  {(isMaster || perms?.canManageTeachers) && (
                    <option value="teacher">{roleLabel('teacher')}</option>
                  )}
                  {(isMaster || perms?.canManageStudents) && (
                    <option value="student">{roleLabel('student')}</option>
                  )}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {t('fullName')}
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {t('whatsappNumber')}
                </label>
                <input
                  type="tel"
                  required
                  value={newWhatsapp}
                  onChange={(e) => setNewWhatsapp(e.target.value)}
                  placeholder="+8801712345678"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {t('initialPassword')}
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={t('passwordMinPlaceholder')}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>
              <button
                type="submit"
                disabled={creating}
                className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {creating ? t('creating') : t('createActiveBtn')}
              </button>
            </form>
          </div>
        </div>
      )}

      {resetResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900">{t('tempPasswordTitle')}</h3>
            <p className="mt-1 text-xs text-slate-500">
              <strong>{resetResult.name}</strong> — {t('tempPasswordDesc')}
            </p>
            <div className="mt-4 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
              <code className="text-base font-bold tracking-wider text-emerald-900">
                {resetResult.password}
              </code>
              <button
                onClick={() => navigator.clipboard.writeText(resetResult.password)}
                className="rounded-lg bg-white p-1.5 text-emerald-700 shadow-sm hover:bg-emerald-100"
              >
                <Copy className="h-4 w-4" />
              </button>
            </div>
            <button
              onClick={() => setResetResult(null)}
              className="mt-4 w-full rounded-xl bg-slate-900 py-2 text-sm font-semibold text-white hover:bg-slate-800"
            >
              {t('done')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
