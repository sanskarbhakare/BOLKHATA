export interface EodReminderConfig {
  enabled: boolean;
  time: string; // HH:MM 24h format, e.g. "21:00"
}

const DEFAULT_CONFIG: EodReminderConfig = {
  enabled: false,
  time: '21:00',
};

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function getStorageKey(shopId: string): string {
  return `dukaan_eod_reminder_v1:${shopId}`;
}

function getDismissKey(shopId: string): string {
  return `dukaan_eod_reminder_dismissed_v1:${shopId}`;
}

function getTodayDateKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function loadEodReminderConfig(shopId: string | undefined): EodReminderConfig {
  if (!shopId || typeof window === 'undefined') return DEFAULT_CONFIG;
  try {
    const raw = window.localStorage.getItem(getStorageKey(shopId));
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw) as Partial<EodReminderConfig>;
    return {
      enabled: parsed.enabled === true,
      time: typeof parsed.time === 'string' && TIME_PATTERN.test(parsed.time) ? parsed.time : '21:00',
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

export function saveEodReminderConfig(
  shopId: string | undefined,
  config: EodReminderConfig
): EodReminderConfig {
  const sanitized: EodReminderConfig = {
    enabled: Boolean(config.enabled),
    time: TIME_PATTERN.test(config.time) ? config.time : '21:00',
  };
  if (shopId && typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(getStorageKey(shopId), JSON.stringify(sanitized));
    } catch {
      // Ignore storage quota errors
    }
  }
  return sanitized;
}

export function dismissEodReminderForToday(shopId: string | undefined): void {
  if (!shopId || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getDismissKey(shopId), getTodayDateKey());
  } catch {
    // Ignore storage errors
  }
}

export function isEodReminderDueNow(shopId: string | undefined, now = new Date()): boolean {
  if (!shopId || typeof window === 'undefined') return false;
  const cfg = loadEodReminderConfig(shopId);
  if (!cfg.enabled) return false;

  try {
    const dismissedDate = window.localStorage.getItem(getDismissKey(shopId));
    if (dismissedDate === getTodayDateKey(now)) {
      return false;
    }
  } catch {
    // Ignore
  }

  const [hoursStr, minsStr] = cfg.time.split(':');
  const targetMinutes = Number(hoursStr) * 60 + Number(minsStr);
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  return currentMinutes >= targetMinutes;
}
