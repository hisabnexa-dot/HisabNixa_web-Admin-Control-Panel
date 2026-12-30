import { useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

// Keep deferred prompt at module level so it is preserved even if beforeinstallprompt
// fires on the Login/Dashboard screen before the user opens Settings.
let cachedDeferredPrompt: BeforeInstallPromptEvent | null = null;
let listenerInitialized = false;
const listeners = new Set<() => void>();

function notifyListeners() {
  for (const fn of listeners) fn();
}

export function initPWAInstallListener() {
  if (typeof window === 'undefined' || listenerInitialized) return;
  listenerInitialized = true;

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    cachedDeferredPrompt = e as BeforeInstallPromptEvent;
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    cachedDeferredPrompt = null;
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('install')) {
        url.searchParams.delete('install');
        window.history.replaceState({}, '', url.toString());
      }
    } catch {
      // ignore URL cleanup errors
    }
    notifyListeners();
  });
}

function detectInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function getTopLevelInstallUrl(): string {
  if (typeof window === 'undefined') return '/?install=1';
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('install', '1');
    return url.toString();
  } catch {
    return '/?install=1';
  }
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => cachedDeferredPrompt
  );
  const [isInstalled, setIsInstalled] = useState(false);
  const [isInIframe] = useState<boolean>(() => detectInIframe());
  const [isInstalling, setIsInstalling] = useState(false);

  useEffect(() => {
    initPWAInstallListener();

    const checkStandalone = () => {
      const standalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true;
      setIsInstalled(standalone);
    };

    checkStandalone();

    const sync = () => {
      setDeferredPrompt(cachedDeferredPrompt);
      checkStandalone();
    };
    listeners.add(sync);

    const media = window.matchMedia('(display-mode: standalone)');
    const onMediaChange = () => checkStandalone();
    media.addEventListener?.('change', onMediaChange);

    const onAppInstalled = () => {
      cachedDeferredPrompt = null;
      setDeferredPrompt(null);
      setIsInstalled(true);
    };
    window.addEventListener('appinstalled', onAppInstalled);

    return () => {
      listeners.delete(sync);
      media.removeEventListener?.('change', onMediaChange);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const waitForDeferredPrompt = (timeoutMs = 4000): Promise<BeforeInstallPromptEvent | null> => {
    if (cachedDeferredPrompt) return Promise.resolve(cachedDeferredPrompt);
    return new Promise((resolve) => {
      let settled = false;
      const done = (ev: BeforeInstallPromptEvent | null) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        listeners.delete(onUpdate);
        resolve(ev);
      };
      const onUpdate = () => {
        if (cachedDeferredPrompt) done(cachedDeferredPrompt);
      };
      listeners.add(onUpdate);
      const timer = window.setTimeout(() => done(cachedDeferredPrompt), timeoutMs);
    });
  };

  const install = async (): Promise<'installed' | 'dismissed' | 'unavailable'> => {
    setIsInstalling(true);
    try {
      const promptEvent =
        deferredPrompt || cachedDeferredPrompt || (await waitForDeferredPrompt(4000));
      if (!promptEvent) return 'unavailable';
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      if (outcome === 'accepted') {
        cachedDeferredPrompt = null;
        setDeferredPrompt(null);
        setIsInstalled(true);
        notifyListeners();
        return 'installed';
      }
      return 'dismissed';
    } catch {
      return 'unavailable';
    } finally {
      setIsInstalling(false);
    }
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isInIframe,
    isInstalling,
    install,
  };
}
