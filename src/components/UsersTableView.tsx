import { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Check,
  Copy,
  Download,
  Eye,
  FileSpreadsheet,
  KeyRound,
} from 'lucide-react';
import type { NormalizedUser } from '../types/admin';
import {
  copyToClipboard,
  downloadCsvFile,
  downloadExcelFile,
  formatBytes,
  formatDate,
  formatRelativeTime,
} from '../lib/formatters';
import { ProgressBar } from './ProgressBar';
import { StatusTag } from './StatusTag';
import { useLanguage } from '../lib/i18n';

interface UsersTableViewProps {
  title: string;
  enTitle?: string;
  users: NormalizedUser[];
  exportFilename: string;
  globalQuery: string;
  showApprovalActions?: boolean;
  showSubscriptionProgress?: boolean;
  showRejectionReason?: boolean;
  onViewUser: (user: NormalizedUser) => void;
  onApprove: (user: NormalizedUser) => void;
  onReject: (user: NormalizedUser) => void;
  onEdit: (user: NormalizedUser) => void;
  onPasswordAction: (user: NormalizedUser) => void;
  onToggleBlock: (user: NormalizedUser) => void;
  onManageSub: (user: NormalizedUser) => void;
}

type SortKey = 'name' | 'createdAt' | 'status' | 'expiry' | 'usage';

