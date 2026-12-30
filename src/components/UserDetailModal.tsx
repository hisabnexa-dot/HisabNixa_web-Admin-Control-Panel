import { useState } from 'react';
import {
  Ban,
  CheckCircle2,
  CreditCard,
  Database,
  ExternalLink,
  HardDrive,
  KeyRound,
  MapPin,
  Package,
  Pencil,
  Phone,
  Mail,
  RefreshCcw,
  ShoppingCart,
  Store,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import type { NormalizedUser, UserContentSummary } from '../types/admin';
import { formatBytes, formatDate, formatRelativeTime } from '../lib/formatters';
import { StatusTag } from './StatusTag';
import { useLanguage } from '../lib/i18n';

interface UserDetailModalProps {
  user: NormalizedUser | null;
  content?: UserContentSummary;
  onClose: () => void;
  onOpenFullPage: (user: NormalizedUser) => void;
  onApprove: (user: NormalizedUser) => void;
  onRecheck: (user: NormalizedUser) => void;
  onReject: (user: NormalizedUser) => void;
  onToggleBlock: (user: NormalizedUser) => void;
  onManageSub: (user: NormalizedUser) => void;
  onEdit: (user: NormalizedUser) => void;
  onPasswordAction?: (user: NormalizedUser) => void;
}

type ModalTab = 'overview' | 'products' | 'sales' | 'tables';

function formatMoney(amount: number | null | undefined, currency = 'BDT'): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return '—';
  const formatted = amount.toLocaleString('en-US', { maximumFractionDigits: 2 });
  return currency === 'BDT' ? `৳ ${formatted}` : `${currency} ${formatted}`;
}

