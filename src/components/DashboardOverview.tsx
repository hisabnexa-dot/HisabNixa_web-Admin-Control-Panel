import {
  BadgeCheck,
  Ban,
  CalendarClock,
  CreditCard,
  Hourglass,
  Inbox,
  LayoutGrid,
  Megaphone,
  RefreshCcw,
  RefreshCw,
  ShieldCheck,
  Slash,
  SlidersHorizontal,
  Smartphone,
  Timer,
  TrendingUp,
  Users,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DashboardMetrics, NavSectionId, NormalizedUser } from '../types/admin';
import { formatBytes, formatDate, formatRelativeTime } from '../lib/formatters';
import { StatusTag } from './StatusTag';
import { useLanguage } from '../lib/i18n';

interface DashboardOverviewProps {
  metrics: DashboardMetrics;
  users: NormalizedUser[];
  usersTableMapped: boolean;
  unreadNotifications: number;
  loadingData?: boolean;
  mobileBrandsCount?: number;
  mobileModelsCount?: number;
  onNavigate: (section: NavSectionId) => void;
  onViewUser: (user: NormalizedUser) => void;
  onApproveUser: (user: NormalizedUser) => void;
  onRecheckUser: (user: NormalizedUser) => void;
  onRejectUser: (user: NormalizedUser) => void;
  onOpenSchema: () => void;
  onReconnect: () => Promise<void>;
}

interface ColorTile {
  id: string;
  label: string;
  subtitle: string;
  value: number;
  target: NavSectionId;
  bgClass: string;
  icon: typeof Users;
  pulse?: boolean;
}

