'use client';

import React, { useEffect, useState } from 'react';
import { Eye, Search, Video, ExternalLink } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { apiFetch, ApiError } from '@/lib/api';
import { AuditConversationItem, ChatMessage, User } from '@/lib/types';

export default function AuditPage() {
  const { user } = useAuth();
  const { t, roleLabel } = useLanguage();
  const [conversations, setConversations] = useState<AuditConversationItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [participants, setParticipants] = useState<User[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [loadingMessages, setLoadingMessages] = useState(false);

  const canAudit =
    user?.role === 'master_admin' || (user?.role === 'admin' && user.permissions.canAuditChats);

  useEffect(() => {
    if (!canAudit) return;
    apiFetch<{ conversations: AuditConversationItem[] }>(
      `/audit/conversations${search ? `?search=${encodeURIComponent(search)}` : ''}`
    )
      .then((res) => setConversations(res.conversations))
      .catch((err) =>
        setError(err instanceof ApiError ? err.message : 'Failed to load conversations')
      );
  }, [canAudit, search]);

  const openThread = async (id: string) => {
    setSelectedId(id);
    setLoadingMessages(true);
    setError('');
    try {
      const res = await apiFetch<{ participants: User[]; messages: ChatMessage[] }>(
        `/audit/conversations/${id}/messages`
      );
      setParticipants(res.participants);
      setMessages(res.messages);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to open audit thread');
    } finally {
      setLoadingMessages(false);
    }
  };

  if (!canAudit) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
        {t('noAuditPermission')}
      </div>
    );
  }

  const participantMap = new Map(participants.map((p) => [p.id, p]));

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t('auditTitle')}</h1>
        <p className="mt-1 text-sm text-slate-500">{t('auditSubtitle')}</p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="flex h-[calc(100vh-14rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex w-80 shrink-0 flex-col border-r border-slate-200">
          <div className="border-b border-slate-200 p-3.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('searchAuditPlaceholder')}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {conversations.length === 0 ? (
              <p className="p-6 text-center text-sm text-slate-400">{t('noAuditThreads')}</p>
            ) : (
              conversations.map((c) => (
                <button
                  key={c.id}
                  onClick={() => openThread(c.id)}
                  className={`w-full p-4 text-left transition ${
                    selectedId === c.id ? 'bg-indigo-50' : 'hover:bg-slate-50'
                  }`}
                >
                  <p className="text-sm font-semibold text-slate-900">
                    {c.participants.map((p) => p.fullName).join(' ↔ ')}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {c.participants.map((p) => roleLabel(p.role)).join(' ও ')}
                  </p>
                  <p className="mt-1 truncate text-xs text-slate-400">
                    {c.lastMessagePreview || t('noMessagesInThread')}
                  </p>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="flex flex-1 flex-col bg-slate-50/70">
          {!selectedId ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <Eye className="mb-2 h-8 w-8 text-slate-400" />
              <p className="text-sm text-slate-500">{t('selectAuditThread')}</p>
            </div>
          ) : (
            <>
              <div className="border-b border-slate-200 bg-white px-5 py-3.5">
                <p className="text-sm font-semibold text-slate-900">
                  {participants.map((p) => `${p.fullName} (${roleLabel(p.role)})`).join(' ↔ ')}
                </p>
                <p className="text-xs text-indigo-600">{t('readOnlyAuditMode')}</p>
              </div>
              <div className="flex-1 space-y-3 overflow-y-auto p-5">
                {loadingMessages ? (
                  <p className="text-center text-sm text-slate-400">{t('loadingMessages')}</p>
                ) : messages.length === 0 ? (
                  <p className="text-center text-sm text-slate-400">{t('noMessagesInThread')}</p>
                ) : (
                  messages.map((msg) => {
                    const sender = participantMap.get(msg.senderId);
                    return (
                      <div
                        key={msg.id}
                        className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm"
                      >
                        <div className="mb-1 flex items-center justify-between">
                          <span className="text-xs font-semibold text-slate-800">
                            {sender ? `${sender.fullName} (${roleLabel(sender.role)})` : '—'}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {new Date(msg.createdAt).toLocaleString()}
                          </span>
                        </div>
                        {msg.type === 'meet_link' && msg.meetData ? (
                          <div className="flex items-center gap-2 text-sm text-emerald-700">
                            <Video className="h-4 w-4" />
                            <span>{msg.meetData.title}</span>
                            <a
                              href={msg.meetData.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 underline"
                            >
                              {t('joinMeet')} <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                        ) : (
                          <p className="whitespace-pre-wrap text-sm text-slate-700">
                            {msg.content}
                          </p>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
