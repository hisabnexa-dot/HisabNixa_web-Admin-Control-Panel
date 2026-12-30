import type { AccountStatus, SubscriptionStatus } from '../types/admin';
import { useLanguage } from '../lib/i18n';

interface StatusTagProps {
  status: AccountStatus | SubscriptionStatus | string;
}

const LABELS: Record<string, { bn: string; en: string; className: string; dot: string }> = {
  approved: {
    bn: 'অ্যাপ্রুভ',
    en: 'Approved',
    className: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
    dot: 'bg-sky-400',
  },
  active: {
    bn: 'অ্যাক্টিভ',
    en: 'Active',
    className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
    dot: 'bg-emerald-400',
  },
  paid: {
    bn: 'পেইড',
    en: 'Paid',
    className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
    dot: 'bg-emerald-400',
  },
  pending: {
    bn: 'পেন্ডিং',
    en: 'Pending',
    className: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    dot: 'bg-amber-400',
  },
  recheck: {
    bn: 'রিচেক',
    en: 'Recheck',
    className: 'bg-violet-500/15 text-violet-300 border-violet-500/40',
    dot: 'bg-violet-400',
  },
  trial: {
    bn: 'ট্রায়াল',
    en: 'Trial',
    className: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40',
    dot: 'bg-cyan-400',
  },
  expiring: {
    bn: 'শেষ হচ্ছে',
    en: 'Expiring',
    className: 'bg-amber-500/10 text-amber-200 border-amber-400/40 border-dashed',
    dot: 'bg-amber-300',
  },
  expired: {
    bn: 'মেয়াদ শেষ',
    en: 'Expired',
    className: 'bg-zinc-900 text-zinc-400 border-zinc-700',
    dot: 'bg-zinc-500',
  },
  rejected: {
    bn: 'রিজেক্ট',
    en: 'Rejected',
    className: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
    dot: 'bg-rose-400',
  },
  blocked: {
    bn: 'ব্লকড',
    en: 'Blocked',
    className: 'bg-red-500/15 text-red-300 border-red-500/40',
    dot: 'bg-red-400',
  },
  suspended: {
    bn: 'স্থগিত',
    en: 'Suspended',
    className: 'bg-orange-500/15 text-orange-300 border-orange-500/40',
    dot: 'bg-orange-400',
  },
  deactivated: {
    bn: 'নিষ্ক্রিয়',
    en: 'Inactive',
    className: 'bg-zinc-900 text-zinc-400 border-zinc-700',
    dot: 'bg-zinc-500',
  },
  cancelled: {
    bn: 'ক্যান্সেলড',
    en: 'Cancelled',
    className: 'bg-orange-500/15 text-orange-300 border-orange-500/40',
    dot: 'bg-orange-400',
  },
  none: {
    bn: 'নেই',
    en: 'None',
    className: 'bg-transparent text-zinc-500 border-zinc-800',
    dot: 'bg-zinc-600',
  },
  unknown: {
    bn: 'সেট নেই',
    en: 'Unset',
    className: 'bg-transparent text-zinc-500 border-zinc-800',
    dot: 'bg-zinc-600',
  },
};

export function StatusTag({ status }: StatusTagProps) {
  const { language } = useLanguage();
  const key = (status || 'unknown').toLowerCase();
  const cfg = LABELS[key] || {
    bn: status || 'সেট নেই',
    en: status || 'Unset',
    className: 'bg-zinc-900 text-zinc-300 border-zinc-700',
    dot: 'bg-zinc-400',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-medium border whitespace-nowrap shrink-0 rounded-md ${cfg.className}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${cfg.dot}`} aria-hidden="true" />
      <span>{language === 'bn' ? cfg.bn : cfg.en}</span>
    </span>
  );
}
