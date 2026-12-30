import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Database,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type { SupabaseCredentials } from '../types/admin';
import type { ReconnectSummary } from './SchemaInspectorView';
import { useLanguage } from '../lib/i18n';
import { HisabnexaLogo } from './HisabnexaLogo';
import { DeviceOrbitShowcase } from './DeviceOrbitShowcase';

interface LoginScreenProps {
  credentials: SupabaseCredentials;
  tableCount: number;
  authInitialized: boolean;
  authStatusLoading: boolean;
  configuredAdminEmail: string | null;
  isEnvConfigured?: boolean;
  onLogin: (
    email: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onSetupAdmin: (
    name: string,
    email: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onReconnect: () => Promise<ReconnectSummary>;
  onOpenSchema: () => void;
  onDisconnect: () => void;
}

export function LoginScreen({
  credentials,
  tableCount,
  authInitialized,
  authStatusLoading,
  configuredAdminEmail,
  isEnvConfigured = false,
  onLogin,
  onSetupAdmin,
  onReconnect,
  onOpenSchema,
  onDisconnect,
}: LoginScreenProps) {
  const { t } = useLanguage();
  const mode: 'login' | 'setup' = authInitialized ? 'login' : 'setup';

  const [adminName, setAdminName] = useState('');
  const [email, setEmail] = useState(configuredAdminEmail || '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  // Sync email hint when server returns stored admin email
  useEffect(() => {
    if (configuredAdminEmail && !email) {
      setEmail(configuredAdminEmail);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configuredAdminEmail]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) {
      setError(t('ইমেইল অ্যাড্রেস লিখুন।', 'Please enter an email address.'));
      return;
    }

    if (mode === 'setup') {
      if (password.length < 6) {
        setError(
          t(
            'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।',
            'Password must be at least 6 characters long.'
          )
        );
        return;
      }
      if (password !== confirmPassword) {
        setError(
          t(
            'পাসওয়ার্ড ও কনফার্ম পাসওয়ার্ড মেলেনি।',
            'Password and confirm password do not match.'
          )
        );
        return;
      }

      setLoading(true);
      try {
        const result = await onSetupAdmin(adminName.trim() || 'Admin', trimmedEmail, password);
        if (!result.ok) {
          setError(
            result.error ||
              t('অ্যাডমিন অ্যাকাউন্ট তৈরি করা যায়নি।', 'Could not create admin account.')
          );
        }
      } finally {
        setLoading(false);
      }
      return;
    }

    setLoading(true);
    try {
      const result = await onLogin(trimmedEmail, password);
      if (!result.ok) {
        setError(result.error || t('ইমেইল বা পাসওয়ার্ড সঠিক নয়।', 'Invalid email or password.'));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleReconnectClick = async () => {
    setReconnecting(true);
    setError(null);
    try {
      const res = await onReconnect();
      if (res.ok) {
        setInfoMessage(
          t(
            `ডাটাবেজ অটো কানেক্ট সফল (${res.tablesFound} টি টেবিল পাওয়া গেছে)।`,
            `Database auto-connected (${res.tablesFound} table(s) found).`
          )
        );
      } else if (res.error) {
        setError(res.error);
      }
    } finally {
      setReconnecting(false);
    }
  };

  let hostLabel = credentials.url;
  try {
    hostLabel = new URL(credentials.url).hostname;
  } catch {
    hostLabel = credentials.url;
  }

  return (
    <div className="min-h-screen bg-[#030305] text-white flex flex-col relative overflow-x-clip">
      {/* DSLR bokeh black depth-of-field backdrop */}
      <div aria-hidden="true" className="fixed inset-0 pointer-events-none overflow-hidden bg-[#020203]">
        <div className="absolute -top-32 -left-24 w-[480px] h-[480px] rounded-full bg-zinc-600/20 blur-[130px]" />
        <div className="absolute top-[12%] right-[6%] w-[560px] h-[560px] rounded-full bg-zinc-500/18 blur-[150px]" />
        <div className="absolute bottom-[-12%] left-[28%] w-[520px] h-[520px] rounded-full bg-zinc-700/22 blur-[140px]" />
        <div className="absolute top-[22%] left-[38%] w-40 h-40 rounded-full bg-white/[0.06] blur-[40px]" />
        <div className="absolute top-[60%] right-[14%] w-52 h-52 rounded-full bg-zinc-400/[0.08] blur-[55px]" />
        <div className="absolute top-[14%] left-[56%] w-24 h-24 rounded-full bg-white/[0.07] blur-[28px]" />
        <div className="absolute bottom-[18%] left-[12%] w-32 h-32 rounded-full bg-zinc-300/[0.06] blur-[36px]" />
        <div className="absolute top-[42%] right-[36%] w-28 h-28 rounded-full bg-white/[0.045] blur-[32px]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_50%,rgba(255,255,255,0.05),transparent_56%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_38%,rgba(0,0,0,0.82)_100%)]" />
      </div>

      <header className="relative z-10 flex items-center justify-between gap-4 px-6 lg:px-12 py-4 border-b border-white/[0.07] bg-black/65 backdrop-blur-md">
        <HisabnexaLogo size="sm" />
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => void handleReconnectClick()}
            disabled={reconnecting}
            className="inline-flex items-center gap-1.5 text-xs text-emerald-400 hover:text-emerald-300 transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${reconnecting ? 'animate-spin' : ''}`} />
            <span>{reconnecting ? t('সিঙ্ক হচ্ছে...', 'Connecting...') : t('অটো কানেক্ট', 'Auto Connect')}</span>
          </button>
          <button
            type="button"
            onClick={onOpenSchema}
            className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white transition-colors whitespace-nowrap"
          >
            <Database className="w-3.5 h-3.5" />
            <span>{t('স্কিমা', 'Schema')}</span>
            <span className="text-zinc-600 font-mono tabular-nums">({tableCount})</span>
          </button>
          {!isEnvConfigured && (
            <button
              type="button"
              onClick={onDisconnect}
              className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('প্রজেক্ট পরিবর্তন', 'Switch Project')}</span>
            </button>
          )}
        </div>
      </header>

      <main className="relative z-10 flex-1 flex items-center justify-center px-4 sm:px-8 lg:px-14 py-8 lg:py-10">
        <div className="w-full max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* RIGHT (desktop): Login / First-Time Admin Setup card */}
          <div className="lg:col-span-5 flex justify-center lg:justify-end order-1 lg:order-2">
            <div className="w-full max-w-md rounded-2xl bg-[#0a0a0d]/85 backdrop-blur-xl border border-white/[0.11] shadow-[0_24px_80px_rgba(0,0,0,0.85)] p-7 sm:p-9 space-y-6">
              <div className="space-y-2 text-center">
                <div className="flex justify-center mb-4">
                  <HisabnexaLogo size="lg" showSubtitle={false} />
                </div>
                <h1 className="font-display text-lg font-semibold text-white">
              {authStatusLoading
                ? t('যাচাই হচ্ছে...', 'Checking setup...')
                : mode === 'setup'
                ? t('প্রথম অ্যাডমিন সেটআপ', 'First-Time Admin Setup')
                : t('অ্যাডমিন লগইন', 'Admin Sign In')}
            </h1>
            <p className="text-xs text-zinc-500 font-mono">{hostLabel}</p>
          </div>

          {authStatusLoading ? (
            <div className="py-10 flex flex-col items-center gap-3 text-zinc-400 text-xs">
              <Loader2 className="w-5 h-5 animate-spin text-white" />
              <span>{t('অ্যাডমিন স্ট্যাটাস লোড হচ্ছে...', 'Loading admin status...')}</span>
            </div>
          ) : (
            <>
              {mode === 'setup' ? (
                <div className="flex items-start gap-2.5 px-3.5 py-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-[11px] leading-relaxed text-emerald-200">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    {t(
                      'প্রথমবার যেকোনো ইমেইল (ডামি হলেও চলবে) ও পাসওয়ার্ড দিয়ে অ্যাডমিন সেটআপ করুন — কোনো OTP বা ইমেইল ভেরিফিকেশন লাগবে না। সেটআপ শেষ হলে পরের বার শুধু এই ইমেইল ও পাসওয়ার্ড দিয়ে লগইন করবেন।',
                      'Set up your admin once with any email (even a dummy email) and password — no OTP or email verification needed. Next time you will sign in directly with these credentials.'
                    )}
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-400">
                  <Lock className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
                  <span>
                    {t(
                      'অ্যাডমিন অ্যাকাউন্ট সেটআপ করা আছে। ইমেইল ও পাসওয়ার্ড দিয়ে প্রবেশ করুন।',
                      'Admin account is already set up. Sign in with your email and password.'
                    )}
                  </span>
                </div>
              )}

              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
                {mode === 'setup' && (
                  <div className="space-y-1.5">
                    <label htmlFor="admin-name" className="block text-xs font-medium text-zinc-100">
                      {t('অ্যাডমিন নাম (ঐচ্ছিক)', 'Admin Name (optional)')}
                    </label>
                    <input
                      id="admin-name"
                      type="text"
                      value={adminName}
                      onChange={(e) => setAdminName(e.target.value)}
                      placeholder={t('যেমন: সৌরভ খান', 'e.g. Sourov Khan')}
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-black border border-zinc-800 text-white placeholder:text-zinc-600 focus:border-white focus:outline-none transition-colors"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="admin-email" className="block text-xs font-medium text-zinc-100">
                      {t('অ্যাডমিন ইমেইল', 'Admin Email')}
                    </label>
                    {email && (
                      <button
                        type="button"
                        onClick={() => {
                          setEmail('');
                          setPassword('');
                          setConfirmPassword('');
                          setError(null);
                          setInfoMessage(null);
                        }}
                        className="text-[11px] text-zinc-400 hover:text-white underline underline-offset-2"
                      >
                        {t('মুছে ফেলুন', 'Clear')}
                      </button>
                    )}
                  </div>
                  <input
                    id="admin-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@hisabnexa.local"
                    autoComplete="username"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-black border border-zinc-800 text-white placeholder:text-zinc-600 focus:border-white focus:outline-none transition-colors"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="admin-password" className="block text-xs font-medium text-zinc-100">
                    {mode === 'setup'
                      ? t('নতুন পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)', 'New Password (min 6 chars)')
                      : t('পাসওয়ার্ড', 'Password')}
                  </label>
                  <div className="relative">
                    <input
                      id="admin-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={mode === 'setup' ? 6 : undefined}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      autoComplete={mode === 'setup' ? 'new-password' : 'current-password'}
                      className="w-full pl-3.5 pr-10 py-2.5 text-sm rounded-lg bg-black border border-zinc-800 text-white placeholder:text-zinc-600 focus:border-white focus:outline-none transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-500 hover:text-white"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {mode === 'setup' && (
                  <div className="space-y-1.5">
                    <label htmlFor="admin-confirm-password" className="block text-xs font-medium text-zinc-100">
                      {t('কনফার্ম পাসওয়ার্ড', 'Confirm Password')}
                    </label>
                    <input
                      id="admin-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      autoComplete="new-password"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-black border border-zinc-800 text-white placeholder:text-zinc-600 focus:border-white focus:outline-none transition-colors"
                    />
                  </div>
                )}

                {infoMessage && (
                  <div
                    role="status"
                    className="px-4 py-3 text-xs leading-relaxed text-emerald-200 bg-emerald-500/10 border border-emerald-500/30 rounded-lg"
                  >
                    {infoMessage}
                  </div>
                )}

                {error && (
                  <div
                    role="alert"
                    className="px-4 py-3 text-xs leading-relaxed text-rose-200 bg-rose-500/10 border border-rose-500/30 rounded-lg"
                  >
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-medium rounded-lg bg-white text-black hover:bg-zinc-200 transition-colors disabled:opacity-50"
                >
                  <span>
                    {loading
                      ? mode === 'setup'
                        ? t('সেটআপ হচ্ছে...', 'Setting up...')
                        : t('যাচাই হচ্ছে...', 'Signing in...')
                      : mode === 'setup'
                      ? t('অ্যাডমিন সেভ ও প্রবেশ করুন', 'Save Admin & Enter Panel')
                      : t('প্রবেশ করুন', 'Sign In')}
                  </span>
                  {!loading && <ArrowRight className="w-4 h-4" />}
                </button>
              </form>
            </>
          )}
            </div>
          </div>

          {/* LEFT (desktop): HisabNexa 6-device orbit visual in DSLR bokeh black */}
          <div className="lg:col-span-7 flex flex-col items-center justify-center order-2 lg:order-1 px-2 sm:px-6">
            <DeviceOrbitShowcase />
            <p className="mt-5 text-xs text-zinc-500 text-center max-w-md leading-relaxed">
              {t(
                'মোবাইল, ল্যাপটপ, কম্পিউটার, ট্যাবলেটসহ সব ডিভাইস থেকে হিসাব নিকাশ অ্যাডমিন প্যানেল নিয়ন্ত্রণ করুন।',
                'Manage your Hisabnexa Admin Panel seamlessly across mobile, laptop, desktop, tablet, and more.'
              )}
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
