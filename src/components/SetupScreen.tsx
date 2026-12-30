import { useState, type FormEvent } from 'react';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import type { SupabaseCredentials } from '../types/admin';
import { validatePublishableKey, validateSupabaseUrl } from '../lib/supabaseService';
import { useLanguage } from '../lib/i18n';
import { HisabnexaLogo } from './HisabnexaLogo';

interface SetupScreenProps {
  initialCredentials?: SupabaseCredentials | null;
  onConnect: (creds: SupabaseCredentials) => Promise<void>;
  loading: boolean;
  error: string | null;
}

export function SetupScreen({ initialCredentials, onConnect, loading, error }: SetupScreenProps) {
  const { t } = useLanguage();
  const [url, setUrl] = useState(initialCredentials?.url || '');
  const [publishableKey, setPublishableKey] = useState(initialCredentials?.publishableKey || '');
  const [showKey, setShowKey] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    const urlCheck = validateSupabaseUrl(url);
    if (!urlCheck.ok || !urlCheck.normalized) {
      setLocalError(urlCheck.error || t('সঠিক Supabase URL দিন।', 'Enter a valid Supabase URL.'));
      return;
    }

    const keyCheck = validatePublishableKey(publishableKey);
    if (!keyCheck.ok || !keyCheck.cleaned) {
      setLocalError(keyCheck.error || t('সঠিক Publishable Key দিন।', 'Enter a valid Publishable Key.'));
      return;
    }

    await onConnect({
      url: urlCheck.normalized,
      publishableKey: keyCheck.cleaned,
    });
  };

  const displayError = localError || error;

  return (
    <div className="min-h-screen bg-[#050505] text-white flex flex-col">
      <header className="flex items-center justify-between gap-6 px-6 lg:px-12 py-5 border-b border-zinc-900 bg-black">
        <HisabnexaLogo size="sm" />
        <span className="text-xs text-zinc-500 whitespace-nowrap shrink-0">
          {t('সেটআপ', 'Setup')}
        </span>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-md floating-card p-8 sm:p-10 space-y-7">
          <div className="space-y-2 text-center">
            <div className="flex justify-center mb-4">
              <HisabnexaLogo size="lg" showSubtitle={false} />
            </div>
            <h1 className="font-display text-lg font-semibold text-white">
              {t('Supabase কানেক্ট করুন', 'Connect Supabase')}
            </h1>
            <p className="text-xs text-zinc-500">
              {t('স্বয়ংক্রিয়ভাবে আপনার ডাটাবেস যুক্ত হবে', 'Connects automatically to your existing database')}
            </p>
          </div>

          <div className="rounded-lg bg-black border border-zinc-800 px-4 py-3 text-[11px] font-mono text-zinc-400 space-y-1">
            <div className="text-zinc-500 font-sans text-[11px] mb-1.5">
              {t('অটো-কানেক্টের জন্য Secrets / .env-এ বসান:', 'For auto-connect, set in Secrets / .env:')}
            </div>
            <div className="text-zinc-200">VITE_SUPABASE_URL</div>
            <div className="text-zinc-200">VITE_SUPABASE_PUBLISHABLE_KEY</div>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="supabase-url" className="block text-xs font-medium text-zinc-100">
                {t('প্রজেক্ট URL', 'Project URL')}
              </label>
              <input
                id="supabase-url"
                type="url"
                required
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  if (localError) setLocalError(null);
                }}
                placeholder="https://your-project.supabase.co"
                autoComplete="off"
                spellCheck={false}
                className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg bg-black border border-zinc-800 text-white placeholder:text-zinc-600 focus:border-white focus:outline-none transition-colors"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="supabase-key" className="block text-xs font-medium text-zinc-100">
                {t('পাবলিশেবল কি', 'Publishable Key')}
              </label>
              <div className="relative">
                <input
                  id="supabase-key"
                  type={showKey ? 'text' : 'password'}
                  required
                  value={publishableKey}
                  onChange={(e) => {
                    setPublishableKey(e.target.value);
                    if (localError) setLocalError(null);
                  }}
                  placeholder="sb_publishable_..."
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full pl-3.5 pr-10 py-2.5 text-sm font-mono rounded-lg bg-black border border-zinc-800 text-white placeholder:text-zinc-600 focus:border-white focus:outline-none transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-500 hover:text-white"
                  aria-label={showKey ? 'Hide key' : 'Show key'}
                >
                  {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {displayError && (
              <div
                role="alert"
                className="px-4 py-3 text-xs leading-relaxed text-zinc-100 bg-zinc-900 border border-zinc-600 rounded-lg"
              >
                {displayError}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-medium rounded-lg bg-white text-black hover:bg-zinc-200 transition-colors disabled:opacity-50"
            >
              <span>{loading ? t('কানেক্ট হচ্ছে...', 'Connecting...') : t('কানেক্ট করুন', 'Connect')}</span>
              {!loading && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
