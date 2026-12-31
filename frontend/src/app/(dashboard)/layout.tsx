'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  GraduationCap,
  LayoutDashboard,
  MessageSquare,
  Video,
  Users,
  Link2,
  Eye,
  Settings,
  LogOut,
  Menu,
  X,
  Wifi,
  WifiOff,
  AlertTriangle,
  Bell,
  BellOff,
  Globe,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useSocket } from '@/context/SocketContext';
import { useLanguage } from '@/context/LanguageContext';
import { ROLE_BADGE_STYLES } from '@/lib/api';
import {
  isWebPushSupported,
  getActivePushSubscription,
  enableBrowserPushNotifications,
  disableBrowserPushNotifications,
  playAlertChime,
} from '@/lib/pushNotifications';
import { ChatMessage } from '@/lib/types';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth();
  const { socket, connected } = useSocket();
  const { lang, toggleLang, t, roleLabel } = useLanguage();
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Web Push Notification state
  const [pushSupported, setPushSupported] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushMessage, setPushMessage] = useState('');
  const [dismissedStudentPrompt, setDismissedStudentPrompt] = useState(false);
  const [unreadAlerts, setUnreadAlerts] = useState(0);
  const [toastAlert, setToastAlert] = useState<{
    title: string;
    body: string;
    senderId: string;
  } | null>(null);

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
    }
  }, [loading, user, router]);

  useEffect(() => {
    if (!user) return;
    const supported = isWebPushSupported();
    setPushSupported(supported);
    if (supported) {
      getActivePushSubscription()
        .then((sub) => setPushEnabled(Boolean(sub) && Notification.permission === 'granted'))
        .catch(() => {});
    }
  }, [user]);

  useEffect(() => {
    if (!socket || !user) return;

    const onNewMessage = (payload: {
      message: ChatMessage;
      sender?: { id: string; fullName: string; role: string };
    }) => {
      if (payload.message.recipientId !== user.id) return;

      playAlertChime();
      const senderName = payload.sender?.fullName || t('appName');
      const title =
        payload.message.type === 'meet_link'
          ? lang === 'bn'
            ? `ক্লাস লিংক — ${senderName}`
            : `Class Link from ${senderName}`
          : lang === 'bn'
            ? `নতুন বার্তা — ${senderName}`
            : `New message from ${senderName}`;
      const body =
        payload.message.type === 'meet_link'
          ? payload.message.meetData?.title || t('meetInvitation')
          : payload.message.content.slice(0, 100);

      if (pathname !== '/chat' || document.hidden) {
        setUnreadAlerts((n) => n + 1);
        setToastAlert({ title, body, senderId: payload.message.senderId });
      }
    };

    socket.on('chat:new_message', onNewMessage);
    return () => {
      socket.off('chat:new_message', onNewMessage);
    };
  }, [socket, user, pathname, lang, t]);

  useEffect(() => {
    if (pathname === '/chat') {
      setUnreadAlerts(0);
    }
  }, [pathname]);

  useEffect(() => {
    const base = `${t('appName')} — ${t('appSubtitle')}`;
    document.title = unreadAlerts > 0 ? `(${unreadAlerts}) ${t('appName')}` : base;
  }, [unreadAlerts, t]);

  useEffect(() => {
    if (!toastAlert) return;
    const timer = setTimeout(() => setToastAlert(null), 6000);
    return () => clearTimeout(timer);
  }, [toastAlert]);

  const handleEnablePush = async () => {
    setPushBusy(true);
    setPushMessage('');
    try {
      const res = await enableBrowserPushNotifications();
      if (res.ok) {
        setPushEnabled(true);
        setDismissedStudentPrompt(true);
      } else if (res.reason) {
        setPushMessage(res.reason);
      }
    } catch {
      setPushMessage(
        lang === 'bn'
          ? 'এই মুহূর্তে অ্যালার্ট চালু করা যায়নি।'
          : 'Could not enable notifications right now.'
      );
    } finally {
      setPushBusy(false);
    }
  };

  const handleDisablePush = async () => {
    setPushBusy(true);
    setPushMessage('');
    try {
      await disableBrowserPushNotifications();
      setPushEnabled(false);
    } finally {
      setPushBusy(false);
    }
  };

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="h-9 w-9 animate-spin rounded-full border-4 border-emerald-600 border-t-transparent" />
      </div>
    );
  }

  const isMaster = user.role === 'master_admin';
  const isAdmin = user.role === 'admin';
  const perms = user.permissions;

  const canAccessUsers =
    isMaster ||
    (isAdmin &&
      (perms.canApproveUsers ||
        perms.canManageTeachers ||
        perms.canManageStudents ||
        perms.canResetPasswords));
  const canAccessAssignments = isMaster || (isAdmin && perms.canAssignTeacherStudent);
  const canAccessAudit = isMaster || (isAdmin && perms.canAuditChats);

  const navItems = [
    { href: '/dashboard', label: t('navOverview'), icon: LayoutDashboard, show: true },
    { href: '/chat', label: t('navChat'), icon: MessageSquare, show: true },
    { href: '/meetings', label: t('navMeetings'), icon: Video, show: true },
    { href: '/admin/users', label: t('navUsers'), icon: Users, show: canAccessUsers },
    { href: '/admin/assignments', label: t('navAssignments'), icon: Link2, show: canAccessAssignments },
    { href: '/audit', label: t('navAudit'), icon: Eye, show: canAccessAudit },
    { href: '/settings', label: t('navSettings'), icon: Settings, show: true },
  ].filter((item) => item.show);

  const handleLogout = async () => {
    await logout();
    router.replace('/login');
  };

  const showStudentAlertPrompt =
    user.role === 'student' && pushSupported && !pushEnabled && !dismissedStudentPrompt;

  return (
    <div className="flex min-h-screen bg-slate-50">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
          <Link href="/dashboard" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white">
              <GraduationCap className="h-5 w-5" />
            </div>
            <span className="text-base font-bold tracking-tight text-slate-900">
              {t('appName')}
            </span>
          </Link>
          <button
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setSidebarOpen(false)}
                className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-4">
          <div className="mb-3 rounded-xl bg-slate-50 p-3">
            <p className="truncate text-sm font-semibold text-slate-900">{user.fullName}</p>
            {user.whatsappNumber && (
              <p className="truncate font-mono text-xs text-slate-500">{user.whatsappNumber}</p>
            )}
            <span
              className={`mt-2 inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                ROLE_BADGE_STYLES[user.role]
              }`}
            >
              {roleLabel(user.role)}
            </span>
          </div>
          <button
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-red-50 hover:border-red-200 hover:text-red-700"
          >
            <LogOut className="h-4 w-4" />
            {t('signOut')}
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white/90 px-4 backdrop-blur lg:px-8">
          <button
            onClick={() => setSidebarOpen(true)}
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={toggleLang}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Globe className="h-3.5 w-3.5 text-emerald-600" />
              {lang === 'bn' ? 'English' : 'বাংলা'}
            </button>

            {pushSupported && (
              <button
                onClick={pushEnabled ? handleDisablePush : handleEnablePush}
                disabled={pushBusy}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  pushEnabled
                    ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                    : 'border border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50'
                }`}
              >
                {pushEnabled ? (
                  <>
                    <Bell className="h-3.5 w-3.5" /> {t('alertsOn')}
                  </>
                ) : (
                  <>
                    <BellOff className="h-3.5 w-3.5" />{' '}
                    {pushBusy ? t('enabling') : t('enableAlerts')}
                  </>
                )}
              </button>
            )}

            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                connected ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
              }`}
            >
              {connected ? (
                <>
                  <Wifi className="h-3.5 w-3.5" /> {t('liveStatus')}
                </>
              ) : (
                <>
                  <WifiOff className="h-3.5 w-3.5" /> {t('reconnecting')}
                </>
              )}
            </span>
          </div>
        </header>

        {showStudentAlertPrompt && (
          <div className="flex flex-col gap-3 border-b border-emerald-200 bg-emerald-50 px-6 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5 text-sm font-medium text-emerald-950">
              <Bell className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>{t('studentAlertPrompt')}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={handleEnablePush}
                disabled={pushBusy}
                className="rounded-xl bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {pushBusy ? t('enabling') : t('yesEnableAlert')}
              </button>
              <button
                onClick={() => setDismissedStudentPrompt(true)}
                className="rounded-xl border border-emerald-200 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                {t('later')}
              </button>
            </div>
          </div>
        )}

        {pushMessage && (
          <div className="flex items-center justify-between border-b border-amber-200 bg-amber-50 px-6 py-2.5 text-xs text-amber-900">
            <span>{pushMessage}</span>
            <button onClick={() => setPushMessage('')} className="font-semibold underline">
              {t('dismiss')}
            </button>
          </div>
        )}

        {user.mustChangePassword && pathname !== '/settings' && (
          <div className="flex items-center justify-between gap-3 border-b border-amber-200 bg-amber-50 px-6 py-3 text-xs text-amber-900">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
              <span>{t('tempPasswordWarning')}</span>
            </div>
            <Link
              href="/settings"
              className="rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700"
            >
              {t('changePassword')}
            </Link>
          </div>
        )}

        <main className="flex-1 p-4 lg:p-8">{children}</main>

        {toastAlert && (
          <div className="fixed bottom-5 right-5 z-50 w-80 rounded-2xl border border-emerald-200 bg-white p-4 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-700">
                <Bell className="h-4 w-4" />
                {toastAlert.title}
              </div>
              <button
                onClick={() => setToastAlert(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 line-clamp-2 text-xs text-slate-600">{toastAlert.body}</p>
            <Link
              href={`/chat?contact=${toastAlert.senderId}`}
              onClick={() => setToastAlert(null)}
              className="mt-2.5 inline-block rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              {t('openChat')}
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