export function UsersTableView({
  title,
  enTitle,
  users,
  exportFilename,
  globalQuery,
  showApprovalActions = false,
  showSubscriptionProgress = false,
  showRejectionReason = false,
  onViewUser,
  onApprove,
  onReject,
  onEdit,
  onPasswordAction,
  onToggleBlock,
  onManageSub,
}: UsersTableViewProps) {
  const { language, t } = useLanguage();
  const [localStatusFilter, setLocalStatusFilter] = useState<string>('all');
  const [sortKey, setSortKey] = useState<SortKey>('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [copiedPhoneId, setCopiedPhoneId] = useState<string | null>(null);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const handleCopyPhone = async (userId: string, phone: string) => {
    const ok = await copyToClipboard(phone);
    if (ok) {
      setCopiedPhoneId(userId);
      window.setTimeout(() => setCopiedPhoneId(null), 1600);
    }
  };

  const filtered = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    return users
      .filter((u) => {
        if (localStatusFilter !== 'all' && u.accountStatus !== localStatusFilter) return false;
        if (!q) return true;
        return (
          u.name.toLowerCase().includes(q) ||
          (u.shopName || '').toLowerCase().includes(q) ||
          u.id.toLowerCase().includes(q) ||
          (u.phone || '').toLowerCase().includes(q) ||
          (u.email || '').toLowerCase().includes(q) ||
          u.accountStatus.toLowerCase().includes(q) ||
          (u.subscription?.status || '').toLowerCase().includes(q) ||
          (u.subscription?.planType || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const mult = sortDir === 'asc' ? 1 : -1;
        if (sortKey === 'name') return a.name.localeCompare(b.name) * mult;
        if (sortKey === 'status') return a.accountStatus.localeCompare(b.accountStatus) * mult;
        if (sortKey === 'usage') return ((a.dataUsageBytes || 0) - (b.dataUsageBytes || 0)) * mult;
        if (sortKey === 'expiry') {
          const ea = a.subscription?.endDate ? new Date(a.subscription.endDate).getTime() : 0;
          const eb = b.subscription?.endDate ? new Date(b.subscription.endDate).getTime() : 0;
          return (ea - eb) * mult;
        }
        const ca = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const cb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return (ca - cb) * mult;
      });
  }, [users, globalQuery, localStatusFilter, sortKey, sortDir]);

  const buildExport = () => {
    const headers = [
      'User ID',
      'Name',
      'Phone',
      'Email',
      'Account Status',
      'Registration Date',
      'Data Usage (bytes)',
      'Subscription Plan',
      'Subscription Expiry',
      'Last Active',
    ];
    const rows = filtered.map((u) => [
      u.id,
      u.name,
      u.phone || '',
      u.email || '',
      u.accountStatus,
      u.createdAt || '',
      u.dataUsageBytes ?? '',
      u.subscription?.planType || '',
      u.subscription?.endDate || '',
      u.lastActiveAt || u.lastLoginAt || '',
    ]);
    return { headers, rows };
  };

  const displayTitle = language === 'bn' ? title : enTitle || title;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">{displayTitle}</h2>
          <p className="text-xs text-zinc-500 mt-1 font-mono tabular-nums">
            {language === 'bn'
              ? `মোট ${filtered.length} জন`
              : `${filtered.length} records`}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={localStatusFilter}
            onChange={(e) => setLocalStatusFilter(e.target.value)}
            aria-label={t('স্ট্যাটাস ফিল্টার', 'Filter by status')}
            className="px-3 py-2 text-xs rounded-lg bg-[#0e0e10] border border-zinc-800 text-zinc-200 focus:border-white focus:outline-none"
          >
            <option value="all">{t('সব স্ট্যাটাস', 'All Status')}</option>
            <option value="pending">{t('পেন্ডিং', 'Pending')}</option>
            <option value="approved">{t('অ্যাপ্রুভ', 'Approved')}</option>
            <option value="recheck">{t('রিচেক', 'Recheck')}</option>
            <option value="rejected">{t('রিজেক্ট', 'Rejected')}</option>
            <option value="cancelled">{t('ক্যান্সেলড', 'Cancelled')}</option>
            <option value="blocked">{t('ব্লকড', 'Blocked')}</option>
          </select>

          <button
            type="button"
            onClick={() => {
              const { headers, rows } = buildExport();
              downloadCsvFile(exportFilename, headers, rows);
            }}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-[#0e0e10] border border-zinc-800 text-zinc-200 hover:border-zinc-500 disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const { headers, rows } = buildExport();
              downloadExcelFile(exportFilename, headers, rows);
            }}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-[#0e0e10] border border-zinc-800 text-zinc-200 hover:border-zinc-500 disabled:opacity-40 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Excel</span>
          </button>
        </div>
      </div>

      <div className="floating-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-800 bg-zinc-950/80 text-[11px] font-medium text-zinc-400">
                <th className="px-5 py-3.5 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSort('name')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    <span>{t('ইউজার', 'User')}</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-3.5 whitespace-nowrap">{t('ফোন', 'Phone')}</th>
                <th className="px-4 py-3.5 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSort('status')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    <span>{t('স্ট্যাটাস', 'Status')}</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-3.5 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSort('usage')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    <span>{t('ডাটা ইউসেজ', 'Data Usage')}</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                {showSubscriptionProgress && (
                  <th className="px-4 py-3.5 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSort('expiry')}
                      className="inline-flex items-center gap-1 hover:text-white"
                    >
                      <span>{t('মেয়াদ', 'Plan')}</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                )}
                {showRejectionReason && (
                  <th className="px-4 py-3.5 whitespace-nowrap">{t('কারণ', 'Reason')}</th>
                )}
                <th className="px-4 py-3.5 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSort('createdAt')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    <span>{t('শেষ সক্রিয়', 'Last Active')}</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-5 py-3.5 text-right whitespace-nowrap">{t('অ্যাকশন', 'Actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={6 + (showSubscriptionProgress ? 1 : 0) + (showRejectionReason ? 1 : 0)}
                    className="px-5 py-14 text-center text-zinc-500"
                  >
                    {t('কোনো ইউজার পাওয়া যায়নি', 'No records found')}
                  </td>
                </tr>
              ) : (
                filtered.map((user) => (
                  <tr
                    key={user.id}
                    onClick={() => onViewUser(user)}
                    className="hover:bg-zinc-900/60 transition-colors cursor-pointer"
                  >
                    <td className="px-5 py-4 min-w-[190px]">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onViewUser(user);
                        }}
                        className="text-left group"
                      >
                        <p className="font-medium text-white group-hover:underline">
                          {user.name}
                        </p>
                        <p className="text-[11px] text-zinc-400 mt-0.5 truncate max-w-[190px]">
                          {user.shopName || user.email || user.id}
                        </p>
                      </button>
                    </td>

                    <td className="px-4 py-4 whitespace-nowrap">
                      {user.phone ? (
                        <div className="inline-flex items-center gap-1.5">
                          <span className="font-mono text-zinc-200">{user.phone}</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleCopyPhone(user.id, user.phone!);
                            }}
                            className="p-1 text-zinc-500 hover:text-white transition-colors"
                            aria-label={t('ফোন নম্বর কপি', 'Copy phone number')}
                            title={t('কপি করুন', 'Copy')}
                          >
                            {copiedPhoneId === user.id ? (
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

                    <td className="px-4 py-4 whitespace-nowrap">
                      <StatusTag status={user.accountStatus} />
                    </td>

                    <td className="px-4 py-4 whitespace-nowrap font-mono tabular-nums text-zinc-300">
                      {user.dataUsageBytes !== null ? formatBytes(user.dataUsageBytes) : '—'}
                    </td>

                    {showSubscriptionProgress && (
                      <td className="px-4 py-4 min-w-[170px]">
                        {user.subscription ? (
                          <ProgressBar
                            compact
                            percent={user.subscription.progressPercent}
                            label={user.subscription.planType}
                            sublabel={
                              user.subscription.remainingDays !== null
                                ? user.subscription.remainingDays <= 0
                                  ? t('শেষ', 'Ended')
                                  : language === 'bn'
                                  ? `${user.subscription.remainingDays} দিন`
                                  : `${user.subscription.remainingDays}d`
                                : formatDate(user.subscription.endDate)
                            }
                          />
                        ) : (
                          <span className="text-zinc-600">—</span>
                        )}
                      </td>
                    )}

                    {showRejectionReason && (
                      <td className="px-4 py-4 max-w-[200px] truncate text-zinc-400">
                        {user.rejectionReason || '—'}
                      </td>
                    )}

                    <td className="px-4 py-4 whitespace-nowrap text-zinc-400 font-mono tabular-nums">
                      {formatRelativeTime(user.lastActiveAt || user.lastLoginAt || user.createdAt)}
                    </td>

                    <td
                      className="px-5 py-4 whitespace-nowrap text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1.5">
                        {showApprovalActions || user.accountStatus === 'pending' || user.accountStatus === 'recheck' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => onApprove(user)}
                              className="px-2.5 py-1.5 text-[11px] font-medium rounded-md bg-[#16a34a] text-white hover:bg-[#19b553] transition-colors"
                            >
                              {t('অ্যাপ্রুভ / একটিভ', 'Approve')}
                            </button>
                            <button
                              type="button"
                              onClick={() => onReject(user)}
                              className="px-2.5 py-1.5 text-[11px] font-medium rounded-md bg-[#dc2626]/20 border border-[#dc2626]/40 text-rose-200 hover:bg-[#dc2626] hover:text-white transition-colors"
                            >
                              {t('বাতিল', 'Reject')}
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => onManageSub(user)}
                              className="px-2.5 py-1.5 text-[11px] font-medium rounded-md border border-zinc-700 bg-transparent text-zinc-200 hover:bg-zinc-800 transition-colors"
                            >
                              {t('প্ল্যান', 'Plan')}
                            </button>
                            <button
                              type="button"
                              onClick={() => onEdit(user)}
                              className="px-2.5 py-1.5 text-[11px] font-medium rounded-md border border-zinc-700 bg-transparent text-zinc-200 hover:bg-zinc-800 transition-colors"
                            >
                              {t('এডিট', 'Edit')}
                            </button>
                            <button
                              type="button"
                              onClick={() => onToggleBlock(user)}
                              className="px-2.5 py-1.5 text-[11px] font-medium rounded-md border border-zinc-700 bg-transparent text-zinc-200 hover:bg-zinc-800 transition-colors"
                            >
                              {user.isBlocked ? t('আনব্লক', 'Unblock') : t('ব্লক', 'Block')}
                            </button>
                            <button
                              type="button"
                              onClick={() => onPasswordAction(user)}
                              className="p-1.5 rounded-md border border-zinc-700 text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors"
                              aria-label={t('পাসওয়ার্ড পরিবর্তন', 'Change password')}
                              title={t('পাসওয়ার্ড পরিবর্তন', 'Change password')}
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => onViewUser(user)}
                          className="p-1.5 rounded-md border border-zinc-700 text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors"
                          aria-label={t('বিস্তারিত', 'View details')}
                          title={t('বিস্তারিত', 'View details')}
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
