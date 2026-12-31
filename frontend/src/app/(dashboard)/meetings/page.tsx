'use client';

import React, { useEffect, useState, useCallback, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Video,
  Sparkles,
  ExternalLink,
  Copy,
  Check,
  Link2,
  Unlink,
  AlertCircle,
  CheckCircle2,
  Lock,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { apiFetch, ApiError } from '@/lib/api';
import { Contact, MeetSessionItem } from '@/lib/types';

function MeetingsContent() {
  const { user, refreshUser } = useAuth();
  const { lang, t, roleLabel } = useLanguage();
  const searchParams = useSearchParams();
  const googleBanner = searchParams.get('google');

  const [status, setStatus] = useState<{
    serverConfigured: boolean;
    canCreateMeet: boolean;
    connected: boolean;
    email: string | null;
  } | null>(null);
  const [meetings, setMeetings] = useState<MeetSessionItem[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [title, setTitle] = useState('');
  const [selectedRecipients, setSelectedRecipients] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const [statusRes, meetingsRes] = await Promise.all([
      apiFetch<{
        serverConfigured: boolean;
        canCreateMeet: boolean;
        connected: boolean;
        email: string | null;
      }>('/meetings/google/status'),
      apiFetch<{ meetings: MeetSessionItem[] }>('/meetings'),
    ]);
    setStatus(statusRes);
    setMeetings(meetingsRes.meetings);

    if (statusRes.canCreateMeet) {
      const contactsRes = await apiFetch<{ contacts: Contact[] }>('/chat/contacts');
      setContacts(contactsRes.contacts);
    }
  }, []);

  useEffect(() => {
    loadAll().catch(() => {});
    if (googleBanner === 'connected') {
      refreshUser();
    }
  }, [loadAll, googleBanner, refreshUser]);

  const handleConnectGoogle = async () => {
    setError('');
    try {
      const res = await apiFetch<{ url: string }>('/meetings/google/auth-url');
      window.location.href = res.url;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to start Google OAuth');
    }
  };

  const handleDisconnectGoogle = async () => {
    await apiFetch('/meetings/google/disconnect', { method: 'POST' });
    await refreshUser();
    await loadAll();
  };

  const toggleRecipient = (id: string) => {
    setSelectedRecipients((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleCreateMeet = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSubmitting(true);
    try {
      await apiFetch('/meetings/create-google', {
        method: 'POST',
        body: JSON.stringify({ title: title.trim(), recipientIds: selectedRecipients }),
      });
      setTitle('');
      setSelectedRecipients([]);
      setSuccess(
        lang === 'bn'
          ? selectedRecipients.length > 0
            ? 'গুগল মিট লিংক তৈরি হয়েছে এবং সরাসরি চ্যাটে শেয়ার করা হয়েছে!'
            : 'গুগল মিট লিংক সফলভাবে তৈরি হয়েছে!'
          : selectedRecipients.length > 0
            ? 'Google Meet link created and shared directly in chat!'
            : 'Google Meet link created!'
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create Meet link');
    } finally {
      setSubmitting(false);
    }
  };

  const copyLink = (id: string, url: string) => {
    navigator.clipboard.writeText(url);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  if (!user) return null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t('meetingsTitle')}</h1>
        <p className="mt-1 text-sm text-slate-500">
          {status?.canCreateMeet ? t('meetingsCreatorSubtitle') : t('meetingsStudentSubtitle')}
        </p>
      </div>

      {googleBanner === 'connected' && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {t('googleConnectedBanner')}
        </div>
      )}
      {googleBanner === 'error' && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {t('googleErrorBanner')}
        </div>
      )}

      {status?.canCreateMeet ? (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Step 1: Connect Google Account */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-emerald-600" />
              <h2 className="font-semibold text-slate-900">{t('freeGoogleOAuth')}</h2>
            </div>
            <p className="mt-2 text-xs text-slate-500">{t('freeGoogleOAuthDesc')}</p>

            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
              {status.connected ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 className="h-4 w-4" />
                    {t('connectedAs')} {status.email || 'Google'}
                  </div>
                  <button
                    onClick={handleDisconnectGoogle}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <Unlink className="h-3.5 w-3.5" />
                    {t('disconnectGoogle')}
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs text-slate-600">
                    {status.serverConfigured ? t('notConnectedYet') : t('oauthNotConfigured')}
                  </p>
                  <button
                    onClick={handleConnectGoogle}
                    disabled={!status.serverConfigured}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    {t('connectGoogle')}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Step 2: Auto-Generate & Share Google Meet */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-2">
            <h2 className="mb-4 font-semibold text-slate-900">{t('createAndShareMeet')}</h2>

            {error && (
              <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {error}
              </div>
            )}
            {success && (
              <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-700">
                {success}
              </div>
            )}

            {!status.connected ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
                <p className="text-sm text-slate-600">{t('googleNotConnectedInfo')}</p>
                <button
                  onClick={handleConnectGoogle}
                  disabled={!status.serverConfigured}
                  className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Link2 className="h-4 w-4" />
                  {t('connectGoogle')}
                </button>
              </div>
            ) : (
              <form onSubmit={handleCreateMeet} className="space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    {t('meetingTitleLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={t('meetingTitlePlaceholder')}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-xs font-semibold text-slate-700">
                    {t('shareInChatWith')} ({selectedRecipients.length} {t('selectedCount')})
                  </label>
                  {contacts.length === 0 ? (
                    <p className="text-xs text-slate-400">{t('noContactsToShare')}</p>
                  ) : (
                    <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-200 p-2 grid gap-1.5 sm:grid-cols-2">
                      {contacts.map((c) => {
                        const checked = selectedRecipients.includes(c.id);
                        return (
                          <label
                            key={c.id}
                            className={`flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs ${
                              checked ? 'bg-emerald-50 text-emerald-800' : 'hover:bg-slate-50'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleRecipient(c.id)}
                              className="accent-emerald-600"
                            />
                            <span className="truncate font-medium">{c.fullName}</span>
                            <span className="text-[10px] text-slate-400">
                              ({roleLabel(c.role)})
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Video className="h-4 w-4" />
                  {submitting ? t('creating') : t('autoCreateAndShare')}
                </button>
              </form>
            )}
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
          <Lock className="h-4 w-4 shrink-0 text-slate-400" />
          {t('studentMeetNotice')}
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="mb-4 font-semibold text-slate-900">{t('recentMeetings')}</h2>
        {meetings.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-400">{t('noMeetingsYet')}</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {meetings.map((m) => (
              <div
                key={m.id}
                className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="font-semibold text-slate-900">{m.title}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {t('host')}: {m.createdBy?.fullName || '—'} •{' '}
                    {new Date(m.createdAt).toLocaleString()}
                  </p>
                  {m.sharedWith.length > 0 && (
                    <p className="mt-1 text-xs text-slate-400">
                      {t('sharedWith')}: {m.sharedWith.map((u) => u.fullName).join(', ')}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => copyLink(m.id, m.meetUrl)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {copiedId === m.id ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" /> {t('copied')}
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" /> {t('copy')}
                      </>
                    )}
                  </button>
                  <a
                    href={m.meetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    {t('joinMeet')} <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function MeetingsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-slate-500">লোড হচ্ছে...</div>}>
      <MeetingsContent />
    </Suspense>
  );
}
