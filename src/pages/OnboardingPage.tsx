import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Croissant,
  Leaf,
  LogOut,
  Package,
  Pill,
  ShoppingBasket,
  Store,
  Wrench,
} from 'lucide-react';
import {
  Button,
  Card,
  Input,
  ThemeSwitch,
  useTheme,
  useToast,
  type ShopLanguage,
} from '../design-system';
import { useAuth } from '../auth/AuthContext';
import { useTranslation } from '../i18n';

export interface OnboardingPageProps {
  onCompleteCelebration: (summary: { title: string; subtitle: string }) => void;
}

const TOTAL_STEPS = 5;

const LANGUAGE_CHOICES: {
  code: ShopLanguage;
  nativeLabel: string;
  englishLabel: string;
  preview: string;
}[] = [
  {
    code: 'mr',
    nativeLabel: 'मराठी',
    englishLabel: 'Marathi',
    preview: 'नमस्कार! तुमचे दुकान आता बोलून चालवा.',
  },
  {
    code: 'hi',
    nativeLabel: 'हिन्दी',
    englishLabel: 'Hindi',
    preview: 'नमस्ते! अब अपनी दुकान बोलकर चलाएं।',
  },
  {
    code: 'en',
    nativeLabel: 'English',
    englishLabel: 'English',
    preview: 'Namaste! Run your shop simply by speaking.',
  },
];

const CURRENCY_CHOICES: {
  code: 'INR' | 'USD' | 'AED' | 'GBP';
  symbol: string;
  name: string;
}[] = [
  { code: 'INR', symbol: '₹', name: 'Indian Rupee (INR)' },
  { code: 'AED', symbol: 'د.إ', name: 'UAE Dirham (AED)' },
  { code: 'USD', symbol: '$', name: 'US Dollar (USD)' },
  { code: 'GBP', symbol: '£', name: 'British Pound (GBP)' },
];

