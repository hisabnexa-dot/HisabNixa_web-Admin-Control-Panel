import { useState, type FormEvent } from 'react';
import { CheckCircle2, Download, KeyRound, Languages, Loader2, MonitorDown } from 'lucide-react';
import type { AdminPreferences, AppLanguage, SupabaseCredentials } from '../types/admin';
import { useLanguage } from '../lib/i18n';
import { getTopLevelInstallUrl, usePWAInstall } from '../hooks/usePWAInstall';

interface SettingsViewProps {
  preferences: AdminPreferences;
  credentials: SupabaseCredentials;
  adminEmail: string | null;
  isEnvConfigured?: boolean;
  envManagedAdmin?: boolean;
  onChangeCredentials?: (payload: {
    currentPassword: string;
    newEmail?: string;
    newPassword?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onSavePreferences: (next: AdminPreferences) => void;
  onOpenSchema: () => void;
  onDisconnect: () => void;
}

export function SettingsView({
  preferences,
  credentials,
  adminEmail,
  isEnvConfigured = false,
  envManagedAdmin = false,
  onChangeCredentials,
  onSavePreferences,
  onOpenSchema,
  onDisconnect,
}: SettingsViewProps) {
  const { language, setLanguage, t } = useLanguage();
  const { isInstalled, isInstallable, isInIframe, isInstalling, install } = usePWAInstall();
  const [installStatus, setInstallStatus] = useState<'idle' | 'installed' | 'unavailable'>('idle');
  const [draft, setDraft] = useState<AdminPreferences>({ ...preferences, language });
  const [savedBanner, setSavedBanner] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newEmail, setNewEmail] = useState(adminEmail || '');
  const [newPassword, setNewPassword] = useState('');
  const [credSaving, setCredSaving] = useState(false);
  const [credMsg, setCredMsg] = useState<{ text: string; type: 'ok' | 'err' } | null>(null);

  const handleInstallClick = async () => {
    setInstallStatus('idle');
    const result = await install();
    if (result === 'installed') {
      setInstallStatus('installed');
    } else if (result === 'unavailable') {
      setInstallStatus('unavailable');
    }
  };

  const handleCredSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!onChangeCredentials) return;
    setCredMsg(null);
    if (!currentPassword) {
      setCredMsg({
        text: t('বর্তমান পাসওয়ার্ড লিখুন।', 'Enter your current password.'),
        type: 'err',
      });
      return;
    }
    if (newPassword && newPassword.length < 6) {
      setCredMsg({
        text: t('নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।', 'New password must be at least 6 characters.'),
        type: 'err',
      });
      return;
    }
    setCredSaving(true);
    try {
      const res = await onChangeCredentials({
        currentPassword,
        newEmail: newEmail.trim().toLowerCase() || undefined,
        newPassword: newPassword || undefined,
      });
      if (res.ok) {
        setCurrentPassword('');
        setNewPassword('');
        setCredMsg({
          text: t('অ্যাডমিন লগইন তথ্য আপডেট হয়েছে।', 'Admin login credentials updated.'),
          type: 'ok',
        });
      } else {
        setCredMsg({
          text: res.error || t('তথ্য আপডেট করা যায়নি।', 'Unable to update credentials.'),
          type: 'err',
        });
      }
    } finally {
      setCredSaving(false);
    }
  };

  const handleLanguageChange = (nextLang: AppLanguage) => {
    setLanguage(nextLang);
    const updated = { ...draft, language: nextLang };
    setDraft(updated);
    onSavePreferences(updated);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSavePreferences({ ...draft, language });
    setSavedBanner(true);
    window.setTimeout(() => setSavedBanner(false), 2000);
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="font-display text-lg font-semibold text-white">
          {t('সেটিংস', 'Settings')}
        </h2>
        <p className="text-xs text-zinc-500 mt-1">
          {t('ভাষা, ট্রায়াল, অনুমোদন ও নোটিফিকেশন কনফিগারেশন', 'Configure language, trials, approvals, and alerts')}
        </p>
      </div>

      {/* Desktop App / PWA Install Card */}
      <section className="floating-card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-4 min-w-0">
            <div className="w-14 h-14 rounded-2xl overflow-hidden bg-[#09090c] ring-1 ring-white/20 shrink-0 shadow-lg shadow-black/70">
              <img
                src="/logo-black.png"
                alt="Hisabnexa"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <MonitorDown className="w-4 h-4 text-zinc-300 shrink-0" />
                <h3 className="text-sm font-semibold text-white">
                  {t('ডেস্কটপ অ্যাপ হিসেবে ইনস্টল করুন', 'Install as Desktop App')}
                </h3>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                {t(
                  'একবার ইনস্টল করলে আলাদা ব্রাউজার খোলা ছাড়াই ডেস্কটপ আইকন থেকে সরাসরি অ্যাডমিন প্যানেল ওপেন হবে এবং লগআউট না করা পর্যন্ত লগইন সেশন চালু থাকবে।',
                  'Install once to launch directly from your desktop icon without opening a browser tab. Your session stays signed in until you explicitly sign out.'
                )}
              </p>
            </div>
          </div>

          <div className="shrink-0">
            {isInstalled || installStatus === 'installed' ? (
              <span className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-xs font-medium text-emerald-300 whitespace-nowrap">
                <CheckCircle2 className="w-4 h-4" />
                {t('ইনস্টল করা আছে', 'Installed')}
              </span>
            ) : isInIframe && !isInstallable ? (
              <a
                href={getTopLevelInstallUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white text-black hover:bg-zinc-200 transition-colors text-xs font-semibold whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                {t('ডেস্কটপে ইন্সটল করুন', 'Install on Desktop')}
              </a>
            ) : (
              <button
                type="button"
                disabled={isInstalling}
                onClick={() => void handleInstallClick()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white text-black hover:bg-zinc-200 transition-colors text-xs font-semibold whitespace-nowrap disabled:opacity-60"
              >
                {isInstalling ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                {isInstalling
                  ? t('ইনস্টল হচ্ছে...', 'Installing...')
                  : t('ডেস্কটপে ইন্সটল করুন', 'Install on Desktop')}
              </button>
            )}
          </div>
        </div>

        {installStatus === 'unavailable' && !isInstalled && (
          <p className="text-xs text-zinc-400">
            {t(
              'এই ব্রাউজারটি সরাসরি ইনস্টল সাপোর্ট করছে না বা অ্যাপটি আগেই ইনস্টল করা আছে।',
              'Direct install is not available in this browser, or the app is already installed.'
            )}
          </p>
        )}
      </section>

      {/* Prominent two-option Language selector */}
      <section className="floating-card p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Languages className="w-4 h-4 text-zinc-300" />
          <h3 className="text-sm font-semibold text-white">
            {t('ভাষা নির্বাচন', 'Language')}
          </h3>
        </div>
        <p className="text-xs text-zinc-500">
          {t(
            'পুরো ড্যাশবোর্ড কোন ভাষায় দেখতে চান তা নির্বাচন করুন।',
            'Choose the language displayed across the entire dashboard.'
          )}
        </p>
        <div className="grid grid-cols-2 gap-3 max-w-sm">
          <button
            type="button"
            onClick={() => handleLanguageChange('bn')}
            className={`px-4 py-3 rounded-lg text-sm font-medium border transition-colors ${
              language === 'bn'
                ? 'bg-white text-black border-white'
                : 'bg-black text-zinc-300 border-zinc-800 hover:border-zinc-500 hover:text-white'
            }`}
          >
            বাংলা
          </button>
          <button
            type="button"
            onClick={() => handleLanguageChange('en')}
            className={`px-4 py-3 rounded-lg text-sm font-medium border transition-colors ${
              language === 'en'
                ? 'bg-white text-black border-white'
                : 'bg-black text-zinc-300 border-zinc-800 hover:border-zinc-500 hover:text-white'
            }`}
          >
            English
          </button>
        </div>
      </section>

      <section className="floating-card p-6 space-y-5">
        <h3 className="text-sm font-semibold text-white">
          {t('অ্যাকাউন্ট ও সংযোগ', 'Account & Connection')}
        </h3>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <dt className="text-zinc-500">{t('অ্যাডমিন', 'Admin')}</dt>
            <dd className="text-white font-mono mt-1">{adminEmail || t('সক্রিয় সেশন', 'Active Session')}</dd>
          </div>
          <div>
            <dt className="text-zinc-500">Supabase URL</dt>
            <dd className="text-zinc-200 font-mono mt-1 break-all">{credentials.url}</dd>
          </div>
          <div>
            <dt className="text-zinc-500">{t('কনফিগারেশন সোর্স', 'Configuration Source')}</dt>
            <dd className="text-zinc-300 font-mono mt-1">
              {isEnvConfigured ? 'Secrets / .env' : t('ব্রাউজার সেশন', 'Browser Session')}
            </dd>
          </div>
        </dl>
        <div className="flex items-center gap-3 pt-1">
          <button
            type="button"
            onClick={onOpenSchema}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-zinc-700 text-zinc-200 hover:bg-zinc-900"
          >
            {t('ডাটাবেস স্কিমা', 'Database Schema')}
          </button>
          {!isEnvConfigured && (
            <button
              type="button"
              onClick={onDisconnect}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-zinc-600 text-white hover:bg-white hover:text-black transition-colors"
            >
              {t('ডিসকানেক্ট', 'Disconnect')}
            </button>
          )}
        </div>
      </section>

      {!envManagedAdmin && onChangeCredentials && (
        <form onSubmit={(e) => void handleCredSubmit(e)} className="floating-card p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-4 h-4 text-zinc-300" />
            <h3 className="text-sm font-semibold text-white">
              {t('অ্যাডমিন লগইন তথ্য পরিবর্তন', 'Change Admin Login')}
            </h3>
          </div>
          <p className="text-xs text-zinc-500">
            {t(
              'যেকোনো সময় অ্যাডমিন ইমেইল বা পাসওয়ার্ড পরিবর্তন করুন — কোনো OTP বা ইমেইল ভেরিফিকেশন লাগবে না।',
              'Update your admin email or password anytime — no OTP or email verification required.'
            )}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs text-zinc-300">
                {t('বর্তমান পাসওয়ার্ড', 'Current Password')}
              </label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete="current-password"
                className="w-full px-3 py-2 text-xs rounded-lg bg-black border border-zinc-800 text-white placeholder:text-zinc-600 focus:border-white focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs text-zinc-300">
                {t('নতুন ইমেইল', 'New Email')}
              </label>
              <input
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="admin@hisabnexa.local"
                className="w-full px-3 py-2 text-xs rounded-lg bg-black border border-zinc-800 text-white placeholder:text-zinc-600 focus:border-white focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs text-zinc-300">
                {t('নতুন পাসওয়ার্ড (ঐচ্ছিক)', 'New Password (optional)')}
              </label>
              <input
                type="password"
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete="new-password"
                className="w-full px-3 py-2 text-xs rounded-lg bg-black border border-zinc-800 text-white placeholder:text-zinc-600 focus:border-white focus:outline-none"
              />
            </div>
          </div>
          {credMsg && (
            <div
              className={`px-3.5 py-2.5 text-xs rounded-lg border ${
                credMsg.type === 'ok'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
              }`}
            >
              {credMsg.text}
            </div>
          )}
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={credSaving}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-zinc-600 text-white hover:bg-white hover:text-black transition-colors disabled:opacity-50"
            >
              {credSaving
                ? t('আপডেট হচ্ছে...', 'Updating...')
                : t('লগইন তথ্য আপডেট করুন', 'Update Login')}
            </button>
          </div>
        </form>
      )}

      <form onSubmit={(e) => handleSubmit(e)} className="space-y-6">
        <section className="floating-card p-6 space-y-5">
          <h3 className="text-sm font-semibold text-white">
            {t('ডিফল্ট প্ল্যান ও অনুমোদন', 'Default Plans & Approvals')}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs text-zinc-300">
                {t('ডিফল্ট ট্রায়াল (দিন)', 'Default Trial (days)')}
              </label>
              <input
                type="number"
                min={1}
                max={365}
                value={draft.defaultTrialDays}
                onChange={(e) =>
                  setDraft({ ...draft, defaultTrialDays: Math.max(1, Number(e.target.value) || 7) })
                }
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-black border border-zinc-800 text-white focus:border-white focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs text-zinc-300">
                {t('ডিফল্ট পেইড (দিন)', 'Default Paid Plan (days)')}
              </label>
              <input
                type="number"
                min={1}
                max={3650}
                value={draft.defaultSubscriptionDays}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    defaultSubscriptionDays: Math.max(1, Number(e.target.value) || 365),
                  })
                }
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-black border border-zinc-800 text-white focus:border-white focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs text-zinc-300">
                {t('মেয়াদ অ্যালার্ট (দিন)', 'Expiry Alert Window (days)')}
              </label>
              <input
                type="number"
                min={1}
                max={90}
                value={draft.expiringAlertDays}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    expiringAlertDays: Math.max(1, Number(e.target.value) || 7),
                  })
                }
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-black border border-zinc-800 text-white focus:border-white focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-3 pt-3 border-t border-zinc-800/80">
            <label className="flex items-center gap-3 text-xs text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.requireApprovalForNewUsers}
                onChange={(e) =>
                  setDraft({ ...draft, requireApprovalForNewUsers: e.target.checked })
                }
                className="accent-white w-4 h-4"
              />
              <span>{t('নতুন অ্যাকাউন্ট অনুমোদন বাধ্যতামূলক', 'Require approval for new accounts')}</span>
            </label>
            <label className="flex items-center gap-3 text-xs text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.notifyOnNewRegistration}
                onChange={(e) =>
                  setDraft({ ...draft, notifyOnNewRegistration: e.target.checked })
                }
                className="accent-white w-4 h-4"
              />
              <span>{t('নতুন রেজিস্ট্রেশনে নোটিফিকেশন', 'Notify on new registration')}</span>
            </label>
            <label className="flex items-center gap-3 text-xs text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.notifyOnExpiringSoon}
                onChange={(e) =>
                  setDraft({ ...draft, notifyOnExpiringSoon: e.target.checked })
                }
                className="accent-white w-4 h-4"
              />
              <span>{t('মেয়াদ শেষ হওয়ার আগে অ্যালার্ট', 'Alert before plan expiration')}</span>
            </label>
            <label className="flex items-center gap-3 text-xs text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.notifyOnBlockedUser}
                onChange={(e) =>
                  setDraft({ ...draft, notifyOnBlockedUser: e.target.checked })
                }
                className="accent-white w-4 h-4"
              />
              <span>{t('ইউজার ব্লক করলে অ্যালার্ট', 'Alert when a user is blocked')}</span>
            </label>
          </div>
        </section>

        <section className="floating-card p-6 space-y-4">
          <h3 className="text-sm font-semibold text-white">
            {t('Edge Function নাম', 'Edge Function Names')}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs text-zinc-400">
                {t('পাসওয়ার্ড পরিবর্তন', 'Set Password')}
              </label>
              <input
                type="text"
                value={draft.edgeFunctionSetPassword}
                onChange={(e) =>
                  setDraft({ ...draft, edgeFunctionSetPassword: e.target.value })
                }
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-black border border-zinc-800 text-white focus:border-white focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs text-zinc-400">
                {t('পাসওয়ার্ড রিসেট', 'Reset Password')}
              </label>
              <input
                type="text"
                value={draft.edgeFunctionResetPassword}
                onChange={(e) =>
                  setDraft({ ...draft, edgeFunctionResetPassword: e.target.value })
                }
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-black border border-zinc-800 text-white focus:border-white focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs text-zinc-400">
                {t('ব্লক / ব্যান', 'Block / Ban')}
              </label>
              <input
                type="text"
                value={draft.edgeFunctionBlockUser}
                onChange={(e) =>
                  setDraft({ ...draft, edgeFunctionBlockUser: e.target.value })
                }
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-black border border-zinc-800 text-white focus:border-white focus:outline-none"
              />
            </div>
          </div>
        </section>

        <div className="flex items-center justify-between gap-4">
          <span className="text-xs text-zinc-400">
            {savedBanner ? t('সেভ হয়েছে ✓', 'Saved ✓') : ''}
          </span>
          <button
            type="submit"
            className="px-5 py-2.5 text-xs font-medium rounded-lg bg-white text-black hover:bg-zinc-200 transition-colors"
          >
            {t('সেভ করুন', 'Save Changes')}
          </button>
        </div>
      </form>
    </div>
  );
}
