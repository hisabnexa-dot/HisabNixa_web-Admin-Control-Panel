import { useState, type FormEvent } from 'react';
import { Check, Copy, X } from 'lucide-react';
import type { AdminPreferences, NormalizedUser } from '../types/admin';
import { useLanguage } from '../lib/i18n';

interface ApproveModalProps {
  user: NormalizedUser | null;
  preferences: AdminPreferences;
  onClose: () => void;
  onSubmit: (
    user: NormalizedUser,
    options: { mode: 'trial' | 'paid' | 'none'; durationDays: number; planLabel: string; paymentStatus: string }
  ) => Promise<boolean | void>;
}

const TRIAL_PRESETS = [
  { bn: '৩ দিন', en: '3 days', days: 3, plan: '3 Days Trial' },
  { bn: '৭ দিন', en: '7 days', days: 7, plan: '7 Days Trial' },
  { bn: '১ মাস', en: '1 month', days: 30, plan: '1 Month Trial' },
  { bn: '২ মাস', en: '2 months', days: 60, plan: '2 Months Trial' },
  { bn: '১ বছর', en: '1 year', days: 365, plan: '1 Year Trial' },
];

const SUB_PRESETS = [
  { bn: '৩ দিন', en: '3 days', days: 3, plan: '3 Days' },
  { bn: '৭ দিন', en: '7 days', days: 7, plan: '7 Days' },
  { bn: '১ মাস', en: '1 month', days: 30, plan: '1 Month' },
  { bn: '২ মাস', en: '2 months', days: 60, plan: '2 Months' },
  { bn: '১ বছর', en: '1 year', days: 365, plan: '1 Year' },
];

