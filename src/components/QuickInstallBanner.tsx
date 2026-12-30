import { useEffect, useState } from 'react';
import { CheckCircle2, Download, Loader2, X } from 'lucide-react';
import { useLanguage } from '../lib/i18n';
import { usePWAInstall } from '../hooks/usePWAInstall';

// Appears only when opened directly via ?install=1 (e.g. launching out of an iframe)
// so clicking a single button immediately triggers native desktop installation.
export function QuickInstallBanner() {
  const { t } = useLanguage();
  const { isInstalled, isInstallable, isInstalling, isInIframe, install } = usePWAInstall();
  const [visible, setVisible] = useState(false);
  const [status, setStatus] = useState<'idle' | 'installed' | 'unavailable'>('idle');

  useEffect(() => {
    if (typeof window === 'undefined' || isInIframe) return;
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('install') === '1') {
        setVisible(true);
      }
    } catch {
      // ignore
    }
  }, [isInIframe]);

  useEffect(() => {
    if ((isInstalled || status === 'installed') && visible) {
      const timer = window.setTimeout(() => setVisible(false), 1800);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [isInstalled, status, visible]);

  if (!visible || isInIframe) return null;

  const handleClose = () => {
    setVisible(false);
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('install');
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore
    }
  };

  const handleInstall = async () => {
    setStatus('idle');
    const result = await install();
    if (result === 'installed') {
      setStatus('installed');
    } else if (result === 'unavailable') {
      setStatus('unavailable');
    }
  };

  return (
    <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[120] w-[calc(100%-2rem)] max-w-sm rounded-2xl bg-[#0a0a0d]/95 backdrop-blur-xl border border-white/20 shadow-[0_20px_60px_rgba(0,0,0,0.9)] px-4 py-3 space-y-2">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl overflow-hidden bg-[#09090c] ring-1 ring-white/20 shrink-0">
            <img src="/logo-black.png" alt="Hisabnexa" className="w-full h-full object-contain" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">Hisabnexa Admin</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isInstalled || status === 'installed' ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-xs font-semibold text-emerald-300">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {t('ইনস্টল সম্পন্ন', 'Installed')}
            </span>
          ) : (
            <button
              type="button"
              disabled={isInstalling}
              onClick={() => void handleInstall()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white text-black hover:bg-zinc-200 transition-colors text-xs font-semibold disabled:opacity-60 whitespace-nowrap"
            >
              {isInstalling ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>
                {isInstalling
                  ? t('ইনস্টল হচ্ছে...', 'Installing...')
                  : isInstallable
                  ? t('ইন্সটল করুন', 'Install Now')
                  : t('ডেস্কটপে ইন্সটল করুন', 'Install')}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-lg text-zinc-500 hover:text-white transition-colors"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {status === 'unavailable' && !isInstalled && (
        <p className="text-[11px] text-amber-300 leading-snug">
          {t(
            'অ্যাড্রেস বারের ডানদিকের ইনস্টল আইকনে ক্লিক করুন (অথবা অ্যাপটি আগেই ইনস্টল আছে)।',
            'Click the Install icon in the address bar (or the app is already installed).'
          )}
        </p>
      )}
    </div>
  );
}
