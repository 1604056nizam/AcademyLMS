'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  Language,
  TRANSLATIONS,
  TranslationKey,
  ROLE_LABELS_I18N,
  STATUS_LABELS_I18N,
  PERMISSION_METADATA_I18N,
} from '@/lib/i18n';
import type { UserRole, UserStatus } from '@/lib/types';

interface LanguageContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  toggleLang: () => void;
  t: (key: TranslationKey) => string;
  roleLabel: (role: UserRole) => string;
  statusLabel: (status: UserStatus) => string;
  permissionList: typeof PERMISSION_METADATA_I18N.bn;
}

const STORAGE_KEY = 'geq_academy_lang';

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  // Primary language defaults to Bangla ('bn')
  const [lang, setLangState] = useState<Language>('bn');

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === 'bn' || saved === 'en') {
        setLangState(saved);
      }
    } catch {
      // Ignore storage access issues
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === 'bn' ? 'en' : 'bn');
  }, [lang, setLang]);

  const t = useCallback((key: TranslationKey) => TRANSLATIONS[lang][key], [lang]);
  const roleLabel = useCallback((role: UserRole) => ROLE_LABELS_I18N[lang][role] || role, [lang]);
  const statusLabel = useCallback(
    (status: UserStatus) => STATUS_LABELS_I18N[lang][status] || status,
    [lang]
  );

  return (
    <LanguageContext.Provider
      value={{
        lang,
        setLang,
        toggleLang,
        t,
        roleLabel,
        statusLabel,
        permissionList: PERMISSION_METADATA_I18N[lang],
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used inside LanguageProvider');
  return ctx;
}
