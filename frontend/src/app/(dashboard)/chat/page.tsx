'use client';

import React, { useEffect, useState, useRef, useCallback, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Send,
  Search,
  Video,
  ExternalLink,
  MessageSquare,
  Lock,
  Link2,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useSocket } from '@/context/SocketContext';
import { useLanguage } from '@/context/LanguageContext';
import { apiFetch, ApiError, ROLE_BADGE_STYLES } from '@/lib/api';
import { Contact, ChatMessage } from '@/lib/types';

function ChatContent() {
  const { user } = useAuth();
  const { socket } = useSocket();
  const { t, roleLabel } = useLanguage();
  const searchParams = useSearchParams();
  const initialContactId = searchParams.get('contact');

  const [contacts, setContacts] = useState<Contact[]>([]);
  const [search, setSearch] = useState('');
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [canSend, setCanSend] = useState(true);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loadingContacts, setLoadingContacts] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [isOtherTyping, setIsOtherTyping] = useState(false);

  const [showMeetModal, setShowMeetModal] = useState(false);
  const [meetTitle, setMeetTitle] = useState('');
  const [meetSubmitting, setMeetSubmitting] = useState(false);
  const [meetError, setMeetError] = useState('');

  const bottomRef = useRef<HTMLDivElement>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const canCreateMeet =
    user?.role === 'master_admin' ||
    user?.role === 'teacher' ||
    (user?.role === 'admin' && user.permissions.canCreateMeetLinks);

  const loadContacts = useCallback(async () => {
    try {
      const data = await apiFetch<{ contacts: Contact[] }>('/chat/contacts');
      setContacts(data.contacts);
      return data.contacts;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load contacts');
      return [];
    } finally {
      setLoadingContacts(false);
    }
  }, []);

  const openChatWith = useCallback(async (contact: Contact) => {
    setSelectedContact(contact);
    setLoadingMessages(true);
    setError('');
    setIsOtherTyping(false);
    try {
      const convRes = await apiFetch<{ conversation: { id: string; canSend: boolean } }>(
        '/chat/conversations',
        {
          method: 'POST',
          body: JSON.stringify({ recipientId: contact.id }),
        }
      );
      setConversationId(convRes.conversation.id);
      const msgRes = await apiFetch<{
        messages: ChatMessage[];
        canSend: boolean;
      }>(`/chat/conversations/${convRes.conversation.id}/messages`);
      setMessages(msgRes.messages);
      setCanSend(msgRes.canSend);
      setContacts((prev) =>
        prev.map((c) => (c.id === contact.id ? { ...c, unreadCount: 0 } : c))
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to open chat');
    } finally {
      setLoadingMessages(false);
    }
  }, []);

  useEffect(() => {
    loadContacts().then((list) => {
      if (initialContactId) {
        const match = list.find((c) => c.id === initialContactId);
        if (match) openChatWith(match);
      }
    });
  }, [loadContacts, initialContactId, openChatWith]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    if (!socket || !user) return;

    const handleNewMessage = (payload: { message: ChatMessage; conversationId: string }) => {
      const msg = payload.message;
      if (conversationId && payload.conversationId === conversationId) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        if (msg.recipientId === user.id) {
          socket.emit('chat:mark_read', { conversationId });
        }
      } else if (msg.recipientId === user.id) {
        setContacts((prev) =>
          prev.map((c) =>
            c.id === msg.senderId ? { ...c, unreadCount: c.unreadCount + 1 } : c
          )
        );
      }
    };

    const handlePresence = (data: { userId: string; online: boolean }) => {
      setContacts((prev) =>
        prev.map((c) => (c.id === data.userId ? { ...c, online: data.online } : c))
      );
      setSelectedContact((prev) =>
        prev && prev.id === data.userId ? { ...prev, online: data.online } : prev
      );
    };

    const handleTyping = (data: {
      conversationId: string;
      userId: string;
      isTyping: boolean;
    }) => {
      if (data.conversationId === conversationId && data.userId !== user.id) {
        setIsOtherTyping(data.isTyping);
      }
    };

    socket.on('chat:new_message', handleNewMessage);
    socket.on('presence:update', handlePresence);
    socket.on('chat:typing', handleTyping);

    return () => {
      socket.off('chat:new_message', handleNewMessage);
      socket.off('presence:update', handlePresence);
      socket.off('chat:typing', handleTyping);
    };
  }, [socket, user, conversationId]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!conversationId || !draft.trim() || sending || !canSend) return;
    setSending(true);
    setError('');
    try {
      const res = await apiFetch<{ message: ChatMessage }>(
        `/chat/conversations/${conversationId}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({ content: draft.trim() }),
        }
      );
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );
      setDraft('');
      if (socket && selectedContact) {
        socket.emit('chat:typing', {
          conversationId,
          recipientId: selectedContact.id,
          isTyping: false,
        });
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to send message');
    } finally {
      setSending(false);
    }
  };

  const handleTypingChange = (value: string) => {
    setDraft(value);
    if (!socket || !conversationId || !selectedContact) return;
    socket.emit('chat:typing', {
      conversationId,
      recipientId: selectedContact.id,
      isTyping: value.length > 0,
    });
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      socket.emit('chat:typing', {
        conversationId,
        recipientId: selectedContact.id,
        isTyping: false,
      });
    }, 2000);
  };

  const handleQuickMeetShare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedContact) return;
    setMeetError('');
    setMeetSubmitting(true);
    try {
      await apiFetch('/meetings/create-google', {
        method: 'POST',
        body: JSON.stringify({
          title: meetTitle.trim(),
          recipientIds: [selectedContact.id],
        }),
      });
      setShowMeetModal(false);
      setMeetTitle('');
    } catch (err) {
      setMeetError(err instanceof ApiError ? err.message : 'Failed to share Meet link');
    } finally {
      setMeetSubmitting(false);
    }
  };

  const filteredContacts = contacts.filter(
    (c) =>
      c.fullName.toLowerCase().includes(search.toLowerCase()) ||
      (c.whatsappNumber && c.whatsappNumber.includes(search)) ||
      roleLabel(c.role).toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="flex h-[calc(100vh-8.5rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex w-full flex-col border-r border-slate-200 sm:w-80 shrink-0">
        <div className="border-b border-slate-200 p-4">
          <h2 className="text-base font-bold text-slate-900">{t('oneOnOneMessages')}</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {user?.role === 'student' ? t('studentContactsHint') : t('permittedContacts')}
          </p>
          <div className="relative mt-3">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('searchContacts')}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm outline-none focus:border-emerald-500 focus:bg-white"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {loadingContacts ? (
            <p className="p-4 text-center text-sm text-slate-400">{t('loadingContacts')}</p>
          ) : filteredContacts.length === 0 ? (
            <p className="p-6 text-center text-sm text-slate-400">{t('noContactsFound')}</p>
          ) : (
            filteredContacts.map((contact) => {
              const active = selectedContact?.id === contact.id;
              return (
                <button
                  key={contact.id}
                  onClick={() => openChatWith(contact)}
                  className={`flex w-full items-center gap-3 px-4 py-3.5 text-left transition ${
                    active ? 'bg-emerald-50/80' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-200 text-sm font-bold text-slate-700">
                    {contact.fullName.charAt(0).toUpperCase()}
                    <span
                      className={`absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white ${
                        contact.online ? 'bg-emerald-500' : 'bg-slate-300'
                      }`}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {contact.fullName}
                      </p>
                      {contact.unreadCount > 0 && (
                        <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-bold text-white">
                          {contact.unreadCount}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2">
                      <span
                        className={`inline-block rounded-full border px-2 py-0.2 text-[10px] font-semibold ${
                          ROLE_BADGE_STYLES[contact.role]
                        }`}
                      >
                        {roleLabel(contact.role)}
                      </span>
                      {contact.whatsappNumber && (
                        <span className="truncate text-xs text-slate-400">
                          {contact.whatsappNumber}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      <div className="hidden flex-1 flex-col sm:flex">
        {!selectedContact ? (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
              <MessageSquare className="h-7 w-7" />
            </div>
            <h3 className="text-base font-semibold text-slate-900">{t('selectContactTitle')}</h3>
            <p className="mt-1 max-w-sm text-sm text-slate-500">{t('selectContactDesc')}</p>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold text-slate-900">{selectedContact.fullName}</h3>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                      ROLE_BADGE_STYLES[selectedContact.role]
                    }`}
                  >
                    {roleLabel(selectedContact.role)}
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  {isOtherTyping
                    ? t('typing')
                    : selectedContact.online
                      ? t('onlineNow')
                      : selectedContact.whatsappNumber || t('offline')}
                </p>
              </div>

              {canCreateMeet && canSend && (
                <button
                  onClick={() => {
                    setMeetError('');
                    setShowMeetModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                >
                  <Video className="h-4 w-4" />
                  {t('shareGoogleMeet')}
                </button>
              )}
            </div>

            {error && (
              <div className="border-b border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700">
                {error}
              </div>
            )}

            <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/70 p-5">
              {loadingMessages ? (
                <p className="text-center text-sm text-slate-400">{t('loadingMessages')}</p>
              ) : messages.length === 0 ? (
                <p className="text-center text-sm text-slate-400">{t('noMessagesYet')}</p>
              ) : (
                messages.map((msg) => {
                  const isMine = msg.senderId === user?.id;
                  return (
                    <div
                      key={msg.id}
                      className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[75%] rounded-2xl px-4 py-2.5 shadow-sm ${
                          isMine
                            ? 'bg-emerald-600 text-white'
                            : 'border border-slate-200 bg-white text-slate-800'
                        }`}
                      >
                        {msg.type === 'meet_link' && msg.meetData ? (
                          <div className="space-y-2">
                            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide opacity-90">
                              <Video className="h-4 w-4" />
                              {t('meetInvitation')}
                            </div>
                            <p className="font-semibold">{msg.meetData.title}</p>
                            <a
                              href={msg.meetData.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                                isMine
                                  ? 'bg-white text-emerald-700 hover:bg-emerald-50'
                                  : 'bg-emerald-600 text-white hover:bg-emerald-700'
                              }`}
                            >
                              {t('joinGoogleMeet')}
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          </div>
                        ) : (
                          <p className="whitespace-pre-wrap text-sm">{msg.content}</p>
                        )}
                        <p
                          className={`mt-1 text-right text-[10px] ${
                            isMine ? 'text-emerald-100' : 'text-slate-400'
                          }`}
                        >
                          {new Date(msg.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={bottomRef} />
            </div>

            {canSend ? (
              <form
                onSubmit={handleSend}
                className="flex items-center gap-2 border-t border-slate-200 bg-white p-3.5"
              >
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => handleTypingChange(e.target.value)}
                  placeholder={t('messagePlaceholder')}
                  className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm outline-none focus:border-emerald-500 focus:bg-white"
                />
                <button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                  {t('send')}
                </button>
              </form>
            ) : (
              <div className="flex items-center justify-center gap-2 border-t border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-500">
                <Lock className="h-4 w-4" />
                {t('assignmentInactiveNotice')}
              </div>
            )}
          </>
        )}
      </div>

      {showMeetModal && selectedContact && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                {t('shareMeetWith')} {selectedContact.fullName}
              </h3>
              <button
                onClick={() => setShowMeetModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {meetError && (
              <div className="mb-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {meetError}
              </div>
            )}

            {!user?.googleConnected ? (
              <div className="space-y-4 rounded-xl bg-slate-50 p-4 text-center">
                <p className="text-xs text-slate-600">{t('googleNotConnectedInfo')}</p>
                <Link
                  href="/meetings"
                  onClick={() => setShowMeetModal(false)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  {t('connectGoogle')}
                </Link>
              </div>
            ) : (
              <form onSubmit={handleQuickMeetShare} className="space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    {t('meetingTitleLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={meetTitle}
                    onChange={(e) => setMeetTitle(e.target.value)}
                    placeholder={t('meetingTitlePlaceholder')}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-emerald-500"
                  />
                </div>

                <p className="rounded-xl bg-emerald-50/70 p-3 text-xs text-emerald-800">
                  {t('googleConnectedInfo')}
                </p>

                <button
                  type="submit"
                  disabled={meetSubmitting}
                  className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {meetSubmitting ? t('creatingAndSharing') : t('createAndShareInChat')}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function ChatPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-slate-500">লোড হচ্ছে...</div>}>
      <ChatContent />
    </Suspense>
  );
}
