import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { tStatic } from '../i18n';
import { SUPPORTED_LANGUAGES, RTL_LANGUAGES } from '../i18n/appLanguages';
import { phoneLanguage } from '../i18n/phoneLanguage';
import { localDigits } from '../utils/digits';

export const APP_LANGUAGE_KEY = 'appLanguage';

// The phone's language if FeedWell speaks it, else English
export function detectDeviceLanguage() {
  const code = phoneLanguage();
  return SUPPORTED_LANGUAGES.includes(code) ? code : 'en';
}

const LanguageContext = createContext(null);

// The language last in use, for the crash screen, which sits outside the providers
let lastLanguage = 'en';
export const getLastLanguage = () => lastLanguage;

export function LanguageProvider({ children }) {
  const [language, setLanguageState] = useState('en');
  const [langLoading, setLangLoading] = useState(true);
  // Asked for during the first render, as the theme is (ThemeContext): the
  // loading screen speaks this language
  const [stored] = useState(() => AsyncStorage.getItem(APP_LANGUAGE_KEY));

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const saved = await stored;
        if (!mounted) return;
        if (saved && SUPPORTED_LANGUAGES.includes(saved)) {
          setLanguageState(saved);
        } else {
          // Default to the device language on first run, but do NOT persist it,
          // so a later device-language change still applies until the user picks
          // explicitly (mirrors ThemeContext's auto-scheme behavior).
          setLanguageState(detectDeviceLanguage());
        }
      } catch (e) {
        // keep the 'en' default
      } finally {
        if (mounted) setLangLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, []);

  const setLanguage = useCallback(async (code) => {
    if (!SUPPORTED_LANGUAGES.includes(code)) return;
    setLanguageState(code);
    try { await AsyncStorage.setItem(APP_LANGUAGE_KEY, code); } catch (e) { /* ignore */ }
  }, []);

  // Stable per-language: changes only when `language` changes (which is exactly
  // when every consumer should re-render).
  const t = useCallback((key, vars) => tStatic(key, language, vars), [language]);

  // A number FeedWell writes, in the language's digits (Farsi's own in Farsi,
  // Arabic-Indic in Arabic)
  const formatNumber = useCallback((value) => localDigits(String(value), language), [language]);

  // The home-screen widget gets the language's words and digits through
  // WidgetSync (App.js)

  const isRTL = RTL_LANGUAGES.includes(language);
  lastLanguage = language;
  const dir = isRTL ? 'rtl' : 'ltr';

  const value = useMemo(() => ({
    language, setLanguage, t, formatNumber, isRTL, dir, langLoading,
  }), [language, setLanguage, t, formatNumber, isRTL, dir, langLoading]);

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useTranslation() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useTranslation must be used within a LanguageProvider');
  return ctx;
}
