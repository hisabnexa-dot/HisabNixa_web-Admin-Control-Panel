import { useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Database,
  KeyRound,
  Package,
  ReceiptText,
  ShieldBan,
  Store,
} from 'lucide-react';
import type {
  AuditLogEntry,
  NormalizedActivity,
  NormalizedPayment,
  NormalizedUser,
  UserContentSummary,
} from '../types/admin';
import {
  copyToClipboard,
  formatBytes,
  formatDate,
  formatDateTime,
  formatRelativeTime,
} from '../lib/formatters';
import { useLanguage } from '../lib/i18n';
import { ProgressBar } from './ProgressBar';
import { StatusTag } from './StatusTag';

interface UserDetailViewProps {
  user: NormalizedUser;
  content?: UserContentSummary;
  activities: NormalizedActivity[];
  payments: NormalizedPayment[];
  auditLogs: AuditLogEntry[];
  onBack: () => void;
  onEdit: (user: NormalizedUser) => void;
  onApprove: (user: NormalizedUser) => void;
  onRecheck: (user: NormalizedUser) => void;
  onReject: (user: NormalizedUser) => void;
  onCancel: (user: NormalizedUser) => void;
  onManageSub: (user: NormalizedUser) => void;
  onPasswordAction: (user: NormalizedUser) => void;
  onToggleBlock: (user: NormalizedUser) => void;
  onToggleActive: (user: NormalizedUser) => void;
}

