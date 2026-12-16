import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Lock,
  LogOut,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Store,
} from 'lucide-react';
import {
  Button,
  Card,
  Input,
  Modal,
  SkeletonCard,
  SkeletonRow,
  ThemeSwitch,
  VoiceMicButton,
  colorTokens,
  useTheme,
  useToast,
  type ShopLanguage,
} from '../design-system';
import { useAuth } from '../auth/AuthContext';
import { getTranslation, useTranslation } from '../i18n';
import { updateShopApi, type ConfigStatusResponse } from '../services/api';
import {
  loadEodReminderConfig,
  saveEodReminderConfig,
} from '../utils/eodReminder';
import { PWAInstallButton } from '../components/pwa/PWAInstallButton';

export interface SettingsPageProps {
  configStatus: ConfigStatusResponse | null;
  onRefreshStatus: () => Promise<void>;
  onTriggerCelebration: () => void;
}

const ENV_SLOTS = [
  {
    key: 'SARVAM_API_KEY',
    purpose: 'Marathi, Hindi & English voice recognition, AI Advisor, Bulbul TTS, and translation (server-only)',
    statusField: 'sarvamConfigured' as const,
  },
  {
    key: 'SUPABASE_URL',
    purpose: 'Your Supabase project API URL (server-side backend config)',
    statusField: 'supabaseUrlConfigured' as const,
  },
  {
    key: 'SUPABASE_ANON_KEY',
    purpose: 'Supabase anon/public key used by backend auth routes',
    statusField: 'supabaseAnonKeyConfigured' as const,
  },
  {
    key: 'SUPABASE_SERVICE_ROLE_KEY',
    purpose: 'Privileged admin database key (strictly server-only, never sent to browser)',
    statusField: 'supabaseServiceRoleConfigured' as const,
  },
];

const CURRENCIES: Array<{ code: 'INR' | 'USD' | 'AED' | 'GBP'; label: string }> = [
  { code: 'INR', label: 'INR (₹)' },
  { code: 'USD', label: 'USD ($)' },
  { code: 'AED', label: 'AED' },
  { code: 'GBP', label: 'GBP (£)' },
];

const BUSINESS_CATEGORIES = [
  'Kirana & Grocery',
  'Supermarket / Mini Mart',
  'Dairy & Bakery',
  'Fruits & Vegetables',
  'Medical & Pharmacy',
  'General Retail Store',
];

const SWATCHES = [
  { name: 'Deep Navy', hex: colorTokens.brand.navy, role: 'Headings & dark canvas' },
  { name: 'Emerald Green', hex: colorTokens.brand.emerald, role: 'Primary actions & success' },
  { name: 'Background', hex: colorTokens.light.background, role: 'Light app canvas' },
  { name: 'Pure White', hex: colorTokens.light.surface, role: 'Cards & inputs' },
  { name: 'Primary Ink', hex: colorTokens.light.text, role: 'Body copy' },
  { name: 'Secondary Ink', hex: colorTokens.light.secondary, role: 'Supporting text' },
];

