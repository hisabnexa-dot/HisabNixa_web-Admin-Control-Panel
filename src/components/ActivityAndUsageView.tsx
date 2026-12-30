import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { NormalizedActivity, NormalizedUser } from '../types/admin';
import { formatBytes, formatDateTime, formatRelativeTime } from '../lib/formatters';
import { useLanguage } from '../lib/i18n';

interface ActivityAndUsageViewProps {
  mode: 'activity' | 'usage';
  users: NormalizedUser[];
  activities: NormalizedActivity[];
  activityTableMapped: boolean;
  onViewUser: (user: NormalizedUser) => void;
  onOpenSchema: () => void;
}

export function ActivityAndUsageView({
  mode,
  users,
  activities,
  activityTableMapped,
  onViewUser,
  onOpenSchema,
}: ActivityAndUsageViewProps) {
  const { t } = useLanguage();

  if (mode === 'usage') {
    const usersWithUsage = users.filter(
      (u) => u.dataUsageBytes !== null || u.storageUsageBytes !== null
    );
    const totalData = usersWithUsage.reduce((acc, u) => acc + (u.dataUsageBytes || 0), 0);
    const totalStorage = usersWithUsage.reduce((acc, u) => acc + (u.storageUsageBytes || 0), 0);

    const chartData = [...usersWithUsage]
      .sort((a, b) => (b.dataUsageBytes || 0) - (a.dataUsageBytes || 0))
      .slice(0, 10)
      .map((u) => ({
        name: u.name.slice(0, 12),
        usageKb: Number(((u.dataUsageBytes || 0) / 1024).toFixed(2)),
      }));

    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">
            {t('ডাটা ইউসেজ', 'Data Usage')}
          </h2>
          <p className="text-xs text-zinc-500 mt-1">
            {t('প্রতিটি ইউজারের ডাটা ও স্টোরেজ ব্যবহার', 'Per-user data and storage usage')}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="floating-card p-5">
            <p className="text-xs text-zinc-400">{t('মোট অ্যাপ ডাটা', 'Total App Data')}</p>
            <p className="text-2xl font-mono tabular-nums font-semibold text-white mt-2">
              {usersWithUsage.length > 0 ? formatBytes(totalData) : '—'}
            </p>
          </div>
          <div className="floating-card p-5">
            <p className="text-xs text-zinc-400">{t('স্টোরেজ', 'Storage')}</p>
            <p className="text-2xl font-mono tabular-nums font-semibold text-white mt-2">
              {usersWithUsage.length > 0 ? formatBytes(totalStorage) : '—'}
            </p>
          </div>
          <div className="floating-card p-5">
            <p className="text-xs text-zinc-400">{t('ট্র্যাকড ইউজার', 'Tracked Users')}</p>
            <p className="text-2xl font-mono tabular-nums font-semibold text-white mt-2">
              {usersWithUsage.length.toLocaleString()}
            </p>
          </div>
        </div>

        {usersWithUsage.length === 0 ? (
          <div className="floating-card p-8 space-y-4">
            <p className="text-sm font-medium text-white">
              {t('ডাটা ইউসেজ তথ্য এখনো পাওয়া যায়নি', 'No usage metrics found yet')}
            </p>
            <p className="text-xs text-zinc-500">
              {t(
                'ইউজারের সাথে যুক্ত টেবিলগুলো রিডেবল হলে স্বয়ংক্রিয়ভাবে ডাটা ইউসেজ হিসাব হবে।',
                'Usage is automatically calculated from readable tables linked to each user.'
              )}
            </p>
            <button
              type="button"
              onClick={onOpenSchema}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-white text-black hover:bg-zinc-200"
            >
              {t('ডাটাবেস স্কিমা', 'Database Schema')}
            </button>
          </div>
        ) : (
          <>
            <div className="floating-card p-6 space-y-4">
              <h3 className="text-sm font-semibold text-white">
                {t('শীর্ষ ব্যবহারকারী (KB)', 'Top Users (KB)')}
              </h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="2 2" stroke="#27272a" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#a1a1aa' }} axisLine={{ stroke: '#27272a' }} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#71717a' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      cursor={{ fill: '#18181b' }}
                      contentStyle={{ backgroundColor: '#000', border: '1px solid #3f3f46', borderRadius: '8px', color: '#fff', fontSize: '12px' }}
                    />
                    <Bar dataKey="usageKb" name="KB" fill="#fafafa" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="floating-card overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 bg-zinc-950/80 text-[11px] text-zinc-400">
                    <th className="px-5 py-3.5">{t('ইউজার', 'User')}</th>
                    <th className="px-4 py-3.5 text-right">{t('অ্যাপ ডাটা', 'App Data')}</th>
                    <th className="px-4 py-3.5 text-right">{t('স্টোরেজ', 'Storage')}</th>
                    <th className="px-5 py-3.5 text-right">{t('শেষ সিঙ্ক', 'Last Sync')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {usersWithUsage
                    .sort((a, b) => (b.dataUsageBytes || 0) - (a.dataUsageBytes || 0))
                    .map((u) => (
                      <tr key={u.id} className="hover:bg-zinc-900/60">
                        <td className="px-5 py-3.5">
                          <button
                            type="button"
                            onClick={() => onViewUser(u)}
                            className="font-medium text-white hover:underline"
                          >
                            {u.name}
                          </button>
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums text-zinc-200">
                          {formatBytes(u.dataUsageBytes)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums text-zinc-400">
                          {formatBytes(u.storageUsageBytes)}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono text-zinc-500">
                          {formatRelativeTime(u.lastSyncAt || u.updatedAt)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-lg font-semibold text-white">
          {t('ইউজার অ্যাক্টিভিটি', 'Activity & Analytics')}
        </h2>
        <p className="text-xs text-zinc-500 mt-1">
          {t('লগইন, সক্রিয় সময় এবং ইভেন্ট লগ', 'Logins, active sessions, and event history')}
        </p>
      </div>

      <div className="floating-card overflow-x-auto">
        <div className="px-6 py-4 border-b border-zinc-800">
          <h3 className="text-sm font-semibold text-white">
            {t('সাম্প্রতিক ইউজার সেশন', 'Recent User Sessions')}
          </h3>
        </div>
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-zinc-800 bg-zinc-950/80 text-[11px] text-zinc-400">
              <th className="px-5 py-3.5">{t('ইউজার', 'User')}</th>
              <th className="px-4 py-3.5">{t('শেষ লগইন', 'Last Login')}</th>
              <th className="px-4 py-3.5">{t('শেষ সক্রিয়', 'Last Active')}</th>
              <th className="px-4 py-3.5">{t('শেষ সিঙ্ক', 'Last Sync')}</th>
              <th className="px-5 py-3.5 text-right">{t('লগইন সংখ্যা', 'Logins')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/60">
            {users.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-5 py-12 text-center text-zinc-500">
                  {t('কোনো ইউজার লোড হয়নি', 'No users loaded')}
                </td>
              </tr>
            ) : (
              users.slice(0, 50).map((u) => (
                <tr key={u.id} className="hover:bg-zinc-900/60">
                  <td className="px-5 py-3.5">
                    <button
                      type="button"
                      onClick={() => onViewUser(u)}
                      className="font-medium text-white hover:underline"
                    >
                      {u.name}
                    </button>
                  </td>
                  <td className="px-4 py-3.5 font-mono text-zinc-300">{formatDateTime(u.lastLoginAt)}</td>
                  <td className="px-4 py-3.5 font-mono text-zinc-300">{formatRelativeTime(u.lastActiveAt)}</td>
                  <td className="px-4 py-3.5 font-mono text-zinc-500">{formatDateTime(u.lastSyncAt)}</td>
                  <td className="px-5 py-3.5 text-right font-mono tabular-nums text-white">
                    {u.loginCount !== null ? u.loginCount.toLocaleString() : '—'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="floating-card overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between gap-4">
          <h3 className="text-sm font-semibold text-white">{t('ইভেন্ট লগ', 'Event Log')}</h3>
          {!activityTableMapped && (
            <button
              type="button"
              onClick={onOpenSchema}
              className="text-xs text-zinc-300 hover:text-white underline underline-offset-4"
            >
              {t('টেবিল ম্যাপ করুন', 'Map Table')}
            </button>
          )}
        </div>
        {activities.length === 0 ? (
          <div className="px-6 py-10 text-xs text-zinc-500 text-center">
            {activityTableMapped
              ? t('কোনো ইভেন্ট পাওয়া যায়নি।', 'No events found.')
              : t('অ্যাক্টিভিটি টেবিল এখনো ম্যাপ করা হয়নি।', 'No activity table is mapped yet.')}
          </div>
        ) : (
          <div className="divide-y divide-zinc-800/60 text-xs">
            {activities.slice(0, 60).map((ev) => (
              <div key={ev.id} className="px-6 py-3.5 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="font-medium text-white">{ev.action}</p>
                  <p className="text-zinc-400 mt-0.5 truncate">
                    {ev.description || `ID: ${ev.userId || '—'}`}
                  </p>
                </div>
                <span className="font-mono text-zinc-500 whitespace-nowrap shrink-0">
                  {formatDateTime(ev.createdAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
