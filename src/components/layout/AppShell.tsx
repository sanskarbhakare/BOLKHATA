import { useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { LogOut, Menu, Mic, Store } from 'lucide-react';
import {
  Button,
  Modal,
  ThemeSwitch,
  useTheme,
  useToast,
  type ShopLanguage,
} from '../../design-system';
import { useAuth } from '../../auth/AuthContext';
import { useTranslation } from '../../i18n';
import {
  APP_ROUTES,
  MOBILE_PRIMARY_TAB_IDS,
  NAV_GROUPS,
  getRouteByPath,
} from '../../navigation/routes';
import type { ConfigStatusResponse } from '../../services/api';
import { SarvamKeyBanner } from './SarvamKeyBanner';
import { OfflineBanner } from '../pwa/OfflineBanner';
import { PWAInstallButton } from '../pwa/PWAInstallButton';

export interface AppShellProps {
  children: ReactNode;
  configStatus: ConfigStatusResponse | null;
  onOpenVoice: () => void;
  isVoiceOpen: boolean;
}

const LANG_BUTTONS: { code: ShopLanguage; label: string }[] = [
  { code: 'mr', label: 'मराठी' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'en', label: 'EN' },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'DA';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function AppShell({
  children,
  configStatus,
  onOpenVoice,
  isVoiceOpen: _isVoiceOpen,
}: AppShellProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { language, setLanguage } = useTheme();
  const { t } = useTranslation();
  const { toast } = useToast();
  const { shop, user, logout } = useAuth();
  const [moreOpen, setMoreOpen] = useState(false);

  const activeRoute = getRouteByPath(location.pathname);
  const mobilePrimaryRoutes = MOBILE_PRIMARY_TAB_IDS.map(
    (id) => APP_ROUTES.find((r) => r.id === id)!
  );
  const mobileMoreRoutes = APP_ROUTES.filter(
    (route) => !(MOBILE_PRIMARY_TAB_IDS as readonly string[]).includes(route.id)
  );
  const isMoreRouteActive = mobileMoreRoutes.some((r) => r.path === location.pathname);

  const showSarvamBanner = configStatus !== null && !configStatus.sarvamConfigured;

  const shopDisplayName = shop?.name ?? 'Dukaan AI';
  const ownerDisplayName = shop?.owner_name ?? user?.fullName ?? '';
  const shopInitials = getInitials(ownerDisplayName || shopDisplayName);

  const getGroupLabel = (groupId: 'primary' | 'ledger' | 'insights'): string => {
    if (groupId === 'primary') return t.nav.groups.everyday;
    if (groupId === 'ledger') return t.nav.groups.ledger;
    return t.nav.groups.insights;
  };

  const routeTranslations = t.nav.routes as Record<
    string,
    { label: string; shortLabel: string; description: string } | undefined
  >;

  const getRouteLabel = (routeId: (typeof APP_ROUTES)[number]['id']): string =>
    routeTranslations[routeId]?.label ?? routeId;

  const getRouteShortLabel = (routeId: (typeof APP_ROUTES)[number]['id']): string =>
    routeTranslations[routeId]?.shortLabel ?? routeId;

  const handleLogout = async () => {
    setMoreOpen(false);
    await logout();
    toast({
      variant: 'info',
      title: t.common.logOut,
      description: t.auth.signedOutToast,
    });
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen overflow-x-clip bg-[#F8FAFC] dark:bg-[#101828] text-[#1E293B] dark:text-[#E2E8F0] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-[268px] lg:shrink-0 lg:flex-col lg:sticky lg:top-0 lg:h-screen border-r border-[#E2E8F0] dark:border-[#263449] bg-white dark:bg-[#162033]">
        {/* Brand Header */}
        <div className="flex h-[72px] items-center px-6 border-b border-[#E2E8F0]/80 dark:border-[#263449]">
          <Link
            to="/"
            className="flex items-center gap-3 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#10B981] rounded-xl"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-[14px] bg-[#101828] dark:bg-[#10B981] text-white shadow-xs">
              <Store className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="text-[19px] font-extrabold tracking-tight text-[#101828] dark:text-[#F8FAFC]">
              {t.meta.brandName}
            </span>
          </Link>
        </div>

        {/* Grouped Navigation */}
        <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-3.5 py-5 space-y-6">
          {NAV_GROUPS.map((group) => {
            const items = APP_ROUTES.filter((route) => route.group === group.id);
            return (
              <div key={group.id}>
                <p className="px-3 mb-2 text-xs font-semibold text-[#64748B] dark:text-[#94A3B8]">
                  {getGroupLabel(group.id)}
                </p>
                <ul className="space-y-1">
                  {items.map((route) => {
                    const Icon = route.icon;
                    return (
                      <li key={route.id}>
                        <NavLink
                          to={route.path}
                          end={route.path === '/'}
                          className={({ isActive }) =>
                            [
                              'flex min-h-[44px] items-center gap-3 rounded-[14px] px-3 py-2.5 text-[15px] font-semibold transition-colors whitespace-nowrap',
                              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#10B981]',
                              isActive
                                ? 'bg-[#101828] text-white dark:bg-[#10B981] dark:text-[#062018]'
                                : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-[#F1F5F9] dark:hover:bg-[#1D2939] hover:text-[#101828] dark:hover:text-white',
                            ].join(' ')
                          }
                        >
                          {({ isActive }) => (
                            <>
                              <Icon
                                className={`h-5 w-5 shrink-0 ${
                                  isActive
                                    ? 'text-[#10B981] dark:text-[#062018]'
                                    : 'text-[#64748B] dark:text-[#94A3B8]'
                                }`}
                                aria-hidden="true"
                              />
                              <span className="truncate">{getRouteLabel(route.id)}</span>
                            </>
                          )}
                        </NavLink>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>

        {/* Sidebar Footer */}
        <div className="border-t border-[#E2E8F0] dark:border-[#263449] p-4 space-y-3">
          <ThemeSwitch className="w-full" />
          <div className="flex items-center justify-between gap-2 px-1 pt-1">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#10B981]/15 text-sm font-bold text-[#047857] dark:text-[#34D399]">
                {shopInitials}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]">
                  {shopDisplayName}
                </p>
                <p className="truncate text-xs text-[#64748B] dark:text-[#94A3B8]">
                  {ownerDisplayName}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              aria-label={t.common.logOut}
              title={t.common.logOut}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#64748B] transition-colors hover:bg-slate-100 hover:text-red-600 dark:text-[#94A3B8] dark:hover:bg-[#1D2939] dark:hover:text-red-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#10B981]"
            >
              <LogOut className="h-4.5 w-4.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar (Desktop + Mobile) */}
        <header className="sticky top-0 z-30 flex h-[56px] lg:h-[72px] items-center justify-between gap-4 border-b border-[#E2E8F0]/90 dark:border-[#263449] bg-[#F8FAFC]/90 dark:bg-[#101828]/90 px-4 sm:px-6 lg:px-8 backdrop-blur-md">
          {/* Left: Brand on mobile, Current Page Title on desktop */}
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to="/"
              className="flex lg:hidden items-center gap-2.5 whitespace-nowrap shrink-0"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-[12px] bg-[#101828] dark:bg-[#10B981] text-white">
                <Store className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <span className="text-base font-extrabold tracking-tight text-[#101828] dark:text-[#F8FAFC]">
                {t.meta.brandName}
              </span>
            </Link>

            <h1 className="hidden lg:block truncate text-lg font-bold tracking-tight text-[#101828] dark:text-[#F8FAFC]">
              {getRouteLabel(activeRoute.id)}
            </h1>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            {/* Language segmented control (Marathi-first) */}
            <div
              role="group"
              aria-label={t.settings.languageSectionTitle}
              className="hidden sm:flex items-center rounded-[12px] border border-[#E2E8F0] dark:border-[#263449] bg-white dark:bg-[#162033] p-1"
            >
              {LANG_BUTTONS.map((btn) => {
                const active = language === btn.code;
                return (
                  <button
                    key={btn.code}
                    type="button"
                    onClick={() => setLanguage(btn.code)}
                    className={`min-h-[34px] rounded-[9px] px-2.5 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#10B981] ${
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

            {/* PWA Install Button (hidden automatically once installed) */}
            <PWAInstallButton variant="compact" />

            {/* Desktop primary Speak action */}
            <div className="hidden lg:block">
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Mic className="h-4 w-4" />}
                onClick={onOpenVoice}
              >
                {t.common.speak}
              </Button>
            </div>

            {/* Mobile compact theme toggle */}
            <div className="lg:hidden">
              <ThemeSwitch compact />
            </div>
          </div>
        </header>

        {/* Scrollable Workspace Content */}
        <main className="flex-1 w-full max-w-[1240px] mx-auto px-4 pt-4 pb-24 sm:px-6 sm:pt-5 lg:px-8 lg:py-8">
          <OfflineBanner />
          <SarvamKeyBanner visible={showSarvamBanner} />
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar: Voice, Today, Khata, Stock, More */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-[#E2E8F0] dark:border-[#263449] bg-white/95 dark:bg-[#162033]/95 backdrop-blur-md pb-safe shadow-[0_-8px_24px_-16px_rgba(16,24,40,0.16)]"
      >
        <div className="grid h-[68px] grid-cols-5 items-center px-1.5">
          {mobilePrimaryRoutes.map((route) => {
            const Icon = route.icon;
            const isVoiceRoute = route.id === 'voice';
            return (
              <NavLink
                key={route.id}
                to={route.path}
                end={route.path === '/'}
                className={({ isActive }) => {
                  const active =
                    isActive || (isVoiceRoute && location.pathname === '/voice');
                  return [
                    'flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-2xl px-1 transition-all duration-150 active:scale-[0.94] motion-reduce:transition-none motion-reduce:active:scale-100',
                    active
                      ? 'bg-[#10B981]/12 text-[#047857] dark:bg-[#10B981]/18 dark:text-[#34D399]'
                      : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#101828] dark:hover:text-white',
                  ].join(' ');
                }}
              >
                <Icon className="h-[22px] w-[22px] shrink-0" aria-hidden="true" />
                <span className="text-xs font-semibold leading-none whitespace-nowrap">
                  {getRouteShortLabel(route.id)}
                </span>
              </NavLink>
            );
          })}

          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className={`flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-2xl px-1 transition-all duration-150 active:scale-[0.94] motion-reduce:transition-none motion-reduce:active:scale-100 ${
              isMoreRouteActive
                ? 'bg-[#10B981]/12 text-[#047857] dark:bg-[#10B981]/18 dark:text-[#34D399]'
                : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#101828] dark:hover:text-white'
            }`}
          >
            <Menu className="h-[22px] w-[22px] shrink-0" aria-hidden="true" />
            <span className="text-xs font-semibold leading-none whitespace-nowrap">
              {t.common.more}
            </span>
          </button>
        </div>
      </nav>

      {/* Mobile "More" Drawer with all remaining routes */}
      <Modal
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        title={shopDisplayName}
        description={ownerDisplayName ? `${ownerDisplayName} · ${t.settings.languageSectionTitle}` : t.settings.languageSectionTitle}
      >
        <div className="space-y-4 pb-2">
          {/* Install App prompt inside More drawer */}
          <PWAInstallButton
            variant="card"
            onAfterAction={() => setMoreOpen(false)}
          />
          {/* Mobile language switcher inside drawer */}
          <div
            role="group"
            aria-label={t.settings.languageSectionTitle}
            className="grid grid-cols-3 gap-1.5 rounded-[14px] bg-[#F1F5F9] dark:bg-[#101828] p-1"
          >
            {LANG_BUTTONS.map((btn) => {
              const active = language === btn.code;
              return (
                <button
                  key={btn.code}
                  type="button"
                  onClick={() => setLanguage(btn.code)}
                  className={`min-h-[44px] rounded-[11px] text-sm font-semibold transition-colors ${
                    active
                      ? 'bg-white dark:bg-[#1D2939] text-[#101828] dark:text-white shadow-xs'
                      : 'text-[#64748B] dark:text-[#94A3B8]'
                  }`}
                >
                  {btn.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-2">
            {mobileMoreRoutes.map((route) => {
              const Icon = route.icon;
              const isActive = location.pathname === route.path;
              return (
                <Link
                  key={route.id}
                  to={route.path}
                  onClick={() => setMoreOpen(false)}
                  className={`flex min-h-[52px] items-center gap-3.5 rounded-[16px] border px-4 py-3 text-[15px] font-semibold transition-colors ${
                    isActive
                      ? 'border-[#10B981] bg-[#10B981]/10 text-[#047857] dark:text-[#34D399]'
                      : 'border-[#E2E8F0] dark:border-[#263449] bg-white dark:bg-[#101828] text-[#101828] dark:text-[#F8FAFC]'
                  }`}
                >
                  <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>{getRouteLabel(route.id)}</span>
                </Link>
              );
            })}
          </div>

          <div className="pt-2 border-t border-[#E2E8F0] dark:border-[#263449]">
            <Button
              variant="outline"
              fullWidth
              leftIcon={<LogOut className="h-4 w-4" />}
              onClick={handleLogout}
            >
              {t.common.logOut}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