export function SettingsPage({
  configStatus,
  onRefreshStatus,
  onTriggerCelebration,
}: SettingsPageProps) {
  const navigate = useNavigate();
  const { language, setLanguage } = useTheme();
  const { t } = useTranslation();
  const { toast } = useToast();
  const { accessToken, user, shop, logout, refreshAccount } = useAuth();

  const [activeTab, setActiveTab] = useState<'setup' | 'design-system'>('setup');
  const [refreshing, setRefreshing] = useState(false);
  const [savingShop, setSavingShop] = useState(false);

  // Shop details form state
  const [shopName, setShopName] = useState(shop?.name ?? '');
  const [ownerName, setOwnerName] = useState(shop?.owner_name ?? user?.fullName ?? '');
  const [businessCategory, setBusinessCategory] = useState(
    shop?.business_category ?? 'Kirana & Grocery'
  );
  const [preferredLanguage, setPreferredLanguage] = useState<ShopLanguage>(
    shop?.preferred_language ?? language
  );
  const [currency, setCurrency] = useState<'INR' | 'USD' | 'AED' | 'GBP'>(
    shop?.currency ?? 'INR'
  );
  const [address, setAddress] = useState(shop?.address ?? '');
  const [gstin, setGstin] = useState(shop?.gstin ?? '');
  const [eodReminderEnabled, setEodReminderEnabled] = useState(false);
  const [eodReminderTime, setEodReminderTime] = useState('21:00');

  // Design system preview states
  const [sampleModalOpen, setSampleModalOpen] = useState(false);
  const [demoListening, setDemoListening] = useState(false);
  const [sampleSearch, setSampleSearch] = useState('');

  useEffect(() => {
    if (shop) {
      setShopName(shop.name);
      setOwnerName(shop.owner_name);
      setBusinessCategory(shop.business_category);
      setPreferredLanguage(shop.preferred_language);
      setCurrency(shop.currency);
      setAddress(shop.address ?? '');
      setGstin(shop.gstin ?? '');
      const rem = loadEodReminderConfig(shop.id);
      setEodReminderEnabled(rem.enabled);
      setEodReminderTime(rem.time);
    }
  }, [shop]);

  const handleUpdateEodReminder = (enabled: boolean, time: string) => {
    const saved = saveEodReminderConfig(shop?.id, { enabled, time });
    setEodReminderEnabled(saved.enabled);
    setEodReminderTime(saved.time);
    toast({
      variant: 'success',
      title: t.insights.settingsReminderTitle,
      description: saved.enabled
        ? `${t.insights.settingsReminderSaved} (${saved.time})`
        : t.insights.settingsReminderOff,
    });
  };

  const handleInstantLanguageSwitch = async (nextLang: ShopLanguage) => {
    setPreferredLanguage(nextLang);
    setLanguage(nextLang);
    const nextDict = getTranslation(nextLang);
    toast({
      variant: 'success',
      title: nextDict.meta.languageName,
      description: nextDict.settings.languageSwitchedToast,
    });
    // Quietly persist preferred language to shop record if signed in
    if (accessToken && shop) {
      try {
        await updateShopApi(accessToken, {
          shopName: shopName.trim() || shop.name,
          ownerName: ownerName.trim() || shop.owner_name,
          businessCategory: businessCategory.trim() || shop.business_category,
          preferredLanguage: nextLang,
          currency,
          address: address.trim(),
          gstin: gstin.trim().toUpperCase(),
        });
      } catch {
        // User can also press Save changes explicitly if offline
      }
    }
  };

  const handleSaveShopDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    if (shopName.trim().length < 2) {
      toast({ variant: 'error', title: t.onboarding.validationShopName, description: t.common.tryAgain });
      return;
    }
    if (ownerName.trim().length < 2) {
      toast({ variant: 'error', title: t.onboarding.validationOwnerName, description: t.common.tryAgain });
      return;
    }

    setSavingShop(true);
    try {
      await updateShopApi(accessToken, {
        shopName: shopName.trim(),
        ownerName: ownerName.trim(),
        businessCategory: businessCategory.trim() || 'Kirana & Grocery',
        preferredLanguage,
        currency,
        address: address.trim(),
        gstin: gstin.trim().toUpperCase(),
      });
      setLanguage(preferredLanguage);
      await refreshAccount();
      toast({
        variant: 'success',
        title: t.settings.title,
        description: t.settings.savedToast,
      });
    } catch (err) {
      toast({
        variant: 'error',
        title: t.common.somethingWentWrong,
        description: err instanceof Error ? err.message : t.common.tryAgain,
      });
    } finally {
      setSavingShop(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshStatus();
      toast({
        variant: 'info',
        title: t.common.refresh,
        description: t.settings.sarvamSectionTitle,
      });
    } finally {
      setRefreshing(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    toast({
      variant: 'info',
      title: t.common.logOut,
      description: t.auth.signedOutToast,
    });
    navigate('/login', { replace: true });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl sm:text-[28px] font-extrabold tracking-tight text-[#101828] dark:text-[#F8FAFC]">
            {t.settings.title}
          </h2>
          <p className="mt-1 text-[15px] text-[#64748B] dark:text-[#94A3B8]">
            {t.settings.subtitle}
          </p>
        </div>

        <div
          role="tablist"
          aria-label={t.settings.title}
          className="inline-flex items-center gap-1 rounded-[14px] border border-[#E2E8F0] dark:border-[#263449] bg-white dark:bg-[#162033] p-1 self-start"
        >
          <button
            role="tab"
            type="button"
            aria-selected={activeTab === 'setup'}
            onClick={() => setActiveTab('setup')}
            className={`min-h-[40px] rounded-[11px] px-4 text-sm font-semibold whitespace-nowrap transition-colors ${
              activeTab === 'setup'
                ? 'bg-[#101828] text-white dark:bg-[#10B981] dark:text-[#062018]'
                : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#101828] dark:hover:text-white'
            }`}
          >
            {t.settings.tabs.shop}
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={activeTab === 'design-system'}
            onClick={() => setActiveTab('design-system')}
            className={`min-h-[40px] rounded-[11px] px-4 text-sm font-semibold whitespace-nowrap transition-colors ${
              activeTab === 'design-system'
                ? 'bg-[#101828] text-white dark:bg-[#10B981] dark:text-[#062018]'
                : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#101828] dark:hover:text-white'
            }`}
          >
            {t.settings.tabs.preferences}
          </button>
        </div>
      </div>

      {activeTab === 'setup' ? (
        <div className="space-y-6">
          {/* Account Banner */}
          <Card padding="lg" className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#059669] dark:text-[#34D399]">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>Authenticated via Supabase Auth · Per-shop RLS active</span>
              </div>
              <h3 className="text-lg font-bold text-[#101828] dark:text-[#F8FAFC]">
                {shop?.name ?? 'Your Shop'} · {shop?.business_category ?? 'Retail'}
              </h3>
              <p className="text-sm text-[#64748B] dark:text-[#94A3B8]">
                {user?.email} · Currency: {shop?.currency ?? 'INR'}
              </p>
            </div>

            <Button
              variant="outline"
              size="sm"
              leftIcon={<LogOut className="h-4 w-4" />}
              onClick={handleLogout}
            >
              {t.common.logOut}
            </Button>
          </Card>

          <PWAInstallButton variant="card" />

          {/* Editable Shop Details Form */}
          <Card padding="lg">
            <form onSubmit={handleSaveShopDetails} className="space-y-5">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-[#E2E8F0] dark:border-[#263449]">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#10B981]/12 text-[#059669] dark:text-[#34D399]">
                    <Store className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-[#101828] dark:text-[#F8FAFC]">
                      {t.settings.shopSectionTitle}
                    </h3>
                    <p className="text-sm text-[#64748B] dark:text-[#94A3B8]">
                      {t.settings.shopSectionSubtitle}
                    </p>
                  </div>
                </div>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  loading={savingShop}
                  leftIcon={<Save className="h-4 w-4" />}
                >
                  {t.settings.saveChanges}
                </Button>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input
                  label={t.settings.shopNameLabel}
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  placeholder={t.onboarding.steps.shopName.placeholder}
                  required
                />
                <Input
                  label={t.settings.ownerNameLabel}
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder={t.onboarding.steps.ownerName.placeholder}
                  required
                />
                <div>
                  <label
                    htmlFor="settings-category"
                    className="block text-sm font-semibold text-[#101828] dark:text-[#E2E8F0] mb-1.5"
                  >
                    {t.settings.categoryLabel}
                  </label>
                  <select
                    id="settings-category"
                    value={businessCategory}
                    onChange={(e) => setBusinessCategory(e.target.value)}
                    className="min-h-[44px] w-full rounded-[14px] border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#101828] px-3.5 text-[15px] text-[#101828] dark:text-[#F8FAFC] focus:border-[#10B981] focus:outline-none"
                  >
                    {BUSINESS_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                    {!BUSINESS_CATEGORIES.includes(businessCategory) && businessCategory && (
                      <option value={businessCategory}>{businessCategory}</option>
                    )}
                  </select>
                </div>
                <Input
                  label={`GSTIN (${t.common.optional})`}
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                  placeholder="27ABCDE1234F1Z5"
                  maxLength={20}
                />
              </div>

              <Input
                label={`${t.settings.shopSectionTitle} — Address (${t.common.optional})`}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Shop No. 4, Main Market Road, Pune"
                helperText={t.settings.shopSectionSubtitle}
              />

              {/* Language & Currency */}
              <div className="grid grid-cols-1 gap-5 pt-2 sm:grid-cols-2">
                <div>
                  <p className="text-sm font-semibold text-[#101828] dark:text-[#E2E8F0] mb-1">
                    {t.settings.languageSectionTitle}
                  </p>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mb-2">
                    {t.settings.languageInstantNote}
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { code: 'mr', label: 'मराठी' },
                        { code: 'hi', label: 'हिन्दी' },
                        { code: 'en', label: 'English' },
                      ] as { code: ShopLanguage; label: string }[]
                    ).map((item) => (
                      <button
                        key={item.code}
                        type="button"
                        onClick={() => void handleInstantLanguageSwitch(item.code)}
                        className={`min-h-[44px] rounded-[14px] border text-sm font-semibold transition-colors ${
                          language === item.code
                            ? 'border-[#10B981] bg-[#10B981]/12 text-[#047857] dark:text-[#34D399]'
                            : 'border-[#E2E8F0] dark:border-[#263449] bg-white dark:bg-[#101828] text-[#475569] dark:text-[#CBD5E1]'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-sm font-semibold text-[#101828] dark:text-[#E2E8F0] mb-2">
                    {t.settings.currencyLabel}
                  </p>
                  <div className="grid grid-cols-4 gap-2">
                    {CURRENCIES.map((item) => (
                      <button
                        key={item.code}
                        type="button"
                        onClick={() => setCurrency(item.code)}
                        className={`min-h-[44px] rounded-[14px] border text-xs sm:text-sm font-semibold transition-colors ${
                          currency === item.code
                            ? 'border-[#10B981] bg-[#10B981]/12 text-[#047857] dark:text-[#34D399]'
                            : 'border-[#E2E8F0] dark:border-[#263449] bg-white dark:bg-[#101828] text-[#475569] dark:text-[#CBD5E1]'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </form>
          </Card>

          {/* Optional End-of-Day Summary Reminder Time */}
          <Card padding="lg" className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#10B981]/12 text-[#059669] dark:text-[#34D399]">
                  <Clock className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#101828] dark:text-[#F8FAFC]">
                    {t.insights.settingsReminderTitle}
                  </h3>
                  <p className="mt-0.5 text-sm text-[#64748B] dark:text-[#94A3B8]">
                    {t.insights.settingsReminderSubtitle}
                  </p>
                </div>
              </div>

              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2.5 self-start sm:self-center">
                <input
                  type="checkbox"
                  checked={eodReminderEnabled}
                  onChange={(e) => handleUpdateEodReminder(e.target.checked, eodReminderTime)}
                  className="h-5 w-5 rounded border-[#CBD5E1] accent-[#10B981]"
                />
                <span className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]">
                  {t.insights.settingsReminderToggle}
                </span>
              </label>
            </div>

            {eodReminderEnabled && (
              <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#E2E8F0] dark:border-[#263449]">
                <label
                  htmlFor="eod-reminder-time"
                  className="text-sm font-semibold text-[#101828] dark:text-[#E2E8F0]"
                >
                  {t.insights.settingsReminderTimeLabel}
                </label>
                <input
                  id="eod-reminder-time"
                  type="time"
                  value={eodReminderTime}
                  onChange={(e) => handleUpdateEodReminder(true, e.target.value)}
                  className="min-h-[44px] rounded-[14px] border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#101828] px-3.5 text-sm font-semibold text-[#101828] dark:text-[#F8FAFC] focus:border-[#10B981] focus:outline-none"
                />
              </div>
            )}
          </Card>

          {/* Theme */}
          <Card padding="lg" className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-base font-bold text-[#101828] dark:text-[#F8FAFC]">
                {t.settings.themeSectionTitle}
              </h3>
              <p className="mt-1 text-sm text-[#64748B] dark:text-[#94A3B8]">
                {t.settings.themeSectionSubtitle}
              </p>
            </div>
            <ThemeSwitch />
          </Card>

          {/* Backend Environment Variables Status (Never displays key values) */}
          <Card padding="lg">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-5 border-b border-[#E2E8F0] dark:border-[#263449]">
              <div>
                <h3 className="text-lg font-bold text-[#101828] dark:text-[#F8FAFC]">
                  {t.settings.sarvamSectionTitle}
                </h3>
                <p className="mt-1 text-sm text-[#64748B] dark:text-[#94A3B8]">
                  {t.settings.sarvamSectionSubtitle}
                </p>
              </div>
              <Button variant="outline" size="sm" loading={refreshing} onClick={handleRefresh}>
                {t.common.refresh}
              </Button>
            </div>

            <div className="divide-y divide-[#E2E8F0] dark:divide-[#263449]">
              {ENV_SLOTS.map((slot) => {
                const isReady = configStatus ? configStatus[slot.statusField] : false;
                return (
                  <div
                    key={slot.key}
                    className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-sm font-medium text-[#101828] dark:text-[#F8FAFC]">
                        {slot.key}
                      </p>
                      <p className="mt-0.5 text-sm text-[#64748B] dark:text-[#94A3B8]">
                        {slot.purpose}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 text-sm font-semibold">
                      {isReady ? (
                        <>
                          <CheckCircle2 className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
                          <span className="text-[#047857] dark:text-[#34D399]">
                            {t.settings.sarvamConfigured}
                          </span>
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                          <span className="text-amber-700 dark:text-amber-300">
                            {t.settings.sarvamNotConfigured}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 flex items-start gap-2.5 rounded-[16px] bg-[#F8FAFC] dark:bg-[#101828] border border-[#E2E8F0] dark:border-[#263449] p-4 text-sm text-[#475569] dark:text-[#CBD5E1]">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" aria-hidden="true" />
              <p>{t.settings.sarvamSecurityNote}</p>
            </div>
          </Card>
        </div>
      ) : (
        /* Interactive Design System Showcase */
        <div className="space-y-6">
          <Card padding="lg">
            <h3 className="text-base font-bold text-[#101828] dark:text-[#F8FAFC]">
              Colour tokens
            </h3>
            <p className="mt-1 text-sm text-[#64748B] dark:text-[#94A3B8]">
              Warm, high-contrast fintech palette shared across light and dark themes.
            </p>
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {SWATCHES.map((swatch) => (
                <div key={swatch.name} className="space-y-2">
                  <div
                    className="h-14 w-full rounded-[14px] border border-[#E2E8F0] dark:border-[#263449]"
                    style={{ backgroundColor: swatch.hex }}
                  />
                  <div>
                    <p className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]">
                      {swatch.name}
                    </p>
                    <p className="font-mono text-xs text-[#64748B] dark:text-[#94A3B8]">
                      {swatch.hex}
                    </p>
                    <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                      {swatch.role}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card padding="lg">
            <h3 className="text-base font-bold text-[#101828] dark:text-[#F8FAFC]">
              Typography · Plus Jakarta Sans + Noto Sans Devanagari
            </h3>
            <div className="mt-4 divide-y divide-[#E2E8F0] dark:divide-[#263449]">
              <div className="py-3">
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">Display · 32px ExtraBold</p>
                <p className="mt-1 text-2xl sm:text-[32px] font-extrabold tracking-tight text-[#101828] dark:text-[#F8FAFC]">
                  Namaste, Rahul · नमस्कार, राहुल
                </p>
              </div>
              <div className="py-3">
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">Tabular Metric · 28px ExtraBold</p>
                <p className="mt-1 text-[28px] font-extrabold tabular-nums text-[#101828] dark:text-[#F8FAFC]">
                  ₹48,920.50
                </p>
              </div>
              <div className="py-3">
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">Body · 15px Regular</p>
                <p className="mt-1 text-[15px] text-[#1E293B] dark:text-[#E2E8F0]">
                  दोन किलो साखर आणि एक लिटर तेल विकले — clean, readable Devanagari & Latin pairing.
                </p>
              </div>
            </div>
          </Card>

          <Card padding="lg" className="space-y-5">
            <div>
              <h3 className="text-base font-bold text-[#101828] dark:text-[#F8FAFC]">
                Buttons, toasts, modal & celebration
              </h3>
              <p className="mt-1 text-sm text-[#64748B] dark:text-[#94A3B8]">
                Every control maintains a 44px minimum tap target and tactile press feedback.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant="primary"
                onClick={() =>
                  toast({
                    variant: 'success',
                    title: 'Payment received',
                    description: '₹640 UPI payment confirmed from Patil ji.',
                  })
                }
              >
                Primary (Toast)
              </Button>
              <Button variant="secondary" onClick={() => setSampleModalOpen(true)}>
                Secondary (Modal)
              </Button>
              <Button
                variant="outline"
                leftIcon={<Sparkles className="h-4 w-4" />}
                onClick={onTriggerCelebration}
              >
                Test celebration
              </Button>
              <Button
                variant="ghost"
                onClick={() =>
                  toast({
                    variant: 'warning',
                    title: 'Low stock alert',
                    description: 'Tata Salt (1 kg) has 3 packets remaining.',
                  })
                }
              >
                Warning toast
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() =>
                  toast({
                    variant: 'error',
                    title: 'Could not sync',
                    description: 'Check your connection and retry.',
                  })
                }
              >
                Danger
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-6 pt-3 border-t border-[#E2E8F0] dark:border-[#263449]">
              <div className="flex items-center gap-3">
                <VoiceMicButton
                  isListening={demoListening}
                  onClick={() => setDemoListening((prev) => !prev)}
                  size="md"
                />
                <div>
                  <p className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]">
                    Pulsing mic
                  </p>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                    {demoListening ? 'Listening active' : 'Tap to preview pulse'}
                  </p>
                </div>
              </div>
              <ThemeSwitch />
            </div>
          </Card>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card padding="lg" className="space-y-4">
              <h3 className="text-base font-bold text-[#101828] dark:text-[#F8FAFC]">
                Inputs
              </h3>
              <Input
                label="Search items"
                placeholder="Tata Salt, Fortune Oil, साखर…"
                value={sampleSearch}
                onChange={(e) => setSampleSearch(e.target.value)}
                leftAddon={<Search className="h-4 w-4" />}
                helperText="Supports English, Marathi, and Hindi text."
              />
              <Input
                label="Amount with validation"
                type="number"
                defaultValue=""
                placeholder="0"
                leftAddon={<span className="font-semibold">₹</span>}
                error="Enter an amount greater than ₹0."
              />
            </Card>

            <Card padding="lg" className="space-y-4">
              <h3 className="text-base font-bold text-[#101828] dark:text-[#F8FAFC]">
                Skeleton loaders
              </h3>
              <SkeletonCard />
              <SkeletonRow />
            </Card>
          </div>
        </div>
      )}

      <Modal
        open={sampleModalOpen}
        onClose={() => setSampleModalOpen(false)}
        title="Sample Dukaan AI modal"
        description="Responsive bottom sheet on phones, centered rounded dialog on desktop."
        footer={
          <>
            <Button variant="ghost" onClick={() => setSampleModalOpen(false)}>
              Close
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setSampleModalOpen(false);
                onTriggerCelebration();
              }}
            >
              Confirm & celebrate
            </Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-[#475569] dark:text-[#CBD5E1]">
          Modals trap Escape key handling, lock body scroll, respect reduced motion preferences, and maintain large 44px+ tap areas for busy kirana counters.
        </p>
      </Modal>
    </div>
  );
}
