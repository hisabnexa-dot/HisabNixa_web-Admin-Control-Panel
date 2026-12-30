import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, FileSpreadsheet } from 'lucide-react';
import type { DashboardMetrics, NormalizedUser } from '../types/admin';
import { downloadCsvFile, downloadExcelFile } from '../lib/formatters';
import { useLanguage } from '../lib/i18n';

interface ReportsViewProps {
  metrics: DashboardMetrics;
  users: NormalizedUser[];
}

export function ReportsView({ metrics, users }: ReportsViewProps) {
  const { t } = useLanguage();
  const dailyMap = new Map<string, number>();
  for (let i = 29; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    dailyMap.set(d.toISOString().slice(0, 10), 0);
  }
  const monthlyMap = new Map<string, number>();

  for (const user of users) {
    if (!user.createdAt) continue;
    const dayKey = user.createdAt.slice(0, 10);
    if (dailyMap.has(dayKey)) {
      dailyMap.set(dayKey, (dailyMap.get(dayKey) || 0) + 1);
    }
    const monthKey = user.createdAt.slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(monthKey)) {
      monthlyMap.set(monthKey, (monthlyMap.get(monthKey) || 0) + 1);
    }
  }

  const dailySeries = Array.from(dailyMap.entries()).map(([date, count]) => ({
    date: date.slice(5),
    count,
  }));

  const monthlySeries = Array.from(monthlyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-12)
    .map(([month, count]) => ({ month, count }));

  const inactiveCount = Math.max(0, metrics.totalUsers - metrics.activeUsers);
  const trialPlusPaid = metrics.trialUsers + metrics.paidSubscriptions;
  const trialConversionPct =
    trialPlusPaid > 0 ? Math.round((metrics.paidSubscriptions / trialPlusPaid) * 100) : 0;

  const activeVsInactive = [
    { label: t('সক্রিয়', 'Active'), count: metrics.activeUsers },
    { label: t('নিষ্ক্রিয়', 'Inactive'), count: inactiveCount },
    { label: t('ব্লকড', 'Blocked'), count: metrics.blockedAccounts },
  ];

  const handleExport = (format: 'csv' | 'excel') => {
    const headers = ['Metric', 'Value'];
    const rows: unknown[][] = [
      ['Total Registered Users', metrics.totalUsers],
      ['Active Users', metrics.activeUsers],
      ['Inactive Users', inactiveCount],
      ['Pending Accounts', metrics.pendingAccounts],
      ['Approved Accounts', metrics.approvedAccounts],
      ['Rejected Accounts', metrics.rejectedAccounts],
      ['Blocked Accounts', metrics.blockedAccounts],
      ['Trial Users', metrics.trialUsers],
      ['Paid Subscriptions', metrics.paidSubscriptions],
      ['Expiring Soon', metrics.expiringSoon],
      ['Expired Subscriptions', metrics.expiredSubscriptions],
      ['Trial to Paid Ratio (%)', trialConversionPct],
    ];
    if (format === 'csv') {
      downloadCsvFile('hisabnexa-report', headers, rows);
    } else {
      downloadExcelFile('hisabnexa-report', headers, rows);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">
            {t('রিপোর্ট', 'Reports & Analytics')}
          </h2>
          <p className="text-xs text-zinc-500 mt-1">
            {t('রিয়েল-টাইম ডাটাবেস বিশ্লেষণ', 'Live database breakdown')}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleExport('csv')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-[#0e0e10] border border-zinc-800 text-zinc-200 hover:border-zinc-500"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() => handleExport('excel')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-[#0e0e10] border border-zinc-800 text-zinc-200 hover:border-zinc-500"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Excel</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="floating-card p-5">
          <p className="text-xs text-zinc-400">{t('সক্রিয় / নিষ্ক্রিয়', 'Active / Inactive')}</p>
          <p className="text-xl font-mono tabular-nums font-semibold text-white mt-2">
            {metrics.activeUsers} / {inactiveCount}
          </p>
        </div>
        <div className="floating-card p-5">
          <p className="text-xs text-zinc-400">{t('পেইড অনুপাত', 'Paid Conversion')}</p>
          <p className="text-xl font-mono tabular-nums font-semibold text-white mt-2">
            {trialConversionPct}%
          </p>
        </div>
        <div className="floating-card p-5">
          <p className="text-xs text-zinc-400">{t('ট্রায়াল ইউজার', 'Trial Users')}</p>
          <p className="text-xl font-mono tabular-nums font-semibold text-white mt-2">
            {metrics.trialUsers}
          </p>
        </div>
        <div className="floating-card p-5">
          <p className="text-xs text-zinc-400">{t('পেইড প্ল্যান', 'Paid Plans')}</p>
          <p className="text-xl font-mono tabular-nums font-semibold text-white mt-2">
            {metrics.paidSubscriptions}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="floating-card p-6 space-y-4">
          <h3 className="text-sm font-semibold text-white">
            {t('দৈনিক রেজিস্ট্রেশন (৩০ দিন)', 'Daily Registrations (30 Days)')}
          </h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailySeries} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="2 2" stroke="#27272a" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#71717a' }} axisLine={{ stroke: '#27272a' }} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#71717a' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ backgroundColor: '#000', border: '1px solid #3f3f46', borderRadius: '8px', color: '#fff', fontSize: '12px' }} />
                <Area type="monotone" dataKey="count" name={t('ইউজার', 'Users')} stroke="#fafafa" strokeWidth={2} fill="#27272a" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="floating-card p-6 space-y-4">
          <h3 className="text-sm font-semibold text-white">
            {t('মাসিক রেজিস্ট্রেশন', 'Monthly Registrations')}
          </h3>
          <div className="h-64 w-full">
            {monthlySeries.length === 0 ? (
              <div className="h-full rounded-lg flex items-center justify-center border border-dashed border-zinc-800 text-xs text-zinc-500">
                {t('কোনো ডাটা নেই', 'No data')}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlySeries} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="2 2" stroke="#27272a" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#71717a' }} axisLine={{ stroke: '#27272a' }} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#71717a' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ backgroundColor: '#000', border: '1px solid #3f3f46', borderRadius: '8px', color: '#fff', fontSize: '12px' }} />
                  <Bar dataKey="count" name={t('ইউজার', 'Users')} fill="#fafafa" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      <div className="floating-card p-6 space-y-4">
        <h3 className="text-sm font-semibold text-white">
          {t('সক্রিয় বনাম নিষ্ক্রিয়', 'Active vs Inactive')}
        </h3>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={activeVsInactive} layout="vertical" margin={{ top: 4, right: 20, left: 12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="2 2" stroke="#27272a" horizontal={false} />
              <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#71717a' }} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="label" width={70} tick={{ fontSize: 11, fill: '#a1a1aa' }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={{ backgroundColor: '#000', border: '1px solid #3f3f46', borderRadius: '8px', color: '#fff', fontSize: '12px' }} />
              <Bar dataKey="count" name={t('অ্যাকাউন্ট', 'Accounts')} fill="#fafafa" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
