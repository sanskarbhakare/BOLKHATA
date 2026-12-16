import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Mic,
  ShieldCheck,
  Store,
  User,
} from 'lucide-react';
import {
  Button,
  Card,
  Input,
  ThemeSwitch,
  useToast,
} from '../design-system';
import { useAuth } from '../auth/AuthContext';
import { useTranslation } from '../i18n';
import type { ShopLanguage } from '../design-system';
import type { ConfigStatusResponse } from '../services/api';

export interface AuthPageProps {
  mode: 'login' | 'signup';
  configStatus: ConfigStatusResponse | null;
}

const AUTH_LANGS: { code: ShopLanguage; label: string }[] = [
  { code: 'mr', label: 'मराठी' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'en', label: 'EN' },
];

export function AuthPage({ mode, configStatus }: AuthPageProps) {
  const isSignup = mode === 'signup';
  const navigate = useNavigate();
  const location = useLocation();
  const { login, signup } = useAuth();
  const { t, language, setLanguage } = useTranslation();
  const { toast } = useToast();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [confirmationMessage, setConfirmationMessage] = useState('');

  const supabaseReady =
    configStatus === null
      ? true
      : configStatus.supabaseUrlConfigured && configStatus.supabaseAnonKeyConfigured;

  const sarvamMissing = configStatus !== null && !configStatus.sarvamConfigured;

  const redirectTarget =
    (location.state as { from?: string } | null)?.from ?? '/';

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage('');
    setConfirmationMessage('');

    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMessage(t.auth.validationEmailPassword);
      return;
    }

    if (isSignup && fullName.trim().length < 2) {
      setErrorMessage(t.auth.validationNameRequired);
      return;
    }

    if (password.length < 6) {
      setErrorMessage(t.auth.validationPasswordShort);
      return;
    }

    setSubmitting(true);
    try {
      if (isSignup) {
        const result = await signup({
          email: cleanEmail,
          password,
          fullName: fullName.trim(),
        });

        if (result.requiresEmailConfirmation) {
          setConfirmationMessage(result.message ?? t.auth.confirmEmailNotice);
          toast({
            variant: 'success',
            title: t.auth.signupTab,
            description: t.auth.confirmEmailNotice,
          });
          return;
        }

        toast({
          variant: 'success',
          title: t.meta.brandName,
          description: t.auth.signupSuccess,
        });
        navigate('/onboarding', { replace: true });
      } else {
        await login(cleanEmail, password);
        toast({
          variant: 'success',
          title: t.auth.welcomeBack,
          description: t.auth.loginSuccess,
        });
        navigate(redirectTarget, { replace: true });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.common.somethingWentWrong;
      setErrorMessage(msg);
      toast({
        variant: 'error',
        title: isSignup ? t.auth.signupTab : t.auth.loginTab,
        description: msg,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#101828] text-[#1E293B] dark:text-[#E2E8F0] flex flex-col">
      {/* Top Bar */}
      <header className="w-full max-w-[1200px] mx-auto flex h-[72px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link to="/login" className="flex items-center gap-3 whitespace-nowrap shrink-0">
          <span className="flex h-10 w-10 items-center justify-center rounded-[14px] bg-[#101828] dark:bg-[#10B981] text-white">
            <Store className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="text-[19px] font-extrabold tracking-tight text-[#101828] dark:text-[#F8FAFC]">
            {t.meta.brandName}
          </span>
        </Link>

        <div className="flex items-center gap-2.5">
          <div
            role="group"
            aria-label={t.settings.languageSectionTitle}
            className="flex items-center rounded-[12px] border border-[#E2E8F0] dark:border-[#263449] bg-white dark:bg-[#162033] p-1"
          >
            {AUTH_LANGS.map((btn) => {
              const active = language === btn.code;
              return (
                <button
                  key={btn.code}
                  type="button"
                  onClick={() => setLanguage(btn.code)}
                  className={`min-h-[34px] rounded-[9px] px-2.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#101828] text-white dark:bg-[#10B981] dark:text-[#062018]'
                      : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#101828] dark:hover:text-white'
                  }`}
                >
                  {btn.label}
                </button>
              );
            })}
          </div>
          <ThemeSwitch compact />
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-[1160px] mx-auto px-4 py-6 sm:px-6 lg:px-8 flex flex-col justify-center">
        {sarvamMissing ? (
          <div
            role="status"
            className="mb-5 flex items-start gap-3 rounded-[20px] border border-amber-300/90 dark:border-amber-500/35 bg-amber-50/90 dark:bg-amber-950/35 px-4 py-3.5 text-sm"
          >
            <AlertTriangle
              className="mt-0.5 h-4.5 w-4.5 shrink-0 text-amber-700 dark:text-amber-400"
              aria-hidden="true"
            />
            <p className="text-[#475569] dark:text-[#CBD5E1]">
              <strong className="font-bold text-[#101828] dark:text-[#F8FAFC]">
                {t.nav.sarvamBanner.title}
              </strong>{' '}
              — {t.nav.sarvamBanner.description}
            </p>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
          {/* Left Narrative Card (Desktop & Tablet) */}
          <Card
            tone="navy"
            padding="lg"
            className="lg:col-span-6 flex flex-col justify-between gap-8 p-7 sm:p-10"
          >
            <div className="space-y-4">
              <p className="text-sm font-semibold text-[#34D399]">
                मराठी · हिन्दी · English
              </p>
              <h1 className="text-3xl sm:text-[36px] font-extrabold tracking-tight leading-[1.2] text-white text-balance">
                {t.meta.tagline}
              </h1>
              <p className="text-[15px] leading-relaxed text-[#CBD5E1] max-w-md">
                {t.auth.heroSubcopy}
              </p>
            </div>

            <div className="space-y-4 pt-6 border-t border-white/10">
              <div className="flex items-start gap-3.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#10B981]/15 text-[#34D399]">
                  <Mic className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-bold text-white">{t.auth.highlights[0]}</p>
                  <p className="mt-0.5 text-sm text-[#94A3B8]">{t.auth.highlights[1]}</p>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#10B981]/15 text-[#34D399]">
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-bold text-white">{t.auth.highlights[2]}</p>
                </div>
              </div>
            </div>
          </Card>

          {/* Right Auth Form Card */}
          <Card padding="lg" className="lg:col-span-6 p-6 sm:p-10 flex flex-col justify-center">
            <div className="max-w-md w-full mx-auto space-y-6">
              <div>
                <h2 className="text-2xl sm:text-[28px] font-extrabold tracking-tight text-[#101828] dark:text-[#F8FAFC]">
                  {isSignup ? t.auth.createAccountTitle : `${t.auth.welcomeBack} 👋`}
                </h2>
                <p className="mt-1.5 text-[15px] text-[#64748B] dark:text-[#94A3B8]">
                  {isSignup ? t.auth.signupSubtitle : t.auth.loginSubtitle}
                </p>
              </div>

              {!supabaseReady ? (
                <div
                  role="alert"
                  className="rounded-[16px] border border-amber-300/90 dark:border-amber-500/35 bg-amber-50 dark:bg-amber-950/35 p-4 text-sm text-[#475569] dark:text-[#CBD5E1] space-y-1"
                >
                  <p className="font-bold text-[#101828] dark:text-[#F8FAFC]">
                    {t.auth.configMissingTitle}
                  </p>
                  <p>{t.auth.configMissingBody}</p>
                </div>
              ) : null}

              {confirmationMessage ? (
                <div
                  role="status"
                  className="rounded-[18px] border border-[#10B981]/35 bg-[#10B981]/10 p-5 space-y-3"
                >
                  <div className="flex items-start gap-3">
                    <CheckCircle2
                      className="mt-0.5 h-5 w-5 shrink-0 text-[#059669] dark:text-[#34D399]"
                      aria-hidden="true"
                    />
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-[#101828] dark:text-[#F8FAFC]">
                        {t.auth.confirmEmailNotice}
                      </p>
                      <p className="text-sm leading-relaxed text-[#1E293B] dark:text-[#CBD5E1]">
                        {confirmationMessage}
                      </p>
                    </div>
                  </div>
                  <Button
                    variant="primary"
                    fullWidth
                    onClick={() => navigate('/login')}
                  >
                    {t.auth.loginButton}
                  </Button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                  {isSignup ? (
                    <Input
                      label={t.auth.fullNameLabel}
                      type="text"
                      autoComplete="name"
                      placeholder={t.auth.fullNamePlaceholder}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      leftAddon={<User className="h-4.5 w-4.5" />}
                      required
                    />
                  ) : null}

                  <Input
                    label={t.auth.emailLabel}
                    type="email"
                    autoComplete="email"
                    placeholder={t.auth.emailPlaceholder}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    leftAddon={<Mail className="h-4.5 w-4.5" />}
                    required
                  />

                  <Input
                    label={t.auth.passwordLabel}
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={isSignup ? 'new-password' : 'current-password'}
                    placeholder={t.auth.passwordPlaceholder}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    leftAddon={<Lock className="h-4.5 w-4.5" />}
                    rightAddon={
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="flex h-10 w-10 -mr-2 items-center justify-center rounded-xl text-[#64748B] hover:text-[#101828] dark:text-[#94A3B8] dark:hover:text-white focus-visible:outline-2 focus-visible:outline-[#10B981]"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4.5 w-4.5" aria-hidden="true" />
                        ) : (
                          <Eye className="h-4.5 w-4.5" aria-hidden="true" />
                        )}
                      </button>
                    }
                    required
                  />

                  {errorMessage ? (
                    <div
                      role="alert"
                      className="flex items-start gap-2.5 rounded-[14px] border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/35 px-4 py-3 text-sm text-red-700 dark:text-red-300"
                    >
                      <AlertCircle className="mt-0.5 h-4.5 w-4.5 shrink-0" aria-hidden="true" />
                      <span>{errorMessage}</span>
                    </div>
                  ) : null}

                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    fullWidth
                    loading={submitting}
                    rightIcon={<ArrowRight className="h-4.5 w-4.5" />}
                  >
                    {submitting
                      ? isSignup
                        ? t.auth.creatingAccount
                        : t.auth.loggingIn
                      : isSignup
                        ? t.auth.signupButton
                        : t.auth.loginButton}
                  </Button>
                </form>
              )}

              <div className="pt-2 border-t border-[#E2E8F0] dark:border-[#263449] text-center text-sm text-[#64748B] dark:text-[#94A3B8]">
                {isSignup ? (
                  <>
                    {t.auth.hasAccountPrompt}{' '}
                    <Link
                      to="/login"
                      className="font-bold text-[#059669] dark:text-[#34D399] hover:underline"
                    >
                      {t.auth.loginTab}
                    </Link>
                  </>
                ) : (
                  <>
                    {t.auth.noAccountPrompt}{' '}
                    <Link
                      to="/signup"
                      className="font-bold text-[#059669] dark:text-[#34D399] hover:underline"
                    >
                      {t.auth.signupTab}
                    </Link>
                  </>
                )}
              </div>
            </div>
          </Card>
        </div>
      </main>
    </div>
  );
}
