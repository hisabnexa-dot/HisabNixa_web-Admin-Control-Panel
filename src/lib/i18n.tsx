import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { AppLanguage } from '../types/admin';

const LANGUAGE_STORAGE_KEY = 'hisabnexa_language_v1';

interface LanguageContextValue {
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => void;
  t: (bn: string, en: string) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  language: 'bn',
  setLanguage: () => {},
  t: (bn) => bn,
});

export function getInitialLanguage(): AppLanguage {
  try {
    const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (saved === 'en' || saved === 'bn') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'bn';
}

export function LanguageProvider({
  initialLanguage,
  children,
}: {
  initialLanguage?: AppLanguage;
  children: ReactNode;
}) {
  const [language, setLanguageState] = useState<AppLanguage>(
    () => initialLanguage || getInitialLanguage()
  );

  const setLanguage = useCallback((lang: AppLanguage) => {
    setLanguageState(lang);
    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const t = useCallback(
    (bn: string, en: string) => (language === 'bn' ? bn : en),
    [language]
  );

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