export function DashboardOverview({
  metrics,
  users,
  usersTableMapped,
  unreadNotifications,
  loadingData = false,
  mobileBrandsCount = 0,
  mobileModelsCount = 0,
  onNavigate,
  onViewUser,
  onApproveUser,
  onRecheckUser,
  onRejectUser,
  onOpenSchema,
  onReconnect,
}: DashboardOverviewProps) {
  const { language, t } = useLanguage();

  const accountStatusCards: ColorTile[] = [
    {
      id: 'pending',
      label: t('পেন্ডিং', 'Pending'),
      subtitle: t('রিভিউ দরকার', 'Needs review'),
      value: metrics.pendingAccounts,
      target: 'pending-approvals',
      bgClass: 'bg-[#d97706] hover:bg-[#e88208]',
      icon: Hourglass,
      pulse: metrics.pendingAccounts > 0,
    },
    {
      id: 'active',
      label: t('অ্যাক্টিভ', 'Active'),
      subtitle: t('দেখতে ট্যাপ করুন', 'Tap to view'),
      value: metrics.activeUsers,
      target: 'active-users',
      bgClass: 'bg-[#16a34a] hover:bg-[#19b553]',
      icon: BadgeCheck,
    },
    {
      id: 'approved',
      label: t('অ্যাপ্রুভ', 'Approved'),
      subtitle: t('অনুমোদিত অ্যাকাউন্ট', 'Approved accounts'),
      value: metrics.approvedAccounts,
      target: 'approved-accounts',
      bgClass: 'bg-[#0284c7] hover:bg-[#0594de]',
      icon: ShieldCheck,
    },
    {
      id: 'recheck',
      label: t('রিচেক', 'Recheck'),
      subtitle: t('পুনরায় যাচাই', 'Needs recheck'),
      value: metrics.recheckAccounts,
      target: 'recheck-accounts',
      bgClass: 'bg-[#7c3aed] hover:bg-[#8a4cf4]',
      icon: RefreshCcw,
    },
    {
      id: 'blocked',
      label: t('ব্লকড', 'Blocked'),
      subtitle: t('স্থগিত অ্যাকাউন্ট', 'Suspended'),
      value: metrics.blockedAccounts,
      target: 'blocked-users',
      bgClass: 'bg-[#dc2626] hover:bg-[#e73030]',
      icon: Ban,
    },
    {
      id: 'rejected',
      label: t('রিজেক্ট', 'Rejected'),
      subtitle: t('রিজেক্ট / মেয়াদোত্তীর্ণ', 'Rejected / Expired'),
      value: metrics.rejectedAccounts + metrics.expiredSubscriptions,
      target: 'rejected-accounts',
      bgClass: 'bg-[#b91c1c] hover:bg-[#cd2323]',
      icon: XCircle,
    },
    {
      id: 'cancelled',
      label: t('ক্যান্সেলড', 'Cancelled'),
      subtitle: t('বাতিল অ্যাকাউন্ট', 'Cancelled'),
      value: metrics.cancelledAccounts,
      target: 'cancelled-accounts',
      bgClass: 'bg-[#c2410c] hover:bg-[#d54b12]',
      icon: Slash,
    },
    {
      id: 'inbox',
      label: t('ইনবক্স রিকোয়েস্ট', 'Inbox Requests'),
      subtitle: t('ইনবক্স খুলুন', 'Open inbox'),
      value: unreadNotifications,
      target: 'notifications',
      bgClass: 'bg-[#3b4c63] hover:bg-[#465a74]',
      icon: Inbox,
      pulse: unreadNotifications > 0,
    },
    {
      id: 'total',
      label: t('মোট ইউজার', 'Total Clients'),
      subtitle: t('সব দোকান দেখুন', 'View all shops'),
      value: metrics.totalUsers,
      target: 'all-users',
      bgClass: 'bg-[#2a2a2e] hover:bg-[#36363c]',
      icon: Users,
    },
    {
      id: 'mobile-catalog',
      label: t('মোবাইল ব্র্যান্ড ও মডেল', 'Mobile Models'),
      subtitle:
        mobileModelsCount > 0
          ? t(`${mobileModelsCount} টি মডেল`, `${mobileModelsCount} models`)
          : t('ব্র্যান্ড ও মডেল যোগ করুন', 'Add brands & models'),
      value: mobileBrandsCount,
      target: 'mobile-catalog',
      bgClass: 'bg-[#a21caf] hover:bg-[#c026d3]',
      icon: Smartphone,
    },
  ];

  const growthExpiryCards: ColorTile[] = [
    {
      id: 'expiring',
      label: t('মেয়াদ শেষ হচ্ছে', 'Expiring Soon'),
      subtitle: t('রিনিউ দরকার', 'Renew soon'),
      value: metrics.expiringSoon,
      target: 'expiring-subscriptions',
      bgClass: 'bg-[#0d9488] hover:bg-[#10a89a]',
      icon: CalendarClock,
    },
    {
      id: 'today',
      label: t('আজকে নতুন', 'New Today'),
      subtitle: t('আজকের রেজিস্ট্রেশন', 'Joined today'),
      value: metrics.newRegistrationsToday,
      target: 'new-requests',
      bgClass: 'bg-[#2563eb] hover:bg-[#3070f7]',
      icon: TrendingUp,
    },
    {
      id: 'trial',
      label: t('ট্রায়াল ইউজার', 'Trial Users'),
      subtitle: t('ফ্রি ট্রায়াল চালু', 'Active trial'),
      value: metrics.trialUsers,
      target: 'trial-users',
      bgClass: 'bg-[#0891b2] hover:bg-[#0aa3c7]',
      icon: Timer,
    },
    {
      id: 'paid',
      label: t('পেইড প্ল্যান', 'Paid Plans'),
      subtitle: t('সক্রিয় সাবস্ক্রিপশন', 'Active paid'),
      value: metrics.paidSubscriptions,
      target: 'subscriptions',
      bgClass: 'bg-[#4f46e5] hover:bg-[#5c54f0]',
      icon: CreditCard,
    },
    {
      id: 'expired',
      label: t('মেয়াদোত্তীর্ণ', 'Expired'),
      subtitle: t('রিনিউ প্রয়োজন', 'Expired plans'),
      value: metrics.expiredSubscriptions,
      target: 'expired-accounts',
      bgClass: 'bg-[#991b1b] hover:bg-[#b91c1c]',
      icon: XCircle,
    },
  ];

  const statusSeries = [
    { name: t('পেন্ডিং', 'Pending'), count: metrics.pendingAccounts, color: '#d97706' },
    { name: t('অ্যাক্টিভ', 'Active'), count: metrics.activeUsers, color: '#16a34a' },
    { name: t('অ্যাপ্রুভ', 'Approved'), count: metrics.approvedAccounts, color: '#0284c7' },
    { name: t('রিচেক', 'Recheck'), count: metrics.recheckAccounts, color: '#7c3aed' },
    { name: t('ব্লকড', 'Blocked'), count: metrics.blockedAccounts, color: '#dc2626' },
    { name: t('রিজেক্ট', 'Rejected'), count: metrics.rejectedAccounts, color: '#b91c1c' },
    { name: t('ক্যান্সেলড', 'Cancelled'), count: metrics.cancelledAccounts, color: '#c2410c' },
  ];

  const pendingQueue = users.filter((u) => u.accountStatus === 'pending').slice(0, 6);
  const expiringQueue = users
    .filter(
      (u) =>
        u.subscription &&
        u.subscription.remainingDays !== null &&
        u.subscription.remainingDays > 0 &&
        u.subscription.remainingDays <= 30
    )
    .sort((a, b) => (a.subscription?.remainingDays ?? 999) - (b.subscription?.remainingDays ?? 999))
    .slice(0, 5);

  const dbSizeLabel =
    metrics.totalDataUsageBytes !== null
      ? formatBytes(metrics.totalDataUsageBytes)
      : '0 B';

  const renderTile = (card: ColorTile) => {
    const Icon = card.icon;
    return (
      <button
        key={card.id}
        type="button"
        onClick={() => onNavigate(card.target)}
        className={`${card.bgClass} rounded-xl p-3 sm:p-3.5 text-center flex flex-col items-center justify-center gap-1.5 min-h-[104px] sm:min-h-[112px] transition-all duration-150 active:scale-[0.98] hover:-translate-y-0.5 shadow-md shadow-black/40 relative overflow-hidden`}
      >
        {card.pulse && (
          <span
            aria-hidden="true"
            className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-white animate-pulse shadow"
          />
        )}
        <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/20 flex items-center justify-center text-white shadow-inner">
          <Icon className="w-4 h-4" strokeWidth={2.2} />
        </div>
        <p className="text-xl sm:text-2xl font-bold tabular-nums text-white leading-none mt-0.5">
          {card.value.toLocaleString()}
        </p>
        <div className="space-y-0.5">
          <p className="text-xs sm:text-[13px] font-semibold text-white leading-tight">
            {card.label}
          </p>
          <p className="text-[10px] text-white/75 leading-tight">
            {card.subtitle}
          </p>
        </div>
      </button>
    );
  };

  return (
    <div className="space-y-6 pb-20 lg:pb-6">
      {/* Compact Database Status Strip (matches reference header bar) */}
      <div className="rounded-xl bg-[#0e0e10] border border-zinc-800/90 px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
          <p className="text-xs sm:text-sm font-medium text-zinc-200 truncate tabular-nums">
            {language === 'bn'
              ? `ডাটাবেজ: ${dbSizeLabel} • ${metrics.totalUsers} জন ইউজার`
              : `Database: ${dbSizeLabel} • ${metrics.totalUsers} users`}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!usersTableMapped && (
            <button
              type="button"
              onClick={() => void onReconnect()}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium rounded-lg bg-amber-500/20 text-amber-200 border border-amber-500/40 hover:bg-amber-500/30 transition-colors"
            >
              {t('অটো কানেক্ট', 'Auto Connect')}
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('mobile-catalog')}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-[11px] font-medium rounded-lg bg-[#a21caf]/25 text-fuchsia-200 border border-fuchsia-500/40 hover:bg-[#a21caf]/40 transition-colors whitespace-nowrap"
            title={t('মোবাইল ব্র্যান্ড ও মডেল', 'Mobile Brands & Models')}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t('মোবাইল মডেল', 'Mobile Models')}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('app-control')}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-[11px] font-medium rounded-lg bg-zinc-900 text-zinc-100 border border-zinc-700 hover:border-zinc-500 hover:bg-zinc-800 transition-colors whitespace-nowrap"
            title={t('অ্যাপ ফি ও নোটিশ', 'App Fee & Notice')}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t('অ্যাপ ফি ও নোটিশ', 'App Fee & Notice')}</span>
          </button>
          <button
            type="button"
            onClick={() => void onReconnect()}
            disabled={loadingData}
            className="p-2 rounded-lg text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors disabled:opacity-50"
            aria-label={t('রিফ্রেশ', 'Refresh')}
            title={t('সিঙ্ক / রিফ্রেশ', 'Sync / Refresh')}
          >
            <RefreshCw className={`w-4 h-4 ${loadingData ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('notifications')}
            className="relative p-2 rounded-lg text-rose-400 hover:text-rose-300 hover:bg-zinc-800 transition-colors"
            aria-label={t('নোটিফিকেশন', 'Notifications')}
            title={t('ইনবক্স ও নোটিফিকেশন', 'Inbox & Notifications')}
          >
            <Megaphone className="w-4 h-4" />
            {unreadNotifications > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-400" />
            )}
          </button>
        </div>
      </div>

      {/* Section 1: Account Status — bold solid colored cards */}
      <section aria-label="Account Status" className="space-y-3.5">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="flex items-center gap-2 text-zinc-200">
            <LayoutGrid className="w-4 h-4 text-zinc-400" />
            <h2 className="text-sm font-semibold">
              {t('অ্যাকাউন্ট স্ট্যাটাস', 'Account Status')}
            </h2>
          </div>
          {!usersTableMapped && (
            <button
              type="button"
              onClick={onOpenSchema}
              className="text-[11px] text-zinc-400 hover:text-white underline underline-offset-2"
            >
              {t('টেবিল ম্যাপিং', 'Table Mapping')}
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-2.5 sm:gap-3">
          {accountStatusCards.map(renderTile)}
        </div>
      </section>

      {/* Section 2: Growth & Expiry — teal, blue, cyan, indigo cards */}
      <section aria-label="Growth and Expiry" className="space-y-3">
        <div className="flex items-center gap-2 text-zinc-200 px-0.5">
          <TrendingUp className="w-4 h-4 text-zinc-400" />
          <h2 className="text-sm font-semibold">
            {t('গ্রোথ ও মেয়াদ', 'Growth & Expiry')}
          </h2>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3">
          {growthExpiryCards.map(renderTile)}
        </div>
      </section>

      {/* Pending queue & chart (always neatly displayed beneath the cards) */}
      {(pendingQueue.length > 0 || metrics.totalUsers > 0) && (
        <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 pt-2">
          <div className="xl:col-span-7 rounded-2xl bg-[#0e0e10] border border-zinc-800/80 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800/80">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#d97706]" />
                <h2 className="text-sm font-semibold text-white">
                  {t('পেন্ডিং অনুমোদন রিকোয়েস্ট', 'Pending Approval Requests')}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('pending-approvals')}
                className="text-xs text-zinc-400 hover:text-white transition-colors"
              >
                {language === 'bn'
                  ? `সব দেখুন (${metrics.pendingAccounts})`
                  : `View all (${metrics.pendingAccounts})`}
              </button>
            </div>
            {pendingQueue.length === 0 ? (
              <div className="px-5 py-10 text-xs text-zinc-500 text-center">
                {t('কোনো পেন্ডিং রিকোয়েস্ট নেই', 'No pending requests')}
              </div>
            ) : (
              <div className="divide-y divide-zinc-800/60">
                {pendingQueue.map((user) => (
                  <div
                    key={user.id}
                    className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-zinc-900/50 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onViewUser(user)}
                      className="min-w-0 text-left"
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-medium text-white truncate">{user.name}</p>
                        <StatusTag status={user.accountStatus} />
                      </div>
                      <p className="text-xs text-zinc-400 truncate mt-0.5">
                        {user.shopName ? `${user.shopName} · ` : ''}
                        <span className="font-mono">{user.phone || user.email || user.id}</span>
                      </p>
                      <p className="text-[11px] text-zinc-600 font-mono mt-0.5">
                        {formatRelativeTime(user.createdAt)}
                      </p>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                      <button
                        type="button"
                        onClick={() => onApproveUser(user)}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[#16a34a] text-white hover:bg-[#19b553] transition-colors"
                      >
                        {t('অ্যাপ্রুভ', 'Approve')}
                      </button>
                      <button
                        type="button"
                        onClick={() => onRecheckUser(user)}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[#7c3aed] text-white hover:bg-[#8a4cf4] transition-colors"
                      >
                        {t('রিচেক', 'Recheck')}
                      </button>
                      <button
                        type="button"
                        onClick={() => onRejectUser(user)}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[#dc2626] text-white hover:bg-[#e73030] transition-colors"
                      >
                        {t('রিজেক্ট', 'Reject')}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="xl:col-span-5 rounded-2xl bg-[#0e0e10] border border-zinc-800/80 p-5 space-y-4">
            <h2 className="text-sm font-semibold text-white">
              {t('স্ট্যাটাস অনুযায়ী হিসাব', 'Status Breakdown')}
            </h2>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={statusSeries} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="2 2" stroke="#27272a" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#71717a' }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="name" width={72} tick={{ fontSize: 11, fill: '#d4d4d8' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    cursor={{ fill: '#18181b' }}
                    contentStyle={{
                      backgroundColor: '#000000',
                      border: '1px solid #3f3f46',
                      borderRadius: '10px',
                      color: '#fafafa',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" name={t('অ্যাকাউন্ট', 'Accounts')} radius={[0, 6, 6, 0]}>
                    {statusSeries.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>
      )}

      {expiringQueue.length > 0 && (
        <section className="rounded-2xl bg-[#0e0e10] border border-zinc-800/80 overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800/80">
            <h2 className="text-sm font-semibold text-white">
              {t('শীঘ্রই মেয়াদ শেষ হচ্ছে', 'Expiring Soon')}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('subscriptions')}
              className="text-xs text-zinc-400 hover:text-white transition-colors"
            >
              {t('সাবস্ক্রিপশন দেখুন →', 'View Subscriptions →')}
            </button>
          </div>
          <div className="divide-y divide-zinc-800/60">
            {expiringQueue.map((user) => (
              <button
                key={user.id}
                type="button"
                onClick={() => onViewUser(user)}
                className="w-full px-5 py-3.5 text-left flex items-center justify-between gap-4 hover:bg-zinc-900/70 transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-xs font-medium text-white truncate">
                    {user.name}
                    {user.shopName ? <span className="text-zinc-500"> · {user.shopName}</span> : null}
                  </p>
                  <p className="text-[11px] text-zinc-500 mt-0.5">
                    {user.subscription?.planType} · {formatDate(user.subscription?.endDate)}
                  </p>
                </div>
                <span className="text-xs font-mono tabular-nums font-medium text-teal-300 whitespace-nowrap shrink-0">
                  {language === 'bn'
                    ? `${user.subscription?.remainingDays} দিন বাকি`
                    : `${user.subscription?.remainingDays}d left`}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