export function UserDetailView({
  user,
  content,
  activities,
  payments,
  auditLogs,
  onBack,
  onEdit,
  onApprove,
  onRecheck,
  onReject,
  onCancel,
  onManageSub,
  onPasswordAction,
  onToggleBlock,
  onToggleActive,
}: UserDetailViewProps) {
  const { language, t } = useLanguage();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleCopy = async (key: string, text: string) => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    }
  };

  const userActivities = activities.filter((a) => a.userId === user.id);
  const userPayments = payments.filter((p) => p.userId === user.id);
  const userAudits = auditLogs.filter((l) => l.targetUserId === user.id);
  const totalBytes = user.dataUsageBytes ?? content?.totalBytes ?? 0;

  return (
    <div className="space-y-6">
      <div className="floating-card p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="flex items-start gap-4 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="p-2 rounded-lg border border-zinc-700 bg-black text-zinc-300 hover:text-white hover:border-white shrink-0 transition-colors"
            aria-label={t('পিছনে যান', 'Back')}
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="font-display text-xl font-semibold text-white truncate">
                {user.name}
              </h2>
              <StatusTag status={user.accountStatus} />
              {user.subscription && <StatusTag status={user.subscription.status} />}
            </div>
            {user.shopName && (
              <p className="text-xs text-zinc-300 flex items-center gap-1.5 mt-1">
                <Store className="w-3.5 h-3.5 text-zinc-500" />
                <span>{user.shopName}</span>
              </p>
            )}
            <div className="flex items-center gap-2 text-[11px] text-zinc-500 font-mono mt-1.5 flex-wrap">
              <span>{user.id}</span>
              <button
                type="button"
                onClick={() => void handleCopy('id', user.id)}
                className="text-zinc-500 hover:text-white"
                aria-label="Copy ID"
              >
                {copiedKey === 'id' ? <Check className="w-3 h-3 text-white" /> : <Copy className="w-3 h-3" />}
              </button>
              <span aria-hidden="true">·</span>
              <span>{formatDate(user.createdAt)}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {user.accountStatus !== 'approved' && (
            <button
              type="button"
              onClick={() => onApprove(user)}
              className="px-3.5 py-2 text-xs font-medium rounded-lg bg-emerald-500 text-black hover:bg-emerald-400 whitespace-nowrap"
            >
              {t('অ্যাপ্রুভ', 'Approve')}
            </button>
          )}
          {user.accountStatus !== 'recheck' && (
            <button
              type="button"
              onClick={() => onRecheck(user)}
              className="px-3.5 py-2 text-xs font-medium rounded-lg bg-violet-500/15 text-violet-300 border border-violet-500/40 hover:bg-violet-500 hover:text-white whitespace-nowrap"
            >
              {t('রিচেক', 'Recheck')}
            </button>
          )}
          {user.accountStatus !== 'rejected' && (
            <button
              type="button"
              onClick={() => onReject(user)}
              className="px-3.5 py-2 text-xs font-medium rounded-lg bg-rose-500/15 text-rose-300 border border-rose-500/40 hover:bg-rose-500 hover:text-white whitespace-nowrap"
            >
              {t('রিজেক্ট', 'Reject')}
            </button>
          )}
          {user.accountStatus !== 'cancelled' && (
            <button
              type="button"
              onClick={() => onCancel(user)}
              className="px-3.5 py-2 text-xs font-medium rounded-lg bg-orange-500/15 text-orange-300 border border-orange-500/40 hover:bg-orange-500 hover:text-white whitespace-nowrap"
            >
              {t('ক্যান্সেল', 'Cancel')}
            </button>
          )}
          <button
            type="button"
            onClick={() => onManageSub(user)}
            className="px-3.5 py-2 text-xs font-medium rounded-lg border border-sky-500/40 text-sky-300 bg-sky-500/10 hover:bg-sky-500 hover:text-black whitespace-nowrap"
          >
            {t('রিনিউ / প্ল্যান', 'Renew / Plan')}
          </button>
          <button
            type="button"
            onClick={() => onEdit(user)}
            className="px-3.5 py-2 text-xs font-medium rounded-lg border border-zinc-700 text-zinc-200 hover:bg-zinc-800 whitespace-nowrap"
          >
            {t('এডিট', 'Edit')}
          </button>
          <button
            type="button"
            onClick={() => onPasswordAction(user)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-zinc-700 text-white hover:bg-zinc-800 whitespace-nowrap"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>{t('পাসওয়ার্ড পরিবর্তন', 'Change Password')}</span>
          </button>
          <button
            type="button"
            onClick={() => onToggleActive(user)}
            className="px-3.5 py-2 text-xs font-medium rounded-lg border border-zinc-700 text-zinc-200 hover:bg-zinc-800 whitespace-nowrap"
          >
            {user.isActive ? t('নিষ্ক্রিয়', 'Deactivate') : t('অ্যাক্টিভ', 'Activate')}
          </button>
          <button
            type="button"
            onClick={() => onToggleBlock(user)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-red-500/40 text-red-300 bg-red-500/10 hover:bg-red-500 hover:text-white transition-colors whitespace-nowrap"
          >
            <ShieldBan className="w-3.5 h-3.5" />
            <span>{user.isBlocked ? t('আনব্লক', 'Unblock') : t('ব্লক', 'Block')}</span>
          </button>
        </div>
      </div>

      {/* Database Usage + Uploaded Products + Accounting Records KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="floating-card border-t-2 border-t-sky-400 p-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs text-zinc-400">{t('ডাটাবেজ ব্যবহার', 'Database Usage')}</p>
            <p className="text-2xl font-mono tabular-nums font-semibold text-sky-300 mt-1">
              {formatBytes(totalBytes)}
            </p>
            <p className="text-[11px] text-zinc-500 mt-0.5 font-mono">
              {content?.totalRows ?? 0} {t('টি রেকর্ড', 'records')}
            </p>
          </div>
          <span className="p-3 rounded-lg bg-sky-500/15 text-sky-300 border border-sky-500/30">
            <Database className="w-5 h-5" />
          </span>
        </div>

        <div className="floating-card border-t-2 border-t-emerald-400 p-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs text-zinc-400">{t('আপলোডকৃত পণ্য', 'Uploaded Products')}</p>
            <p className="text-2xl font-mono tabular-nums font-semibold text-emerald-300 mt-1">
              {(content?.productCount ?? 0).toLocaleString()}
            </p>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              {t('পণ্য/ইনভেন্টরি টেবিল থেকে', 'From product tables')}
            </p>
          </div>
          <span className="p-3 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
            <Package className="w-5 h-5" />
          </span>
        </div>

        <div className="floating-card border-t-2 border-t-violet-400 p-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs text-zinc-400">{t('হিসাব ও লেনদেন', 'Accounting Entries')}</p>
            <p className="text-2xl font-mono tabular-nums font-semibold text-violet-300 mt-1">
              {(content?.accountingCount ?? 0).toLocaleString()}
            </p>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              {t('খাতা/বিক্রি/খরচ টেবিল থেকে', 'From ledger/sales tables')}
            </p>
          </div>
          <span className="p-3 rounded-lg bg-violet-500/15 text-violet-300 border border-violet-500/30">
            <ReceiptText className="w-5 h-5" />
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="floating-card p-6 space-y-4">
          <h3 className="text-sm font-semibold text-white">
            {t('ইউজার ও দোকানের তথ্য', 'Account & Shop Info')}
          </h3>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <dt className="text-zinc-500">{t('নাম', 'Name')}</dt>
              <dd className="text-white font-medium mt-1">{user.name}</dd>
            </div>
            <div>
              <dt className="text-zinc-500">{t('দোকানের নাম', 'Shop Name')}</dt>
              <dd className="text-white font-medium mt-1">{user.shopName || '—'}</dd>
            </div>
            <div>
              <dt className="text-zinc-500">{t('ফোন নাম্বার', 'Phone')}</dt>
              <dd className="text-white font-mono mt-1 flex items-center gap-2">
                <span>{user.phone || '—'}</span>
                {user.phone && (
                  <button
                    type="button"
                    onClick={() => void handleCopy('phone', user.phone!)}
                    className="text-zinc-500 hover:text-white"
                    aria-label="Copy phone"
                  >
                    {copiedKey === 'phone' ? <Check className="w-3.5 h-3.5 text-white" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-zinc-500">{t('ইমেইল', 'Email')}</dt>
              <dd className="text-zinc-200 mt-1 break-all">{user.email || '—'}</dd>
            </div>
            <div>
              <dt className="text-zinc-500">{t('রেজিস্ট্রেশন', 'Registered')}</dt>
              <dd className="text-zinc-200 font-mono mt-1">{formatDateTime(user.createdAt)}</dd>
            </div>
            <div>
              <dt className="text-zinc-500">{t('সর্বশেষ সক্রিয়', 'Last Active')}</dt>
              <dd className="text-zinc-200 font-mono mt-1">
                {formatRelativeTime(user.lastActiveAt || user.lastLoginAt)}
              </dd>
            </div>
          </dl>
        </section>

        <section className="floating-card p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">
              {t('সাবস্ক্রিপশন ও মেয়াদ', 'Subscription')}
            </h3>
            <button
              type="button"
              onClick={() => onManageSub(user)}
              className="text-xs text-sky-300 hover:text-sky-200 underline underline-offset-4"
            >
              {t('রিনিউ করুন', 'Renew / Change')}
            </button>
          </div>
          {user.subscription ? (
            <div className="space-y-4">
              <ProgressBar
                percent={user.subscription.progressPercent}
                label={user.subscription.planType}
                sublabel={
                  user.subscription.remainingDays !== null
                    ? user.subscription.remainingDays <= 0
                      ? t('মেয়াদ শেষ', 'Expired')
                      : language === 'bn'
                      ? `${user.subscription.remainingDays} দিন বাকি`
                      : `${user.subscription.remainingDays} days left`
                    : '—'
                }
              />
              <dl className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <dt className="text-zinc-500">{t('শুরু', 'Start')}</dt>
                  <dd className="text-zinc-200 font-mono mt-1">{formatDate(user.subscription.startDate)}</dd>
                </div>
                <div>
                  <dt className="text-zinc-500">{t('মেয়াদ শেষ', 'Expiry')}</dt>
                  <dd className="text-zinc-200 font-mono mt-1">{formatDate(user.subscription.endDate)}</dd>
                </div>
                <div>
                  <dt className="text-zinc-500">{t('পেমেন্ট', 'Payment')}</dt>
                  <dd className="text-zinc-200 mt-1">{user.subscription.paymentStatus || '—'}</dd>
                </div>
                <div>
                  <dt className="text-zinc-500">{t('ধরন', 'Type')}</dt>
                  <dd className="text-zinc-200 mt-1">
                    {user.subscription.isTrial ? t('ট্রায়াল', 'Trial') : t('পেইড', 'Paid')}
                  </dd>
                </div>
              </dl>
            </div>
          ) : (
            <p className="text-xs text-zinc-500">
              {t('কোনো প্ল্যান যুক্ত নেই। উপরের "রিনিউ / প্ল্যান" বাটনে ক্লিক করে ৩ দিন, ৭ দিন, ১ মাস, ২ মাস বা ১ বছরের প্ল্যান দিন।', 'No plan assigned yet. Click "Renew / Plan" to assign 3d, 7d, 1m, 2m, or 1y.')}
            </p>
          )}
        </section>

        {/* Uploaded Products Preview */}
        <section className="floating-card p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">
              {t('আপলোডকৃত পণ্য তালিকা', 'Uploaded Products')}
            </h3>
            <span className="text-xs font-mono text-emerald-300">
              {content?.productCount ?? 0}
            </span>
          </div>
          {!content || content.products.length === 0 ? (
            <p className="text-xs text-zinc-500">
              {t('এই ইউজারের কোনো পণ্য এখনো পাওয়া যায়নি।', 'No uploaded products found for this user.')}
            </p>
          ) : (
            <div className="divide-y divide-zinc-800/60 max-h-72 overflow-y-auto scroll-pane">
              {content.products.map((item) => (
                <div key={`${item.tableName}-${item.id}`} className="py-2.5 space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium text-white truncate">{item.title}</p>
                      <p className="text-[11px] text-zinc-500 truncate">
                        {item.subtitle || item.tableName}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      {item.amount !== null && (
                        <p className="font-mono tabular-nums text-emerald-300">
                          ৳{item.amount.toLocaleString()}
                        </p>
                      )}
                      <p className="text-[10px] font-mono text-zinc-600">{item.tableName}</p>
                    </div>
                  </div>
                  {(item.color || item.imei) && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px]">
                      {item.color && (
                        <span className="text-zinc-300">
                          <span className="text-zinc-500">{t('কালার:', 'Color:')}</span> {item.color}
                        </span>
                      )}
                      {item.imei && (
                        <span className="text-zinc-200 font-mono">
                          <span className="text-zinc-500 font-sans">IMEI:</span> {item.imei}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Accounting / Ledger Entries Preview */}
        <section className="floating-card p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">
              {t('হিসাব ও লেনদেনের বিস্তারিত', 'Accounting & Transactions')}
            </h3>
            <span className="text-xs font-mono text-violet-300">
              {content?.accountingCount ?? 0}
            </span>
          </div>
          {!content || content.accountingEntries.length === 0 ? (
            <p className="text-xs text-zinc-500">
              {t('এই ইউজারের কোনো হিসাব/লেনদেন এখনো পাওয়া যায়নি।', 'No accounting entries found for this user.')}
            </p>
          ) : (
            <div className="divide-y divide-zinc-800/60 max-h-72 overflow-y-auto scroll-pane">
              {content.accountingEntries.map((item) => (
                <div key={`${item.tableName}-${item.id}`} className="py-2.5 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium text-white truncate">{item.title}</p>
                      <p className="text-[11px] text-zinc-500 truncate">
                        {item.tableName} · {item.createdAt ? formatDate(item.createdAt) : item.subtitle || '—'}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      {item.amount !== null && (
                        <p className="font-mono tabular-nums text-violet-300">
                          ৳{item.amount.toLocaleString()}
                        </p>
                      )}
                    </div>
                  </div>
                  {(item.color || item.imei) && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px]">
                      {item.color && (
                        <span className="text-zinc-300">
                          <span className="text-zinc-500">{t('কালার:', 'Color:')}</span> {item.color}
                        </span>
                      )}
                      {item.imei && (
                        <span className="text-zinc-200 font-mono">
                          <span className="text-zinc-500 font-sans">IMEI:</span> {item.imei}
                        </span>
                      )}
                    </div>
                  )}
                  {item.soldItems && item.soldItems.length > 0 && (
                    <div className="space-y-1 pl-2 border-l border-zinc-800">
                      {item.soldItems.map((line) => (
                        <div key={line.id} className="text-[10px] space-y-0.5">
                          <p className="text-zinc-200 truncate">
                            {line.productName}
                            {line.quantity !== null ? ` × ${line.quantity}` : ''}
                          </p>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                            <span className="text-zinc-300">
                              <span className="text-zinc-500">{t('কালার:', 'Color:')}</span> {line.color || '—'}
                            </span>
                            <span className="text-zinc-200 font-mono">
                              <span className="text-zinc-500 font-sans">IMEI:</span> {line.imei || '—'}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Per-Table Database Usage Breakdown */}
        {content && content.tables.length > 0 && (
          <section className="floating-card p-6 space-y-4 lg:col-span-2">
            <h3 className="text-sm font-semibold text-white">
              {t('টেবিল অনুযায়ী ডাটাবেজ ব্যবহার', 'Database Usage by Table')}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {content.tables.map((tbl) => (
                <div key={tbl.tableName} className="rounded-lg bg-black border border-zinc-800 p-3.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-mono text-white truncate">{tbl.tableName}</p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      {tbl.rowCount.toLocaleString()} {t('টি রো', 'rows')}
                    </p>
                  </div>
                  <span className="font-mono tabular-nums text-zinc-300 shrink-0">
                    {formatBytes(tbl.bytes)}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="floating-card p-6 space-y-4">
          <h3 className="text-sm font-semibold text-white">
            {t('অ্যাক্টিভিটি লগ', 'Activity')}
          </h3>
          {userActivities.length === 0 ? (
            <p className="text-xs text-zinc-500">{t('কোনো অ্যাক্টিভিটি রেকর্ড নেই।', 'No activity records.')}</p>
          ) : (
            <div className="divide-y divide-zinc-800/60">
              {userActivities.slice(0, 8).map((ev) => (
                <div key={ev.id} className="py-2.5 flex items-start justify-between gap-4 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-white">{ev.action}</p>
                    {ev.description && <p className="text-zinc-400 mt-0.5">{ev.description}</p>}
                  </div>
                  <span className="font-mono text-zinc-500 whitespace-nowrap shrink-0">
                    {formatDateTime(ev.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="floating-card p-6 space-y-4">
          <h3 className="text-sm font-semibold text-white">
            {t('পেমেন্ট হিস্ট্রি', 'Payment History')}
          </h3>
          {userPayments.length === 0 ? (
            <p className="text-xs text-zinc-500">{t('কোনো পেমেন্ট তথ্য নেই।', 'No payment records.')}</p>
          ) : (
            <div className="divide-y divide-zinc-800/60">
              {userPayments.map((pay) => (
                <div key={pay.id} className="py-2.5 flex items-center justify-between gap-4 text-xs">
                  <div>
                    <p className="font-mono tabular-nums font-medium text-white">
                      {pay.amount !== null ? `${pay.currency || 'BDT'} ${pay.amount.toFixed(2)}` : '—'}
                    </p>
                    <p className="text-zinc-500">{pay.method || 'Payment'}</p>
                  </div>
                  <div className="text-right">
                    <StatusTag status={pay.status || 'unknown'} />
                    <p className="text-[11px] font-mono text-zinc-500 mt-1">
                      {formatDate(pay.createdAt)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {user.rejectionReason && (
        <section className="floating-card border border-rose-500/30 p-5 text-xs space-y-1">
          <p className="text-rose-300 font-semibold">{t('নোট / বাতিলের কারণ', 'Note / Rejection Reason')}</p>
          <p className="text-zinc-200">{user.rejectionReason}</p>
        </section>
      )}

      {user.raw && Object.keys(user.raw).length > 0 && (
        <section className="floating-card p-6 space-y-4">
          <h3 className="text-sm font-semibold text-white">
            {t('ডাটাবেজের সব তথ্য', 'All Database Fields')}
          </h3>
          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {Object.entries(user.raw)
              .filter(([, v]) => v !== null && v !== undefined && v !== '')
              .map(([k, v]) => (
                <div key={k} className="rounded-lg bg-black border border-zinc-800/80 px-3.5 py-2.5 min-w-0">
                  <dt className="text-[11px] font-mono text-zinc-500 truncate">{k}</dt>
                  <dd className="text-zinc-200 font-mono mt-1 break-all text-[11px]">
                    {typeof v === 'object' ? JSON.stringify(v) : String(v)}
                  </dd>
                </div>
              ))}
          </dl>
        </section>
      )}

      <section className="floating-card p-6 space-y-4">
        <h3 className="text-sm font-semibold text-white">
          {t('অ্যাডমিন অ্যাক্টিভিটি লগ', 'Admin Audit Log')}
        </h3>
        {userAudits.length === 0 ? (
          <p className="text-xs text-zinc-500">{t('কোনো অ্যাডমিন অ্যাকশন এখনো রেকর্ড হয়নি।', 'No admin actions recorded yet.')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-800 text-[11px] text-zinc-500">
                  <th className="py-2 pr-4">{t('অ্যাকশন', 'Action')}</th>
                  <th className="py-2 pr-4">{t('অ্যাডমিন', 'Admin')}</th>
                  <th className="py-2 pr-4">{t('বিবরণ', 'Details')}</th>
                  <th className="py-2 text-right">{t('সময়', 'Time')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {userAudits.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 pr-4 font-medium text-white">{log.action}</td>
                    <td className="py-2.5 pr-4 text-zinc-400">{log.actorEmail || 'Admin'}</td>
                    <td className="py-2.5 pr-4 text-zinc-400">{log.details || '—'}</td>
                    <td className="py-2.5 text-right font-mono text-zinc-500 whitespace-nowrap">
                      {formatDateTime(log.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
