import { useMemo, useState } from 'react';
import { Check, Copy, Download, FileSpreadsheet, SlidersHorizontal } from 'lucide-react';
import type { NormalizedUser } from '../types/admin';
import {
  copyToClipboard,
  downloadCsvFile,
  downloadExcelFile,
  formatDate,
} from '../lib/formatters';
import { ProgressBar } from './ProgressBar';
import { StatusTag } from './StatusTag';
import { useLanguage } from '../lib/i18n';

interface SubscriptionsViewProps {
  mode: 'all' | 'trial' | 'expiring';
  users: NormalizedUser[];
  globalQuery: string;
  onViewUser: (user: NormalizedUser) => void;
  onManageSub: (user: NormalizedUser) => void;
  onQuickStatusChange: (user: NormalizedUser, status: 'suspended' | 'cancelled' | 'active') => void;
  onOpenAppControl?: () => void;
}

const EXPIRY_WINDOWS = [3, 5, 7, 15, 30];

export function SubscriptionsView({
  mode,
  users,
  globalQuery,
  onViewUser,
  onManageSub,
  onQuickStatusChange,
  onOpenAppControl,
}: SubscriptionsViewProps) {
  const { language, t } = useLanguage();
  const [windowDays, setWindowDays] = useState(7);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopyPhone = async (userId: string, phone: string) => {
    const ok = await copyToClipboard(phone);
    if (ok) {
      setCopiedId(userId);
      window.setTimeout(() => setCopiedId(null), 1600);
    }
  };

  const rows = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    return users
      .filter((u) => {
        if (!u.subscription) return false;
        if (mode === 'trial' && !u.subscription.isTrial && u.subscription.status !== 'trial') {
          return false;
        }
        if (mode === 'expiring') {
          const days = u.subscription.remainingDays;
          if (days === null || days <= 0 || days > windowDays) return false;
        }
        if (!q) return true;
        return (
          u.name.toLowerCase().includes(q) ||
          u.id.toLowerCase().includes(q) ||
          (u.phone || '').toLowerCase().includes(q) ||
          u.subscription.planType.toLowerCase().includes(q) ||
          u.subscription.status.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const da = a.subscription?.remainingDays ?? 99999;
        const db = b.subscription?.remainingDays ?? 99999;
        return da - db;
      });
  }, [users, mode, windowDays, globalQuery]);

  const title =
    mode === 'trial'
      ? t('ট্রায়াল ইউজার', 'Trial Users')
      : mode === 'expiring'
      ? t('মেয়াদ শেষ হচ্ছে', 'Expiring Soon')
      : t('সাবস্ক্রিপশন', 'Subscriptions');

  const buildExport = () => {
    const headers = [
      'User Name',
      'User ID',
      'Phone',
      'Plan Type',
      'Status',
      'Payment Status',
      'Start Date',
      'Expiration Date',
      'Remaining Days',
    ];
    const dataRows = rows.map((u) => [
      u.name,
      u.id,
      u.phone || '',
      u.subscription?.planType || '',
      u.subscription?.status || '',
      u.subscription?.paymentStatus || '',
      u.subscription?.startDate || '',
      u.subscription?.endDate || '',
      u.subscription?.remainingDays ?? '',
    ]);
    return { headers, dataRows };
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">{title}</h2>
          <p className="text-xs text-zinc-500 mt-1 font-mono tabular-nums">
            {language === 'bn' ? `মোট ${rows.length} টি` : `${rows.length} accounts`}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {onOpenAppControl && (
            <button
              type="button"
              onClick={onOpenAppControl}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-white text-black hover:bg-zinc-200 whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{t('ফি, বিকাশ ও টেক্সট এডিট', 'Edit Fee, bKash & Text')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              const { headers, dataRows } = buildExport();
              downloadCsvFile(`${mode}-subscriptions`, headers, dataRows);
            }}
            disabled={rows.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-[#0e0e10] border border-zinc-800 text-zinc-200 hover:border-zinc-500 disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const { headers, dataRows } = buildExport();
              downloadExcelFile(`${mode}-subscriptions`, headers, dataRows);
            }}
            disabled={rows.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-[#0e0e10] border border-zinc-800 text-zinc-200 hover:border-zinc-500 disabled:opacity-40"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Excel</span>
          </button>
        </div>
      </div>

      {mode === 'expiring' && (
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0e0e10] border border-zinc-800 w-fit flex-wrap">
          {EXPIRY_WINDOWS.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setWindowDays(d)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                windowDays === d ? 'bg-white text-black' : 'text-zinc-400 hover:text-white'
              }`}
            >
              {language === 'bn' ? `${d} দিন` : `${d}d`}
            </button>
          ))}
        </div>
      )}

      <div className="floating-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-800 bg-zinc-950/80 text-[11px] font-medium text-zinc-400">
                <th className="px-5 py-3.5 whitespace-nowrap">{t('ইউজার', 'User')}</th>
                <th className="px-4 py-3.5 whitespace-nowrap">{t('ফোন', 'Phone')}</th>
                <th className="px-4 py-3.5 whitespace-nowrap">{t('প্ল্যান', 'Plan')}</th>
                <th className="px-4 py-3.5 whitespace-nowrap">{t('শুরু / মেয়াদ', 'Start / Expiry')}</th>
                <th className="px-4 py-3.5 whitespace-nowrap">{t('অগ্রগতি', 'Progress')}</th>
                <th className="px-4 py-3.5 whitespace-nowrap">{t('স্ট্যাটাস', 'Status')}</th>
                <th className="px-4 py-3.5 whitespace-nowrap">{t('পেমেন্ট', 'Payment')}</th>
                <th className="px-5 py-3.5 text-right whitespace-nowrap">{t('অ্যাকশন', 'Actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60 text-xs">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-14 text-center text-zinc-500">
                    {t('কোনো সাবস্ক্রিপশন পাওয়া যায়নি', 'No subscriptions found')}
                  </td>
                </tr>
              ) : (
                rows.map((user) => {
                  const sub = user.subscription!;
                  return (
                    <tr key={user.id} className="hover:bg-zinc-900/60 transition-colors">
                      <td className="px-5 py-4 min-w-[170px]">
                        <button
                          type="button"
                          onClick={() => onViewUser(user)}
                          className="font-medium text-white hover:underline text-left"
                        >
                          {user.name}
                        </button>
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap">
                        {user.phone ? (
                          <div className="inline-flex items-center gap-1.5">
                            <span className="font-mono text-zinc-200">{user.phone}</span>
                            <button
                              type="button"
                              onClick={() => void handleCopyPhone(user.id, user.phone!)}
                              className="p-1 text-zinc-500 hover:text-white"
                              aria-label={t('ফোন নম্বর কপি', 'Copy phone')}
                            >
                              {copiedId === user.id ? (
                                <Check className="w-3.5 h-3.5 text-white" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        ) : (
                          <span className="text-zinc-600">—</span>
                        )}
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap font-medium text-zinc-200">
                        {sub.planType}
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap font-mono tabular-nums text-[11px] text-zinc-500">
                        <div>{formatDate(sub.startDate)}</div>
                        <div className="text-zinc-200">{formatDate(sub.endDate)}</div>
                      </td>
                      <td className="px-4 py-4 min-w-[160px]">
                        <ProgressBar
                          compact
                          percent={sub.progressPercent}
                          sublabel={
                            sub.remainingDays !== null
                              ? sub.remainingDays <= 0
                                ? t('শেষ', 'Ended')
                                : language === 'bn'
                                ? `${sub.remainingDays} দিন`
                                : `${sub.remainingDays}d`
                              : '—'
                          }
                        />
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap">
                        <StatusTag status={sub.status} />
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap text-zinc-300">
                        {sub.paymentStatus || '—'}
                      </td>
                      <td className="px-5 py-4 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onManageSub(user)}
                            className="px-2.5 py-1.5 text-[11px] font-medium rounded-md bg-white text-black hover:bg-zinc-200"
                          >
                            {t('বাড়ান', 'Extend')}
                          </button>
                          {sub.status !== 'suspended' && sub.status !== 'cancelled' && (
                            <button
                              type="button"
                              onClick={() => onQuickStatusChange(user, 'suspended')}
                              className="px-2.5 py-1.5 text-[11px] font-medium rounded-md border border-zinc-700 text-zinc-300 hover:bg-zinc-800"
                            >
                              {t('স্থগিত', 'Suspend')}
                            </button>
                          )}
                          {sub.status === 'suspended' && (
                            <button
                              type="button"
                              onClick={() => onQuickStatusChange(user, 'active')}
                              className="px-2.5 py-1.5 text-[11px] font-medium rounded-md border border-zinc-700 text-zinc-200 hover:bg-zinc-800"
                            >
                              {t('চালু', 'Resume')}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
