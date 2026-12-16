import type { ShopLanguage } from '../design-system/ThemeContext';

const CURRENCY_SYMBOLS: Record<string, string> = {
  INR: '₹',
  USD: '$',
  AED: 'د.إ ',
  GBP: '£',
};

/**
 * Formats numbers in Indian numbering system (e.g. ₹1,25,000).
 * Always preserves exact database figures using international numerals.
 */
export function formatCurrency(amount: number, currency: string = 'INR'): string {
  const symbol = CURRENCY_SYMBOLS[currency] ?? '₹';
  const safe = Number.isFinite(amount) ? amount : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const hasDecimals = Math.round(abs * 100) % 100 !== 0;
  return `${sign}${symbol}${abs.toLocaleString('en-IN', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

export function formatIndianNumber(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const hasDecimals = Math.round(Math.abs(safe) * 100) % 100 !== 0;
  return safe.toLocaleString('en-IN', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  });
}

export function formatDateTime(iso: string, language: ShopLanguage = 'mr'): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const locale = language === 'mr' ? 'mr-IN-u-nu-latn' : language === 'hi' ? 'hi-IN-u-nu-latn' : 'en-IN';
  return date.toLocaleString(locale, {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

const PAYMENT_LABELS: Record<ShopLanguage, Record<string, string>> = {
  mr: {
    upi: 'UPI',
    cash: 'रोख (Cash)',
    card: 'कार्ड',
    credit: 'उधार (Khata)',
    bank_transfer: 'बँक ट्रान्सफर',
    mixed: 'मिश्र',
  },
  hi: {
    upi: 'UPI',
    cash: 'नकद (Cash)',
    card: 'कार्ड',
    credit: 'उधार (Khata)',
    bank_transfer: 'बैंक ट्रांसफर',
    mixed: 'मिश्रित',
  },
  en: {
    upi: 'UPI',
    cash: 'Cash',
    card: 'Card',
    credit: 'Udhaar / Credit',
    bank_transfer: 'Bank Transfer',
    mixed: 'Mixed',
  },
};

export function formatPaymentMethod(method: string, language: ShopLanguage = 'en'): string {
  return PAYMENT_LABELS[language]?.[method] ?? PAYMENT_LABELS.en[method] ?? method;
}

