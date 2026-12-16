import { useMemo } from 'react';
import { useTheme } from '../design-system/ThemeContext';
import { formatCurrency as formatIndianCurrency, formatDateTime as formatDateTimeUtil, formatPaymentMethod as formatPaymentMethodUtil } from '../utils/format';
import { en } from './en';
import { hi } from './hi';
import { mr } from './mr';
import type { AppLanguage, TranslationDictionary } from './types';

export type { AppLanguage, TranslationDictionary };

export const translations: Record<AppLanguage, TranslationDictionary> = {
  mr,
  hi,
  en,
};

/**
 * Replaces `{key}` placeholders in a translated template with exact values.
 * Numbers and currency strings are NEVER altered or machine-translated.
 */
export function interpolate(
  template: string,
  values: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    key in values ? String(values[key]) : `{${key}}`,
  );
}

export function getTranslation(language: AppLanguage): TranslationDictionary {
  return translations[language] ?? translations.mr;
}

export function getDateLocale(language: AppLanguage): string {
  if (language === 'mr') return 'mr-IN';
  if (language === 'hi') return 'hi-IN';
  return 'en-IN';
}

export function useTranslation() {
  const { language, setLanguage } = useTheme();
  const t = useMemo(() => getTranslation(language), [language]);
  const locale = useMemo(() => getDateLocale(language), [language]);

  return {
    t,
    language,
    setLanguage,
    locale,
    interpolate,
    formatCurrency: formatIndianCurrency,
    formatDateTime: (iso: string) => formatDateTimeUtil(iso, language),
    formatPaymentMethod: (method: string) => formatPaymentMethodUtil(method, language),
  };
}