export function OnboardingPage({ onCompleteCelebration }: OnboardingPageProps) {
  const navigate = useNavigate();
  const prefersReducedMotion = useReducedMotion();
  const { setLanguage } = useTheme();
  const { t, interpolate } = useTranslation();
  const { toast } = useToast();
  const { user, profile, completeOnboarding, logout, schemaMissing } = useAuth();

  const [step, setStep] = useState(1);
  const [direction, setDirection] = useState(1);
  const [shopName, setShopName] = useState('');
  const [ownerName, setOwnerName] = useState(profile?.full_name || user?.fullName || '');
  const [businessCategory, setBusinessCategory] = useState('Kirana & Grocery');
  const [preferredLanguage, setPreferredLanguage] = useState<ShopLanguage>(
    profile?.preferred_language ?? 'mr'
  );
  const [currency, setCurrency] = useState<'INR' | 'USD' | 'AED' | 'GBP'>('INR');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const BUSINESS_CATEGORIES = [
    { id: 'Kirana & Grocery', label: t.onboarding.categories.kirana, icon: ShoppingBasket },
    { id: 'Dairy & Bakery', label: t.onboarding.categories.dairy, icon: Croissant },
    { id: 'Fruits & Vegetables', label: t.onboarding.categories.grocery, icon: Leaf },
    { id: 'Medical & Pharmacy', label: t.onboarding.categories.medical, icon: Pill },
    { id: 'General & Stationery', label: t.onboarding.categories.stationery, icon: Package },
    { id: 'Hardware & Electrical', label: t.onboarding.categories.hardware, icon: Wrench },
  ];

  const progressPercent = Math.round((step / TOTAL_STEPS) * 100);

  const validateCurrentStep = (): boolean => {
    setError('');
    if (step === 1 && shopName.trim().length < 2) {
      setError(t.onboarding.validationShopName);
      return false;
    }
    if (step === 2 && ownerName.trim().length < 2) {
      setError(t.onboarding.validationOwnerName);
      return false;
    }
    if (step === 3 && !businessCategory.trim()) {
      setError(t.onboarding.steps.category.subtitle);
      return false;
    }
    return true;
  };

  const handleNext = () => {
    if (!validateCurrentStep()) return;
    setDirection(1);
    setStep((prev) => Math.min(TOTAL_STEPS, prev + 1));
  };

  const handleBack = () => {
    setError('');
    setDirection(-1);
    setStep((prev) => Math.max(1, prev - 1));
  };

  const handleLanguagePick = (lang: ShopLanguage) => {
    setPreferredLanguage(lang);
    setLanguage(lang);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (step < TOTAL_STEPS) {
      handleNext();
      return;
    }

    if (!validateCurrentStep()) return;

    setSaving(true);
    setError('');
    try {
      const result = await completeOnboarding({
        shopName: shopName.trim(),
        ownerName: ownerName.trim(),
        businessCategory: businessCategory.trim(),
        preferredLanguage,
        currency,
      });

      onCompleteCelebration({
        title: result.shop.name,
        subtitle: `${t.onboarding.welcomePrefix}, ${result.shop.owner_name} 👋`,
      });
      toast({
        variant: 'success',
        title: result.shop.name,
        description: t.onboarding.successToast,
      });
      navigate('/', { replace: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.onboarding.errorToast;
      setError(msg);
      toast({
        variant: 'error',
        title: t.common.somethingWentWrong,
        description: msg,
      });
    } finally {
      setSaving(false);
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
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#101828] text-[#1E293B] dark:text-[#E2E8F0] flex flex-col">
      {/* Top Bar */}
      <header className="w-full max-w-[760px] mx-auto flex h-[72px] items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-[12px] bg-[#101828] dark:bg-[#10B981] text-white">
            <Store className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
          <span className="text-base font-extrabold tracking-tight text-[#101828] dark:text-[#F8FAFC]">
            {t.meta.brandName}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <ThemeSwitch compact />
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<LogOut className="h-4 w-4" />}
            onClick={handleLogout}
          >
            {t.common.logOut}
          </Button>
        </div>
      </header>

      {/* Centered Single-Question Card */}
      <main className="flex-1 w-full max-w-[680px] mx-auto px-4 py-4 sm:px-6 sm:py-8 flex flex-col justify-center">
        {/* Progress Indicator */}
        <div className="mb-6 space-y-2.5">
          <div className="flex items-center justify-between text-sm">
            <span className="font-bold text-[#101828] dark:text-[#F8FAFC]">
              {interpolate(t.onboarding.stepOf, { current: step, total: TOTAL_STEPS })}
            </span>
            <span className="tabular-nums font-semibold text-[#059669] dark:text-[#34D399]">
              {progressPercent}%
            </span>
          </div>

          <div
            role="progressbar"
            aria-valuenow={step}
            aria-valuemin={1}
            aria-valuemax={TOTAL_STEPS}
            aria-label="Shop setup progress"
            className="h-2.5 w-full overflow-hidden rounded-full bg-[#E2E8F0] dark:bg-[#1D2939]"
          >
            <div
              className="h-full rounded-full bg-[#10B981] transition-[width] duration-200 ease-out"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        {schemaMissing ? (
          <div
            role="alert"
            className="mb-5 flex items-start gap-2.5 rounded-[16px] border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/35 px-4 py-3 text-sm text-[#475569] dark:text-[#CBD5E1]"
          >
            <AlertCircle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-amber-700 dark:text-amber-400" />
            <span>
              Database tables were not found yet. Run <code className="font-mono text-xs">supabase/schema.sql</code> in your Supabase SQL Editor before finishing setup.
            </span>
          </div>
        ) : null}

        <Card padding="lg" className="p-6 sm:p-9 overflow-hidden">
          <form onSubmit={handleSubmit} noValidate>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={step}
                initial={
                  prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: direction * 20 }
                }
                animate={{ opacity: 1, x: 0 }}
                exit={
                  prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: direction * -20 }
                }
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-6"
              >
                {step === 1 ? (
                  <div className="space-y-4">
                    <div>
                      <h1 className="text-2xl sm:text-[28px] font-extrabold tracking-tight text-[#101828] dark:text-[#F8FAFC] text-balance">
                        {t.onboarding.steps.shopName.title}
                      </h1>
                      <p className="mt-1.5 text-[15px] text-[#64748B] dark:text-[#94A3B8]">
                        {t.onboarding.steps.shopName.subtitle}
                      </p>
                    </div>
                    <Input
                      label={t.onboarding.steps.shopName.label}
                      placeholder={t.onboarding.steps.shopName.placeholder}
                      value={shopName}
                      onChange={(e) => setShopName(e.target.value)}
                      autoFocus
                    />
                  </div>
                ) : null}

                {step === 2 ? (
                  <div className="space-y-4">
                    <div>
                      <h1 className="text-2xl sm:text-[28px] font-extrabold tracking-tight text-[#101828] dark:text-[#F8FAFC] text-balance">
                        {t.onboarding.steps.ownerName.title}
                      </h1>
                      <p className="mt-1.5 text-[15px] text-[#64748B] dark:text-[#94A3B8]">
                        {t.onboarding.steps.ownerName.subtitle}
                      </p>
                    </div>
                    <Input
                      label={t.onboarding.steps.ownerName.label}
                      placeholder={t.onboarding.steps.ownerName.placeholder}
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      autoFocus
                    />
                  </div>
                ) : null}

                {step === 3 ? (
                  <div className="space-y-4">
                    <div>
                      <h1 className="text-2xl sm:text-[28px] font-extrabold tracking-tight text-[#101828] dark:text-[#F8FAFC] text-balance">
                        {t.onboarding.steps.category.title}
                      </h1>
                      <p className="mt-1.5 text-[15px] text-[#64748B] dark:text-[#94A3B8]">
                        {t.onboarding.steps.category.subtitle}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {BUSINESS_CATEGORIES.map((item) => {
                        const Icon = item.icon;
                        const active = businessCategory === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setBusinessCategory(item.id)}
                            className={`flex min-h-[64px] items-center gap-3.5 rounded-[16px] border p-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#10B981] ${
                              active
                                ? 'border-[#10B981] bg-[#10B981]/10'
                                : 'border-[#E2E8F0] dark:border-[#263449] bg-white dark:bg-[#101828] hover:border-[#CBD5E1] dark:hover:border-[#364966]'
                            }`}
                          >
                            <span
                              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] ${
                                active
                                  ? 'bg-[#10B981] text-white'
                                  : 'bg-[#F1F5F9] dark:bg-[#1D2939] text-[#101828] dark:text-[#CBD5E1]'
                              }`}
                            >
                              <Icon className="h-5 w-5" aria-hidden="true" />
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-[#101828] dark:text-[#F8FAFC]">
                                {item.label}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                {step === 4 ? (
                  <div className="space-y-4">
                    <div>
                      <h1 className="text-2xl sm:text-[28px] font-extrabold tracking-tight text-[#101828] dark:text-[#F8FAFC] text-balance">
                        {t.onboarding.steps.language.title}
                      </h1>
                      <p className="mt-1.5 text-[15px] text-[#64748B] dark:text-[#94A3B8]">
                        {t.onboarding.steps.language.subtitle}
                      </p>
                    </div>

                    <div className="space-y-3">
                      {LANGUAGE_CHOICES.map((lang) => {
                        const active = preferredLanguage === lang.code;
                        return (
                          <button
                            key={lang.code}
                            type="button"
                            onClick={() => handleLanguagePick(lang.code)}
                            className={`flex w-full min-h-[76px] items-center justify-between gap-4 rounded-[18px] border px-5 py-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#10B981] ${
                              active
                                ? 'border-[#10B981] bg-[#10B981]/10'
                                : 'border-[#E2E8F0] dark:border-[#263449] bg-white dark:bg-[#101828] hover:border-[#CBD5E1]'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="text-base font-bold text-[#101828] dark:text-[#F8FAFC]">
                                {lang.nativeLabel}{' '}
                                <span className="text-sm font-medium text-[#64748B] dark:text-[#94A3B8]">
                                  · {lang.englishLabel}
                                </span>
                              </p>
                              <p className="mt-1 text-sm text-[#475569] dark:text-[#CBD5E1]">
                                {lang.preview}
                              </p>
                            </div>

                            <span
                              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                                active
                                  ? 'border-[#10B981] bg-[#10B981] text-white'
                                  : 'border-[#CBD5E1] dark:border-[#364966]'
                              }`}
                            >
                              {active ? <Check className="h-3.5 w-3.5 stroke-[3]" /> : null}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                {step === 5 ? (
                  <div className="space-y-5">
                    <div>
                      <h1 className="text-2xl sm:text-[28px] font-extrabold tracking-tight text-[#101828] dark:text-[#F8FAFC] text-balance">
                        {t.onboarding.steps.currency.title}
                      </h1>
                      <p className="mt-1.5 text-[15px] text-[#64748B] dark:text-[#94A3B8]">
                        {t.onboarding.steps.currency.subtitle}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {CURRENCY_CHOICES.map((curr) => {
                        const active = currency === curr.code;
                        return (
                          <button
                            key={curr.code}
                            type="button"
                            onClick={() => setCurrency(curr.code)}
                            className={`flex min-h-[64px] items-center gap-3.5 rounded-[16px] border px-4 py-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#10B981] ${
                              active
                                ? 'border-[#10B981] bg-[#10B981]/10'
                                : 'border-[#E2E8F0] dark:border-[#263449] bg-white dark:bg-[#101828] hover:border-[#CBD5E1]'
                            }`}
                          >
                            <span
                              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] text-lg font-extrabold ${
                                active
                                  ? 'bg-[#10B981] text-white'
                                  : 'bg-[#F1F5F9] dark:bg-[#1D2939] text-[#101828] dark:text-[#F8FAFC]'
                              }`}
                            >
                              {curr.symbol}
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-[#101828] dark:text-[#F8FAFC]">
                                {curr.name}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Clean Shop Ready Recap */}
                    <div className="rounded-[18px] bg-[#F8FAFC] dark:bg-[#101828] border border-[#E2E8F0] dark:border-[#263449] p-4 space-y-1.5 text-sm">
                      <p className="font-bold text-[#101828] dark:text-[#F8FAFC]">
                        {shopName.trim()} · {businessCategory}
                      </p>
                      <p className="text-[#475569] dark:text-[#CBD5E1]">
                        {ownerName.trim()} ·{' '}
                        {LANGUAGE_CHOICES.find((l) => l.code === preferredLanguage)?.nativeLabel} ·{' '}
                        {currency}
                      </p>
                    </div>
                  </div>
                ) : null}
              </motion.div>
            </AnimatePresence>

            {error ? (
              <div
                role="alert"
                className="mt-5 flex items-start gap-2.5 rounded-[14px] border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/35 px-4 py-3 text-sm text-red-700 dark:text-red-300"
              >
                <AlertCircle className="mt-0.5 h-4.5 w-4.5 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            ) : null}

            {/* Step Actions */}
            <div className="mt-8 flex items-center justify-between gap-3 pt-5 border-t border-[#E2E8F0] dark:border-[#263449]">
              {step > 1 ? (
                <Button
                  type="button"
                  variant="ghost"
                  leftIcon={<ArrowLeft className="h-4 w-4" />}
                  onClick={handleBack}
                  disabled={saving}
                >
                  {t.common.back}
                </Button>
              ) : (
                <div />
              )}

              {step < TOTAL_STEPS ? (
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  rightIcon={<ArrowRight className="h-4.5 w-4.5" />}
                >
                  {t.common.continue}
                </Button>
              ) : (
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  loading={saving}
                  rightIcon={<Check className="h-4.5 w-4.5" />}
                >
                  {saving ? t.onboarding.settingUp : t.onboarding.finishSetup}
                </Button>
              )}
            </div>
          </form>
        </Card>
      </main>
    </div>
  );
}