export function UserDetailModal({
  user,
  content,
  onClose,
  onOpenFullPage,
  onApprove,
  onRecheck,
  onReject,
  onToggleBlock,
  onManageSub,
  onEdit,
  onPasswordAction,
}: UserDetailModalProps) {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<ModalTab>('overview');

  if (!user) return null;

  const dataBytes = content?.totalBytes || user.dataUsageBytes || 0;
  const totalRows = content?.totalRows || 0;
  const productCount = content?.productCount || 0;
  const salesCount = content?.salesCount || 0;
  const salesTotal = content?.salesTotalAmount || 0;
  const purchasesCount = content?.purchasesCount || 0;
  const customersCount = content?.customersCount || 0;
  const suppliersCount = content?.suppliersCount || 0;
  const expensesCount = content?.expensesCount || 0;
  const incomeCount = content?.incomeCount || 0;
  const cashEntriesCount = content?.cashEntriesCount || 0;
  const invoicesCount = content?.invoicesCount || 0;
  const stockMovementsCount = content?.stockMovementsCount || 0;
  const inventoryCount = content?.inventoryCount || 0;

  const products = content?.products || [];
  const sales = content?.sales || [];
  const tables = content?.tables || [];
  const accountingEntries = content?.accountingEntries || [];

  const sub = user.subscription;
  const remainingDays = sub?.remainingDays;

  const roleBadge =
    user.systemRole === 'super_admin' || user.role === 'super_admin'
      ? t('সুপার অ্যাডমিন', 'Super Admin')
      : user.systemRole === 'business_owner'
      ? t('ব্যবসায়িক মালিক', 'Business Owner')
      : user.role || t('ইউজার', 'User');

  const syncSourceLabel =
    user.approvalSource === 'business'
      ? t('অ্যাপ অ্যাডমিন প্যানেল থেকে অনুমোদিত', 'Approved via App Admin Panel')
      : user.approvalSource === 'subscription'
      ? t('সাবস্ক্রিপশন থেকে সক্রিয়', 'Active via Subscription')
      : user.approvalSource === 'both'
      ? t('অ্যাপ ও ওয়েব সিঙ্কড', 'Synced (App + Web)')
      : null;

  const statItems = [
    { label: t('মোট ডাটা ব্যবহার', 'Data Used'), value: formatBytes(dataBytes), highlight: true },
    { label: t('প্রোডাক্ট আপলোড', 'Products'), value: String(productCount) },
    { label: t('মোট বিক্রি', 'Total Sales'), value: String(salesCount) },
    { label: t('বিক্রির পরিমাণ', 'Sales Amount'), value: formatMoney(salesTotal) },
    { label: t('ক্রয় (Purchases)', 'Purchases'), value: String(purchasesCount) },
    { label: t('কাস্টমার', 'Customers'), value: String(customersCount) },
    { label: t('সাপ্লায়ার', 'Suppliers'), value: String(suppliersCount) },
    { label: t('খরচ (Expenses)', 'Expenses'), value: String(expensesCount) },
    { label: t('আয় (Income)', 'Income'), value: String(incomeCount) },
    { label: t('ক্যাশ এন্ট্রি', 'Cash Entries'), value: String(cashEntriesCount) },
    { label: t('ইনভয়েস', 'Invoices'), value: String(invoicesCount) },
    { label: t('স্টক / মুভমেন্ট', 'Stock Moves'), value: `${inventoryCount} / ${stockMovementsCount}` },
  ];

  const allRawEntries = Object.entries(user.raw || {}).filter(
    ([, val]) => val !== null && val !== undefined && String(val).trim() !== ''
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={user.name}
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl bg-[#09090b] border border-zinc-700 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-black border-b border-zinc-800 flex items-start justify-between gap-4 shrink-0">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-zinc-900 border border-zinc-700 flex items-center justify-center text-base font-bold text-white shrink-0">
              {(user.name || 'U').slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-semibold text-white truncate">{user.name}</h2>
                <StatusTag status={user.accountStatus} />
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-zinc-900 border border-zinc-700 text-zinc-300">
                  {roleBadge}
                </span>
              </div>
              {user.shopName && (
                <p className="text-xs text-zinc-300 flex items-center gap-1.5 truncate">
                  <Store className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                  <span className="truncate">{user.shopName}</span>
                </p>
              )}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-zinc-400">
                <span className="inline-flex items-center gap-1 font-mono">
                  <Phone className="w-3 h-3 text-zinc-500" />
                  {user.phone || t('ফোন নেই', 'No phone')}
                </span>
                {user.email && (
                  <span className="inline-flex items-center gap-1 font-mono truncate">
                    <Mail className="w-3 h-3 text-zinc-500" />
                    {user.email}
                  </span>
                )}
                {user.address && (
                  <span className="inline-flex items-center gap-1 truncate">
                    <MapPin className="w-3 h-3 text-zinc-500" />
                    {user.address}
                  </span>
                )}
              </div>
              {syncSourceLabel && (
                <p className="text-[11px] text-emerald-400 font-medium">{syncSourceLabel}</p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-900 transition-colors shrink-0"
            aria-label={t('বন্ধ করুন', 'Close')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Highlight Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-y sm:divide-y-0 divide-zinc-800 bg-[#0d0d10] border-b border-zinc-800 shrink-0">
          <div className="px-4 py-3">
            <p className="text-[10px] uppercase tracking-wider text-zinc-500 flex items-center gap-1">
              <HardDrive className="w-3 h-3" /> {t('ডাটা ব্যবহার', 'Data Used')}
            </p>
            <p className="text-base font-bold text-white tabular-nums mt-0.5">{formatBytes(dataBytes)}</p>
            <p className="text-[10px] text-zinc-500">{totalRows} {t('টি রেকর্ড', 'rows')}</p>
          </div>
          <div className="px-4 py-3">
            <p className="text-[10px] uppercase tracking-wider text-zinc-500 flex items-center gap-1">
              <Package className="w-3 h-3" /> {t('প্রোডাক্ট', 'Products')}
            </p>
            <p className="text-base font-bold text-white tabular-nums mt-0.5">{productCount}</p>
            <p className="text-[10px] text-zinc-500">{t('মোট আপলোড', 'Uploaded')}</p>
          </div>
          <div className="px-4 py-3">
            <p className="text-[10px] uppercase tracking-wider text-zinc-500 flex items-center gap-1">
              <ShoppingCart className="w-3 h-3" /> {t('মোট বিক্রি', 'Sales')}
            </p>
            <p className="text-base font-bold text-white tabular-nums mt-0.5">{salesCount}</p>
            <p className="text-[10px] text-emerald-400 tabular-nums">{formatMoney(salesTotal)}</p>
          </div>
          <div className="px-4 py-3">
            <p className="text-[10px] uppercase tracking-wider text-zinc-500 flex items-center gap-1">
              <CreditCard className="w-3 h-3" /> {t('মেয়াদ বাকি', 'Time Left')}
            </p>
            <p className="text-base font-bold text-white tabular-nums mt-0.5">
              {remainingDays !== null && remainingDays !== undefined
                ? remainingDays >= 0
                  ? `${remainingDays} ${t('দিন', 'days')}`
                  : t('মেয়াদ শেষ', 'Expired')
                : '—'}
            </p>
            <p className="text-[10px] text-zinc-500 truncate">
              {sub?.planType || t('প্ল্যান নেই', 'No plan')}
            </p>
          </div>
        </div>

        {/* Tabs */}
        <div className="px-5 bg-black border-b border-zinc-800 flex items-center gap-1 overflow-x-auto shrink-0">
          {(
            [
              ['overview', t('সংক্ষিপ্ত তথ্য', 'Overview')],
              ['products', `${t('প্রোডাক্ট', 'Products')} (${productCount})`],
              ['sales', `${t('বিক্রি ও হিসাব', 'Sales & Ledger')} (${salesCount + accountingEntries.length})`],
              ['tables', `${t('ডাটাবেজ ব্যবহার', 'DB Breakdown')} (${tables.length})`],
            ] as Array<[ModalTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`px-3.5 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                activeTab === id
                  ? 'border-white text-white'
                  : 'border-transparent text-zinc-500 hover:text-zinc-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto scroll-pane p-5 space-y-5">
          {activeTab === 'overview' && (
            <>
              {/* Dates & Subscription Timeline */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded-xl bg-black border border-zinc-800 p-3">
                  <p className="text-zinc-500">{t('শুরু / সাইনআপ', 'Started')}</p>
                  <p className="text-white font-medium mt-1">{formatDate(user.createdAt)}</p>
                </div>
                <div className="rounded-xl bg-black border border-zinc-800 p-3">
                  <p className="text-zinc-500">{t('অনুমোদনের তারিখ', 'Approved')}</p>
                  <p className="text-white font-medium mt-1">{formatDate(user.approvedAt)}</p>
                </div>
                <div className="rounded-xl bg-black border border-zinc-800 p-3">
                  <p className="text-zinc-500">{t('মেয়াদ শেষ', 'Expires')}</p>
                  <p className="text-white font-medium mt-1">{formatDate(sub?.endDate)}</p>
                </div>
                <div className="rounded-xl bg-black border border-zinc-800 p-3">
                  <p className="text-zinc-500">{t('সর্বশেষ সক্রিয়', 'Last Active')}</p>
                  <p className="text-white font-medium mt-1">
                    {formatRelativeTime(user.lastActiveAt || user.lastLoginAt)}
                  </p>
                </div>
              </div>

              {sub && sub.endDate && (
                <div className="rounded-xl bg-black border border-zinc-800 p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-300 font-medium">
                      {sub.planType} · {sub.rawStatus || sub.status}
                    </span>
                    <span className="text-zinc-400 tabular-nums">
                      {sub.progressPercent}% {t('অতিবাহিত', 'elapsed')}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-zinc-900 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        (sub.remainingDays ?? 0) < 0
                          ? 'bg-red-500'
                          : (sub.remainingDays ?? 0) <= 7
                          ? 'bg-amber-400'
                          : 'bg-emerald-500'
                      }`}
                      style={{ width: `${Math.max(4, Math.min(100, sub.progressPercent || 4))}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-zinc-500">
                    <span>{t('শুরু:', 'Start:')} {formatDate(sub.startDate)}</span>
                    <span>{t('শেষ:', 'End:')} {formatDate(sub.endDate)}</span>
                  </div>
                </div>
              )}

              {/* Business Stats Grid */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" /> {t('ব্যবসায়িক তথ্য ও ব্যবহার', 'Activity & Usage Summary')}
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                  {statItems.map((item) => (
                    <div
                      key={item.label}
                      className={`rounded-xl p-3 border ${
                        item.highlight
                          ? 'bg-zinc-900 border-zinc-600'
                          : 'bg-black border-zinc-800'
                      }`}
                    >
                      <p className="text-[11px] text-zinc-500 truncate">{item.label}</p>
                      <p className="text-sm font-semibold text-white tabular-nums mt-0.5 truncate">
                        {item.value}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* All DB Fields */}
              {allRawEntries.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                    <Database className="w-3.5 h-3.5" /> {t('ডাটাবেজের সব তথ্য', 'All Database Fields')}
                  </h3>
                  <div className="rounded-xl bg-black border border-zinc-800 divide-y divide-zinc-900 max-h-56 overflow-y-auto scroll-pane">
                    {allRawEntries.map(([key, value]) => (
                      <div key={key} className="px-3.5 py-2 flex items-start justify-between gap-4 text-xs">
                        <span className="text-zinc-500 font-mono shrink-0">{key}</span>
                        <span className="text-zinc-200 font-mono text-right break-all">
                          {typeof value === 'object' ? JSON.stringify(value) : String(value)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {activeTab === 'products' && (
            <div className="space-y-2.5">
              {products.length === 0 ? (
                <div className="rounded-xl bg-black border border-zinc-800 p-8 text-center text-xs text-zinc-500">
                  {t('এই ইউজার এখনো কোনো প্রোডাক্ট আপলোড করেননি।', 'No products uploaded yet.')}
                </div>
              ) : (
                products.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-xl bg-black border border-zinc-800 px-4 py-3 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-white font-medium truncate">{p.title}</p>
                        <p className="text-zinc-500 text-[11px] truncate mt-0.5">
                          {p.subtitle || formatDate(p.createdAt)}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-white font-semibold tabular-nums">
                          {p.amount !== null ? formatMoney(p.amount) : '—'}
                        </p>
                        <p className="text-[10px] text-zinc-500">{formatDate(p.createdAt)}</p>
                      </div>
                    </div>
                    {(p.color || p.imei) && (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1.5 border-t border-zinc-900 text-[11px]">
                        {p.color && (
                          <span className="text-zinc-300">
                            <span className="text-zinc-500">{t('কালার:', 'Color:')}</span> {p.color}
                          </span>
                        )}
                        {p.imei && (
                          <span className="text-zinc-200 font-mono">
                            <span className="text-zinc-500 font-sans">IMEI:</span> {p.imei}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'sales' && (
            <div className="space-y-3">
              {sales.length === 0 && accountingEntries.length === 0 ? (
                <div className="rounded-xl bg-black border border-zinc-800 p-8 text-center text-xs text-zinc-500">
                  {t('এখনো কোনো বিক্রি বা হিসাবের এন্ট্রি নেই।', 'No sales or accounting entries yet.')}
                </div>
              ) : (
                <>
                  {sales.map((s) => (
                    <div
                      key={s.id}
                      className="rounded-xl bg-black border border-zinc-800 px-4 py-3 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-white font-medium truncate">{s.title}</p>
                          <p className="text-zinc-500 text-[11px] truncate mt-0.5">{s.subtitle || 'Sale'}</p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-emerald-400 font-semibold tabular-nums">
                            {formatMoney(s.amount)}
                          </p>
                          <p className="text-[10px] text-zinc-500">{formatDate(s.createdAt)}</p>
                        </div>
                      </div>
                      {(s.color || s.imei) && (
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1.5 border-t border-zinc-900 text-[11px]">
                          {s.color && (
                            <span className="text-zinc-300">
                              <span className="text-zinc-500">{t('কালার:', 'Color:')}</span> {s.color}
                            </span>
                          )}
                          {s.imei && (
                            <span className="text-zinc-200 font-mono">
                              <span className="text-zinc-500 font-sans">IMEI:</span> {s.imei}
                            </span>
                          )}
                        </div>
                      )}
                      {s.soldItems && s.soldItems.length > 0 && (
                        <div className="pt-2 border-t border-zinc-900 space-y-1.5">
                          {s.soldItems.map((line) => (
                            <div
                              key={line.id}
                              className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px] bg-zinc-950 border border-zinc-800/80 rounded-lg px-2.5 py-1.5"
                            >
                              <div className="min-w-0 space-y-0.5">
                                <p className="text-zinc-100 font-medium truncate">
                                  {line.productName}
                                  {line.quantity !== null ? ` × ${line.quantity}` : ''}
                                </p>
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px]">
                                  <span className="text-zinc-300">
                                    <span className="text-zinc-500">{t('কালার:', 'Color:')}</span>{' '}
                                    {line.color || '—'}
                                  </span>
                                  <span className="text-zinc-200 font-mono">
                                    <span className="text-zinc-500 font-sans">IMEI:</span>{' '}
                                    {line.imei || '—'}
                                  </span>
                                </div>
                              </div>
                              {line.totalPrice !== null && (
                                <span className="text-zinc-200 font-mono tabular-nums shrink-0">
                                  {formatMoney(line.totalPrice)}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                  {accountingEntries.map((a) => (
                    <div
                      key={a.id}
                      className="rounded-xl bg-black border border-zinc-800 px-4 py-3 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-white font-medium truncate">{a.title}</p>
                          <p className="text-zinc-500 text-[11px] truncate mt-0.5">{a.subtitle}</p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-zinc-200 font-semibold tabular-nums">
                            {a.amount !== null ? formatMoney(a.amount) : '—'}
                          </p>
                          <p className="text-[10px] text-zinc-500">{formatDate(a.createdAt)}</p>
                        </div>
                      </div>
                      {(a.color || a.imei) && (
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1.5 border-t border-zinc-900 text-[11px]">
                          {a.color && (
                            <span className="text-zinc-300">
                              <span className="text-zinc-500">{t('কালার:', 'Color:')}</span> {a.color}
                            </span>
                          )}
                          {a.imei && (
                            <span className="text-zinc-200 font-mono">
                              <span className="text-zinc-500 font-sans">IMEI:</span> {a.imei}
                            </span>
                          )}
                        </div>
                      )}
                      {a.soldItems && a.soldItems.length > 0 && (
                        <div className="pt-2 border-t border-zinc-900 space-y-1.5">
                          {a.soldItems.map((line) => (
                            <div
                              key={line.id}
                              className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px] bg-zinc-950 border border-zinc-800/80 rounded-lg px-2.5 py-1.5"
                            >
                              <div className="min-w-0 space-y-0.5">
                                <p className="text-zinc-100 font-medium truncate">
                                  {line.productName}
                                  {line.quantity !== null ? ` × ${line.quantity}` : ''}
                                </p>
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px]">
                                  <span className="text-zinc-300">
                                    <span className="text-zinc-500">{t('কালার:', 'Color:')}</span>{' '}
                                    {line.color || '—'}
                                  </span>
                                  <span className="text-zinc-200 font-mono">
                                    <span className="text-zinc-500 font-sans">IMEI:</span>{' '}
                                    {line.imei || '—'}
                                  </span>
                                </div>
                              </div>
                              {line.totalPrice !== null && (
                                <span className="text-zinc-200 font-mono tabular-nums shrink-0">
                                  {formatMoney(line.totalPrice)}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </>
              )}
            </div>
          )}

          {activeTab === 'tables' && (
            <div className="rounded-xl bg-black border border-zinc-800 divide-y divide-zinc-900 overflow-hidden">
              {tables.length === 0 ? (
                <p className="p-6 text-center text-xs text-zinc-500">
                  {t('কোনো ডাটাবেজ টেবিল রেকর্ড পাওয়া যায়নি।', 'No table usage data available.')}
                </p>
              ) : (
                tables.map((tbl) => (
                  <div
                    key={tbl.tableName}
                    className="px-4 py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="text-white font-mono truncate">{tbl.tableName}</p>
                      <p className="text-[11px] text-zinc-500">
                        {tbl.rowCount} {t('টি রেকর্ড', 'row(s)')}
                      </p>
                    </div>
                    <span className="text-zinc-200 font-semibold tabular-nums shrink-0">
                      {formatBytes(tbl.bytes)}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 bg-black border-t border-zinc-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            {(user.accountStatus === 'pending' || user.accountStatus === 'recheck') && (
              <>
                <button
                  type="button"
                  onClick={() => onApprove(user)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {t('অ্যাপ্রুভ / একটিভ', 'Approve / Active')}
                </button>
                <button
                  type="button"
                  onClick={() => onRecheck(user)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 hover:border-zinc-500 text-zinc-200 text-xs font-medium transition-colors"
                >
                  <RefreshCcw className="w-3.5 h-3.5" />
                  {t('রিচেক', 'Recheck')}
                </button>
                <button
                  type="button"
                  onClick={() => onReject(user)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-950/60 border border-red-800/70 hover:bg-red-900/70 text-red-200 text-xs font-medium transition-colors"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  {t('বাতিল', 'Reject')}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => onManageSub(user)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 hover:border-zinc-500 text-zinc-200 text-xs font-medium transition-colors"
            >
              <CreditCard className="w-3.5 h-3.5" />
              {t('সাবস্ক্রিপশন', 'Subscription')}
            </button>
            <button
              type="button"
              onClick={() => onEdit(user)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 hover:border-zinc-500 text-zinc-200 text-xs font-medium transition-colors"
            >
              <Pencil className="w-3.5 h-3.5" />
              {t('এডিট', 'Edit')}
            </button>
            {onPasswordAction && (
              <button
                type="button"
                onClick={() => onPasswordAction(user)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 hover:border-zinc-500 text-zinc-200 text-xs font-medium transition-colors"
              >
                <KeyRound className="w-3.5 h-3.5" />
                {t('পাসওয়ার্ড রিসেট', 'Reset Password')}
              </button>
            )}
            <button
              type="button"
              onClick={() => onToggleBlock(user)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 hover:border-red-500 text-zinc-300 hover:text-red-200 text-xs font-medium transition-colors"
            >
              <Ban className="w-3.5 h-3.5" />
              {user.isBlocked ? t('আনব্লক', 'Unblock') : t('ব্লক', 'Block')}
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenFullPage(user);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-white transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            {t('সম্পূর্ণ পেজ', 'Full Page')}
          </button>
        </div>
      </div>
    </div>
  );
}