export function ApproveUserModal({ user, preferences, onClose, onSubmit }: ApproveModalProps) {
  const { language, t } = useLanguage();
  const [mode, setMode] = useState<'trial' | 'paid' | 'none'>('trial');
  const [trialDays, setTrialDays] = useState(preferences.defaultTrialDays || 7);
  const [subDays, setSubDays] = useState(preferences.defaultSubscriptionDays || 365);
  const [customDays, setCustomDays] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('paid');
  const [busy, setBusy] = useState(false);

  if (!user) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const parsedCustom = Number(customDays);
      const effectiveDays =
        customDays && Number.isFinite(parsedCustom) && parsedCustom > 0
          ? Math.round(parsedCustom)
          : mode === 'trial'
          ? trialDays
          : subDays;

      const planLabel =
        mode === 'trial'
          ? `${effectiveDays} Days Trial`
          : mode === 'paid'
          ? SUB_PRESETS.find((p) => p.days === effectiveDays)?.plan || `${effectiveDays} Days Plan`
          : 'Approved';

      const ok = await onSubmit(user, {
        mode,
        durationDays: effectiveDays,
        planLabel,
        paymentStatus: mode === 'trial' ? 'trial' : paymentStatus,
      });
      if (ok !== false) {
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4" role="dialog" aria-modal="true">
      <form onSubmit={(e) => void handleSubmit(e)} className="w-full max-w-lg floating-card overflow-hidden border-zinc-700">
        <div className="flex items-start justify-between px-6 py-5 border-b border-zinc-800">
          <div>
            <h3 className="text-base font-semibold text-white">{t('অ্যাকাউন্ট অনুমোদন', 'Approve Account')}</h3>
            <p className="text-xs text-zinc-500 mt-0.5">{user.name}</p>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-zinc-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-5">
          <div className="rounded-lg bg-black border border-zinc-800 p-3.5 grid grid-cols-2 gap-3 text-xs">
            <div>
              <p className="text-zinc-500">{t('নাম', 'Name')}</p>
              <p className="text-white font-medium mt-0.5 truncate">{user.name}</p>
            </div>
            <div>
              <p className="text-zinc-500">{t('দোকানের নাম', 'Shop Name')}</p>
              <p className="text-white font-medium mt-0.5 truncate">{user.shopName || '—'}</p>
            </div>
            <div>
              <p className="text-zinc-500">{t('ফোন', 'Phone')}</p>
              <p className="text-zinc-200 font-mono mt-0.5 truncate">{user.phone || '—'}</p>
            </div>
            <div>
              <p className="text-zinc-500">{t('ইমেইল', 'Email')}</p>
              <p className="text-zinc-200 font-mono mt-0.5 truncate">{user.email || '—'}</p>
            </div>
          </div>
          <div className="grid grid-cols-3 rounded-lg border border-zinc-800 overflow-hidden divide-x divide-zinc-800">
            {(
              [
                ['trial', t('ট্রায়াল', 'Trial')],
                ['paid', t('পেইড প্ল্যান', 'Paid Plan')],
                ['none', t('শুধু অনুমোদন', 'Approve Only')],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => {
                  setMode(value);
                  setCustomDays('');
                }}
                className={`py-2.5 text-xs font-medium transition-colors ${
                  mode === value ? 'bg-white text-black' : 'bg-black text-zinc-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {mode === 'trial' && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {TRIAL_PRESETS.map((preset) => (
                  <button
                    key={preset.days}
                    type="button"
                    onClick={() => {
                      setTrialDays(preset.days);
                      setCustomDays('');
                    }}
                    className={`py-2 rounded-lg text-xs font-medium border transition-colors ${
                      !customDays && trialDays === preset.days
                        ? 'bg-white text-black border-white'
                        : 'bg-black text-zinc-300 border-zinc-800 hover:border-zinc-500'
                    }`}
                  >
                    {language === 'bn' ? preset.bn : preset.en}
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={1}
                max={3650}
                value={customDays}
                onChange={(e) => setCustomDays(e.target.value)}
                placeholder={t('কাস্টম দিন', 'Custom days')}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-black border border-zinc-800 text-white placeholder:text-zinc-600 focus:border-white focus:outline-none"
              />
            </div>
          )}

          {mode === 'paid' && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {SUB_PRESETS.map((preset) => (
                  <button
                    key={preset.days}
                    type="button"
                    onClick={() => {
                      setSubDays(preset.days);
                      setCustomDays('');
                    }}
                    className={`py-2 rounded-lg text-xs font-medium border transition-colors ${
                      !customDays && subDays === preset.days
                        ? 'bg-white text-black border-white'
                        : 'bg-black text-zinc-300 border-zinc-800 hover:border-zinc-500'
                    }`}
                  >
                    {language === 'bn' ? preset.bn : preset.en}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="number"
                  min={1}
                  max={3650}
                  value={customDays}
                  onChange={(e) => setCustomDays(e.target.value)}
                  placeholder={t('কাস্টম দিন', 'Custom days')}
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-black border border-zinc-800 text-white placeholder:text-zinc-600 focus:border-white focus:outline-none"
                />
                <select
                  value={paymentStatus}
                  onChange={(e) => setPaymentStatus(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-black border border-zinc-800 text-white focus:border-white focus:outline-none"
                >
                  <option value="paid">{t('পেইড', 'Paid')}</option>
                  <option value="pending">{t('পেন্ডিং', 'Pending')}</option>
                  <option value="manual">{t('ম্যানুয়াল', 'Manual')}</option>
                </select>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 px-6 py-4 bg-zinc-950 border-t border-zinc-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-zinc-700 text-zinc-300 hover:bg-zinc-900"
          >
            {t('বাতিল', 'Cancel')}
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-white text-black hover:bg-zinc-200 disabled:opacity-50"
          >
            {busy ? t('চলছে...', 'Processing...') : t('অনুমোদন করুন', 'Confirm Approval')}
          </button>
        </div>
      </form>
    </div>
  );
}

interface EditUserModalProps {
  user: NormalizedUser | null;
  onClose: () => void;
  onSubmit: (
    user: NormalizedUser,
    updates: { name: string; shopName: string; phone: string; email: string }
  ) => Promise<void>;
}

export function EditUserModal({ user, onClose, onSubmit }: EditUserModalProps) {
  const { t } = useLanguage();
  const [name, setName] = useState(user?.name || '');
  const [shopName, setShopName] = useState(user?.shopName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [email, setEmail] = useState(user?.email || '');
  const [busy, setBusy] = useState(false);

  if (!user) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onSubmit(user, {
        name: name.trim(),
        shopName: shopName.trim(),
        phone: phone.trim(),
        email: email.trim(),
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4" role="dialog" aria-modal="true">
      <form onSubmit={(e) => void handleSubmit(e)} className="w-full max-w-md floating-card overflow-hidden border-zinc-700">
        <div className="flex items-start justify-between px-6 py-5 border-b border-zinc-800">
          <div>
            <h3 className="text-base font-semibold text-white">{t('তথ্য সম্পাদনা', 'Edit User')}</h3>
            <p className="text-xs font-mono text-zinc-500 mt-0.5">{user.id}</p>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-zinc-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-6 py-5 space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs text-zinc-300">{t('নাম', 'Name')}</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-black border border-zinc-800 text-white focus:border-white focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs text-zinc-300">{t('দোকানের নাম', 'Shop Name')}</label>
            <input
              type="text"
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              placeholder={t('দোকান বা ব্যবসার নাম', 'Shop or business name')}
              className="w-full px-3 py-2 text-sm rounded-lg bg-black border border-zinc-800 text-white placeholder:text-zinc-600 focus:border-white focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs text-zinc-300">{t('ফোন', 'Phone')}</label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-black border border-zinc-800 text-white focus:border-white focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs text-zinc-300">{t('ইমেইল', 'Email')}</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-black border border-zinc-800 text-white focus:border-white focus:outline-none"
            />
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 px-6 py-4 bg-zinc-950 border-t border-zinc-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-zinc-700 text-zinc-300 hover:bg-zinc-900"
          >
            {t('বাতিল', 'Cancel')}
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-white text-black hover:bg-zinc-200 disabled:opacity-50"
          >
            {busy ? t('সেভ হচ্ছে...', 'Saving...') : t('সেভ করুন', 'Save Changes')}
          </button>
        </div>
      </form>
    </div>
  );
}

interface SubscriptionModalProps {
  user: NormalizedUser | null;
  onClose: () => void;
  onSubmit: (
    user: NormalizedUser,
    options: { planType: string; status: string; durationDays: number; paymentStatus: string }
  ) => Promise<void>;
}

export function ManageSubscriptionModal({ user, onClose, onSubmit }: SubscriptionModalProps) {
  const { language, t } = useLanguage();
  const [planType, setPlanType] = useState(user?.subscription?.planType || '1 Year');
  const [status, setStatus] = useState<'active' | 'trial' | 'suspended' | 'cancelled'>(
    user?.subscription?.isTrial ? 'trial' : 'active'
  );
  const [durationDays, setDurationDays] = useState(365);
  const [paymentStatus, setPaymentStatus] = useState(user?.subscription?.paymentStatus || 'paid');
  const [busy, setBusy] = useState(false);

  if (!user) return null;

  const presets = [
    { bn: '৩ দিন', en: '3 Days', days: 3, plan: '3 Days', st: 'trial' as const },
    { bn: '৭ দিন', en: '7 Days', days: 7, plan: '7 Days', st: 'trial' as const },
    { bn: '১ মাস', en: '1 Month', days: 30, plan: '1 Month', st: 'active' as const },
    { bn: '২ মাস', en: '2 Months', days: 60, plan: '2 Months', st: 'active' as const },
    { bn: '১ বছর', en: '1 Year', days: 365, plan: '1 Year', st: 'active' as const },
  ];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onSubmit(user, {
        planType,
        status,
        durationDays: Math.max(1, Math.round(durationDays)),
        paymentStatus,
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4" role="dialog" aria-modal="true">
      <form onSubmit={(e) => void handleSubmit(e)} className="w-full max-w-lg floating-card overflow-hidden border-zinc-700">
        <div className="flex items-start justify-between px-6 py-5 border-b border-zinc-800">
          <div>
            <h3 className="text-base font-semibold text-white">{t('সাবস্ক্রিপশন পরিবর্তন', 'Manage Subscription')}</h3>
            <p className="text-xs text-zinc-500 mt-0.5">{user.name}</p>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-zinc-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-6 py-5 space-y-5">
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
            {presets.map((p) => (
              <button
                key={p.plan}
                type="button"
                onClick={() => {
                  setDurationDays(p.days);
                  setPlanType(p.plan);
                  setStatus(p.st);
                }}
                className={`py-2 rounded-lg text-xs font-medium border transition-colors ${
                  planType === p.plan && durationDays === p.days
                    ? 'bg-white text-black border-white'
                    : 'bg-black text-zinc-300 border-zinc-800 hover:border-zinc-500'
                }`}
              >
                {language === 'bn' ? p.bn : p.en}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="block text-xs text-zinc-300">{t('প্ল্যানের নাম', 'Plan Name')}</label>
              <input
                type="text"
                value={planType}
                onChange={(e) => setPlanType(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-black border border-zinc-800 text-white focus:border-white focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs text-zinc-300">{t('দিন', 'Duration (days)')}</label>
              <input
                type="number"
                min={1}
                max={3650}
                value={durationDays}
                onChange={(e) => setDurationDays(Number(e.target.value) || 30)}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-black border border-zinc-800 text-white focus:border-white focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs text-zinc-300">{t('স্ট্যাটাস', 'Status')}</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as typeof status)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-black border border-zinc-800 text-white focus:border-white focus:outline-none"
              >
                <option value="active">{t('সক্রিয়', 'Active')}</option>
                <option value="trial">{t('ট্রায়াল', 'Trial')}</option>
                <option value="suspended">{t('স্থগিত', 'Suspended')}</option>
                <option value="cancelled">{t('বাতিলকৃত', 'Cancelled')}</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-xs text-zinc-300">{t('পেমেন্ট', 'Payment Status')}</label>
              <select
                value={paymentStatus}
                onChange={(e) => setPaymentStatus(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-black border border-zinc-800 text-white focus:border-white focus:outline-none"
              >
                <option value="paid">{t('পেইড', 'Paid')}</option>
                <option value="pending">{t('পেন্ডিং', 'Pending')}</option>
                <option value="trial">{t('ট্রায়াল', 'Trial')}</option>
                <option value="overdue">{t('বকেয়া', 'Overdue')}</option>
              </select>
            </div>
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 px-6 py-4 bg-zinc-950 border-t border-zinc-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-zinc-700 text-zinc-300 hover:bg-zinc-900"
          >
            {t('বাতিল', 'Cancel')}
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-white text-black hover:bg-zinc-200 disabled:opacity-50"
          >
            {busy ? t('আপডেট হচ্ছে...', 'Updating...') : t('সেভ করুন', 'Save Plan')}
          </button>
        </div>
      </form>
    </div>
  );
}

interface PasswordModalProps {
  user: NormalizedUser | null;
  onClose: () => void;
  onResetLink: (user: NormalizedUser) => Promise<{ ok?: boolean; actionLink?: string | null } | void>;
  onSetPassword: (user: NormalizedUser, newPassword: string) => Promise<boolean | void>;
}

export function PasswordActionModal({ user, onClose, onResetLink, onSetPassword }: PasswordModalProps) {
  const { t } = useLanguage();
  const [mode, setMode] = useState<'set' | 'reset'>('set');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [resetLink, setResetLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  if (!user) return null;

  const handleClose = () => {
    setNewPassword('');
    setResetLink(null);
    setCopied(false);
    setMode('set');
    onClose();
  };

  const handleCopyLink = async () => {
    if (!resetLink) return;
    try {
      await navigator.clipboard.writeText(resetLink);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === 'reset') {
        const res = await onResetLink(user);
        if (res && res.ok === false) return;
        if (res && res.actionLink) {
          setResetLink(res.actionLink);
          return;
        }
        handleClose();
      } else {
        const ok = await onSetPassword(user, newPassword);
        if (ok === false) return;
        handleClose();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4" role="dialog" aria-modal="true">
      <form onSubmit={(e) => void handleSubmit(e)} className="w-full max-w-md floating-card overflow-hidden border-zinc-700">
        <div className="flex items-start justify-between px-6 py-5 border-b border-zinc-800">
          <div>
            <h3 className="text-base font-semibold text-white">{t('পাসওয়ার্ড পরিবর্তন / রিসেট', 'Reset / Set Password')}</h3>
            <p className="text-xs text-zinc-500 mt-0.5">{user.name}</p>
          </div>
          <button type="button" onClick={handleClose} className="p-1 text-zinc-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-6 py-5 space-y-4">
          <p className="text-[11px] leading-relaxed text-zinc-400 bg-black border border-zinc-800 rounded-lg px-3.5 py-2.5">
            {t(
              'নিরাপত্তার কারণে ইউজারের আগের পাসওয়ার্ড দেখা যায় না। এখান থেকে সরাসরি নতুন পাসওয়ার্ড সেট করুন অথবা রিসেট লিংক তৈরি করুন।',
              'For security, existing passwords are encrypted and never visible. Set a new password directly or generate a reset link.'
            )}
          </p>
          <div className="grid grid-cols-2 rounded-lg border border-zinc-800 overflow-hidden divide-x divide-zinc-800">
            <button
              type="button"
              onClick={() => {
                setMode('set');
                setResetLink(null);
              }}
              className={`py-2 text-xs font-medium ${
                mode === 'set' ? 'bg-white text-black' : 'bg-black text-zinc-400'
              }`}
            >
              {t('নতুন পাসওয়ার্ড', 'Set Password')}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('reset');
                setResetLink(null);
              }}
              className={`py-2 text-xs font-medium ${
                mode === 'reset' ? 'bg-white text-black' : 'bg-black text-zinc-400'
              }`}
            >
              {t('রিসেট লিংক', 'Reset Link')}
            </button>
          </div>

          {mode === 'reset' ? (
            <div className="space-y-3">
              <p className="text-xs leading-relaxed text-zinc-400">
                <span className="font-mono text-white">{user.email || t('এই অ্যাকাউন্টের জন্য', 'This account')}</span>{' '}
                {t('পাসওয়ার্ড রিসেট লিংক তৈরি করা হবে।', 'will get a password reset recovery link.')}
              </p>
              {resetLink && (
                <div className="rounded-lg bg-black border border-emerald-500/50 p-3 space-y-2">
                  <p className="text-[11px] font-medium text-emerald-400">
                    {t('রিসেট লিংক তৈরি হয়েছে — কপি করে ইউজারকে দিন:', 'Reset link generated — copy and share with user:')}
                  </p>
                  <div className="flex items-start gap-2">
                    <p className="text-[11px] font-mono text-zinc-200 break-all flex-1 max-h-24 overflow-y-auto">
                      {resetLink}
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleCopyLink()}
                      className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-zinc-900 border border-zinc-700 text-[11px] text-white hover:bg-zinc-800"
                    >
                      {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      {copied ? t('কপিড', 'Copied') : t('কপি', 'Copy')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              <label className="block text-xs text-zinc-300">
                {t('নতুন পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)', 'New password (min 6 characters)')}
              </label>
              <input
                type="text"
                minLength={6}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                placeholder={t('নতুন পাসওয়ার্ড লিখুন', 'Enter new password')}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-black border border-zinc-800 text-white placeholder:text-zinc-600 focus:border-white focus:outline-none"
              />
            </div>
          )}
        </div>
        <div className="flex items-center justify-end gap-3 px-6 py-4 bg-zinc-950 border-t border-zinc-800">
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-zinc-700 text-zinc-300 hover:bg-zinc-900"
          >
            {resetLink ? t('বন্ধ করুন', 'Close') : t('বাতিল', 'Cancel')}
          </button>
          {!resetLink && (
            <button
              type="submit"
              disabled={busy || (mode === 'set' && newPassword.length < 6)}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-white text-black hover:bg-zinc-200 disabled:opacity-50"
            >
              {busy
                ? t('চলছে...', 'Processing...')
                : mode === 'reset'
                ? t('লিংক তৈরি করুন', 'Generate Link')
                : t('আপডেট করুন', 'Update Password')}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
