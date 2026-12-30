import { useState } from 'react';
import { CheckCheck } from 'lucide-react';
import type { NormalizedNotification } from '../types/admin';
import { formatDateTime } from '../lib/formatters';
import { useLanguage } from '../lib/i18n';

interface NotificationsViewProps {
  notifications: NormalizedNotification[];
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onInspectUser: (userId: string) => void;
}

export function NotificationsView({
  notifications,
  onMarkRead,
  onMarkAllRead,
  onInspectUser,
}: NotificationsViewProps) {
  const { language, t } = useLanguage();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const items = filter === 'unread' ? notifications.filter((n) => !n.read) : notifications;
  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">
            {t('নোটিফিকেশন', 'Notifications')}
          </h2>
          <p className="text-xs text-zinc-500 mt-1 font-mono tabular-nums">
            {language === 'bn' ? `অপঠিত ${unreadCount} টি` : `${unreadCount} unread`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-lg bg-[#0e0e10] p-1 border border-zinc-800">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-3 py-1 rounded-md text-xs font-medium ${
                filter === 'all' ? 'bg-white text-black' : 'text-zinc-400 hover:text-white'
              }`}
            >
              {t('সব', 'All')}
            </button>
            <button
              type="button"
              onClick={() => setFilter('unread')}
              className={`px-3 py-1 rounded-md text-xs font-medium ${
                filter === 'unread' ? 'bg-white text-black' : 'text-zinc-400 hover:text-white'
              }`}
            >
              {t('অপঠিত', 'Unread')}
            </button>
          </div>
          <button
            type="button"
            onClick={onMarkAllRead}
            disabled={unreadCount === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-zinc-700 bg-[#0e0e10] text-zinc-200 hover:border-zinc-400 disabled:opacity-40 whitespace-nowrap"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            <span>{t('সব পড়া হয়েছে', 'Mark all read')}</span>
          </button>
        </div>
      </div>

      <div className="floating-card divide-y divide-zinc-800/60 overflow-hidden">
        {items.length === 0 ? (
          <div className="px-6 py-14 text-center text-xs text-zinc-500">
            {t('কোনো নোটিফিকেশন নেই', 'No notifications')}
          </div>
        ) : (
          items.map((n) => (
            <div
              key={n.id}
              className={`px-6 py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4 transition-colors ${
                n.read ? 'bg-transparent' : 'bg-zinc-900/50'
              }`}
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`text-xs ${n.read ? 'font-medium text-zinc-300' : 'font-semibold text-white'}`}>
                    {n.title}
                  </span>
                  {!n.read && (
                    <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-white text-black">
                      {t('নতুন', 'New')}
                    </span>
                  )}
                </div>
                <p className="text-xs text-zinc-400 leading-relaxed">{n.message}</p>
                <p className="text-[11px] font-mono text-zinc-600">{formatDateTime(n.createdAt)}</p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {n.userId && (
                  <button
                    type="button"
                    onClick={() => onInspectUser(n.userId!)}
                    className="px-3 py-1.5 rounded-md text-[11px] font-medium border border-zinc-700 text-zinc-200 hover:bg-zinc-800"
                  >
                    {t('প্রোফাইল', 'Profile')}
                  </button>
                )}
                {!n.read && (
                  <button
                    type="button"
                    onClick={() => onMarkRead(n.id)}
                    className="px-3 py-1.5 rounded-md text-[11px] font-medium bg-white text-black hover:bg-zinc-200"
                  >
                    {t('পড়েছি', 'Read')}
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
