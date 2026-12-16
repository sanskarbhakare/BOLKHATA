import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  IndianRupee,
  Mic,
  PackagePlus,
  PenLine,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
  Undo2,
  Volume2,
  Wallet,
  Zap,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { AnimatedNumber } from '../components/dashboard/AnimatedNumber';
import {
  SalesPerformanceChart,
  WeeklyRevenueChart,
} from '../components/dashboard/DashboardCharts';
import { ProactiveInsightsPanel } from '../components/dashboard/ProactiveInsightsPanel';
import { EndOfDaySummaryModal } from '../components/dashboard/EndOfDaySummaryModal';
import {
  Button,
  Card,
  Modal,
  SkeletonCard,
  SkeletonRow,
  useToast,
  type ShopLanguage,
} from '../design-system';
import { getDateLocale, interpolate, useTranslation } from '../i18n';
import {
  fetchProactiveInsightsApi,
  fetchShopSummary,
  undoLastTransactionApi,
  type ShopProactiveInsightsResponse,
  type ShopSummaryResponse,
} from '../services/api';
import {
  dismissEodReminderForToday,
  isEodReminderDueNow,
} from '../utils/eodReminder';
import { formatCurrency, formatDateTime, formatPaymentMethod } from '../utils/format';

export interface DashboardPageProps {
  onOpenVoice: () => void;
  refreshSignal: number;
}

function formatTodayDate(lang: ShopLanguage): string {
  const locale = getDateLocale(lang);
  try {
    return new Date().toLocaleDateString(locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return new Date().toLocaleDateString('en-IN', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }
}

export function DashboardPage({
  onOpenVoice,
  refreshSignal,
}: DashboardPageProps) {
  const { language, t } = useTranslation();
  const { toast } = useToast();
  const { accessToken, shop } = useAuth();

  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [summaryError, setSummaryError] = useState('');
  const [summary, setSummary] = useState<ShopSummaryResponse | null>(null);
  const [insights, setInsights] = useState<ShopProactiveInsightsResponse | null>(null);
  const [insightsLoading, setInsightsLoading] = useState(true);
  const [polishingInsights, setPolishingInsights] = useState(false);
  const [eodModalOpen, setEodModalOpen] = useState(false);
  const [eodReminderDue, setEodReminderDue] = useState(false);
  const [undoOpen, setUndoOpen] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const hasLoadedOnceRef = useRef(false);

  const loadSummary = useCallback(async () => {
    if (!accessToken) {
      setInitialLoading(false);
      setInsightsLoading(false);
      return;
    }

    if (!hasLoadedOnceRef.current) {
      setInitialLoading(true);
      setInsightsLoading(true);
    } else {
      setRefreshing(true);
    }
    setSummaryError('');

    try {
      const [data, insightsRes] = await Promise.all([
        fetchShopSummary(accessToken),
        fetchProactiveInsightsApi(accessToken, { language }).catch(() => null),
      ]);
      setSummary(data);
      if (insightsRes) {
        setInsights(insightsRes);
      }
      hasLoadedOnceRef.current = true;
    } catch (err) {
      setSummaryError(
        err instanceof Error ? err.message : 'Could not load your shop dashboard right now.'
      );
    } finally {
      setInitialLoading(false);
      setInsightsLoading(false);
      setRefreshing(false);
    }
  }, [accessToken, language]);

  const handleAiPolishInsights = async () => {
    if (!accessToken) return;
    setPolishingInsights(true);
    try {
      const refreshed = await fetchProactiveInsightsApi(accessToken, {
        language,
        aiRephrase: true,
      });
      setInsights(refreshed);
    } catch {
      // Keep deterministic backend insights intact on any failure
    } finally {
      setPolishingInsights(false);
    }
  };

  useEffect(() => {
    void loadSummary();
  }, [loadSummary, refreshSignal]);

  useEffect(() => {
    const checkReminder = () => {
      setEodReminderDue(isEodReminderDueNow(shop?.id));
    };
    checkReminder();
    const timer = window.setInterval(checkReminder, 60_000);
    return () => window.clearInterval(timer);
  }, [shop?.id]);

  // Refresh quietly when returning to the browser tab
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && hasLoadedOnceRef.current) {
        void loadSummary();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [loadSummary]);

  const ownerFirstName = (shop?.owner_name ?? 'Owner').trim().split(/\s+/)[0] || 'Owner';
  const shopName = shop?.name ?? t.meta.brandName;
  const currency = shop?.currency ?? 'INR';
  const hour = new Date().getHours();
  const greetingPrefix =
    hour < 12
      ? t.dashboard.goodMorning
      : hour < 17
        ? t.dashboard.goodAfternoon
        : t.dashboard.goodEvening;
  const greetingHeadline = `${greetingPrefix}, ${ownerFirstName} 👋`;
  const voiceSample = t.voice.examples[0] ?? '';
  const todayFormatted = formatTodayDate(language);

  const formatTransactionTypeLabel = (type: string): string => {
    switch (type) {
      case 'sale':
        return t.voice.txTypes.sale;
      case 'purchase':
        return t.voice.txTypes.purchase;
      case 'expense':
        return t.voice.txTypes.expense;
      case 'credit_payment':
        return t.voice.txTypes.udhaar_payment;
      default:
        return t.common.item;
    }
  };

  const handleUndoLast = async () => {
    if (!accessToken) return;
    setUndoing(true);
    try {
      const res = await undoLastTransactionApi(accessToken);
      setUndoOpen(false);
      toast({
        variant: 'success',
        title: t.dashboard.undoSuccess,
        description: res.message,
      });
      await loadSummary();
    } catch (err) {
      toast({
        variant: 'error',
        title: t.common.somethingWentWrong,
        description: err instanceof Error ? err.message : t.common.tryAgain,
      });
    } finally {
      setUndoing(false);
    }
  };

  const todaySalesTotal = summary?.todaySalesTotal ?? 0;
  const todayCashReceived = summary?.todayCashReceived ?? todaySalesTotal;
  const todayCreditSalesTotal = summary?.todayCreditSalesTotal ?? 0;
  const totalUdhaarToCollect = summary?.totalUdhaarToCollect ?? 0;
  const todaySalesCount = summary?.todaySalesCount ?? 0;
  const todayPurchasesTotal = summary?.todayPurchasesTotal ?? 0;
  const todayPurchasesCount = summary?.todayPurchasesCount ?? 0;
  const todayExpensesTotal = summary?.todayExpensesTotal ?? 0;
  const todayExpensesCount = summary?.todayExpensesCount ?? 0;
  const totalExpenses14d = summary?.totalExpenses14d ?? 0;
  const todayCogs = summary?.todayCogs ?? 0;
  const estimatedGrossProfit = summary?.estimatedGrossProfit ?? 0;
  const totalInventoryValue = summary?.totalInventoryValue ?? 0;
  const totalProductsCount = summary?.totalProductsCount ?? 0;
  const lowStockCount = summary?.lowStockCount ?? 0;
  const lowStockProducts = summary?.lowStockProducts ?? [];
  const salesPerformance = summary?.salesPerformance ?? [];
  const weeklyRevenue = summary?.weeklyRevenue ?? [];
  const recentTransactions = summary?.recentTransactions ?? [];
  const activitySummary = summary?.activitySummary ?? {
    headline: t.dashboard.activitySummary.emptySummary,
    highlights: [t.dashboard.recentTransactions.emptyBody],
    todayEntriesCount: 0,
    weekSalesTotal: 0,
    previousWeekSalesTotal: 0,
    weekSalesDeltaPercent: null,
    topPaymentMethod: null,
    netCashFlowToday: 0,
    hasAnyActivity: false,
  };

  const isBrandNewShop = !initialLoading && !summaryError && !activitySummary.hasAnyActivity;

  const statCards = [
    {
      id: 'sales',
      label: t.dashboard.stats.todaySales,
      value: todaySalesTotal,
      format: 'currency' as const,
      meta:
        todaySalesCount > 0
          ? todayCreditSalesTotal > 0
            ? `${todaySalesCount} · ${formatCurrency(todayCashReceived, currency)} · ${t.common.paymentMethods.credit} ${formatCurrency(todayCreditSalesTotal, currency)}`
            : `${todaySalesCount} · ${t.dashboard.stats.todaySalesSub}`
          : t.dashboard.stats.todaySalesSub,
      icon: IndianRupee,
      to: '/sales',
      valueTone: 'default' as const,
      iconBg: 'bg-[#10B981]/12 text-[#047857] dark:text-[#34D399]',
    },
    {
      id: 'purchases',
      label: t.dashboard.stats.todayPurchases,
      value: todayPurchasesTotal,
      format: 'currency' as const,
      meta:
        todayPurchasesCount > 0
          ? `${todayPurchasesCount} · ${t.dashboard.stats.todayPurchasesSub}`
          : t.dashboard.stats.todayPurchasesSub,
      icon: ShoppingBag,
      to: '/purchases',
      valueTone: 'default' as const,
      iconBg: 'bg-[#F1F5F9] dark:bg-[#1D2939] text-[#101828] dark:text-[#E2E8F0]',
    },
    {
      id: 'expenses',
      label: t.dashboard.stats.todayExpenses,
      value: todayExpensesTotal,
      format: 'currency' as const,
      meta:
        todayExpensesCount > 0 || totalExpenses14d > 0
          ? `${todayExpensesCount} · 14d: ${formatCurrency(totalExpenses14d, currency)}`
          : t.dashboard.stats.todayExpensesSub,
      icon: Wallet,
      to: '/expenses',
      valueTone: 'default' as const,
      iconBg: 'bg-[#F1F5F9] dark:bg-[#1D2939] text-[#101828] dark:text-[#E2E8F0]',
    },
    {
      id: 'profit',
      label: t.dashboard.stats.grossProfit,
      value: estimatedGrossProfit,
      format: 'currency' as const,
      meta: `${t.dashboard.stats.grossProfitSub} (${formatCurrency(todayCogs, currency)})`,
      icon: TrendingUp,
      to: '/sales',
      valueTone:
        estimatedGrossProfit > 0
          ? ('emerald' as const)
          : estimatedGrossProfit < 0
            ? ('warning' as const)
            : ('default' as const),
      iconBg: 'bg-[#10B981]/12 text-[#047857] dark:text-[#34D399]',
    },
    {
      id: 'inventory',
      label: t.dashboard.stats.inventoryValue,
      value: totalInventoryValue,
      format: 'currency' as const,
      meta:
        totalProductsCount > 0
          ? `${totalProductsCount} · ${t.dashboard.stats.inventoryValueSub}`
          : t.dashboard.stats.inventoryValueSub,
      icon: Boxes,
      to: '/inventory',
      valueTone: 'default' as const,
      iconBg: 'bg-[#F1F5F9] dark:bg-[#1D2939] text-[#101828] dark:text-[#E2E8F0]',
    },
    {
      id: 'low-stock',
      label: t.dashboard.stats.lowStock,
      value: lowStockCount,
      format: 'integer' as const,
      meta:
        lowStockCount > 0
          ? `${lowStockCount} · ${t.dashboard.stats.lowStockSub}`
          : t.dashboard.stats.allHealthy,
      icon: lowStockCount > 0 ? AlertTriangle : CheckCircle2,
      to: '/inventory',
      valueTone: lowStockCount > 0 ? ('warning' as const) : ('default' as const),
      iconBg:
        lowStockCount > 0
          ? 'bg-amber-500/12 text-amber-700 dark:text-amber-400'
          : 'bg-[#10B981]/12 text-[#047857] dark:text-[#34D399]',
    },
  ];

  return (
    <div className="space-y-6 sm:space-y-7 pb-6">
      {/* 1. Friendly Greeting with Owner Name & Today's Date */}
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <p className="text-sm font-medium text-[#64748B] dark:text-[#94A3B8]">
            <span>{todayFormatted}</span>
            <span aria-hidden="true"> · </span>
            <span className="font-semibold text-[#1E293B] dark:text-[#E2E8F0]">{shopName}</span>
          </p>
          <h2 className="mt-1 text-2xl sm:text-[32px] font-extrabold tracking-tight leading-[1.24] text-[#101828] dark:text-[#F8FAFC] text-balance">
            {greetingHeadline}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Button
            variant="ghost"
            size="md"
            onClick={() => void loadSummary()}
            disabled={initialLoading || refreshing}
            aria-label={t.common.refresh}
            leftIcon={
              <RefreshCw
                className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            }
          >
            {t.common.refresh}
          </Button>
          <Button
            variant="secondary"
            size="md"
            leftIcon={<Volume2 className="h-4 w-4" />}
            onClick={() => setEodModalOpen(true)}
          >
            {t.insights.eodButton}
          </Button>
          <Button
            variant="primary"
            size="md"
            leftIcon={<Mic className="h-4 w-4" />}
            onClick={onOpenVoice}
          >
            {t.dashboard.recordByVoice}
          </Button>
        </div>
      </section>

      {/* Optional End-of-Day Summary Reminder Banner (shown when configured Settings time is reached) */}
      {eodReminderDue ? (
        <Card
          padding="md"
          className="border-[#10B981]/40 bg-emerald-50/70 dark:border-[#10B981]/30 dark:bg-emerald-950/25"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#10B981]/15 text-[#047857] dark:text-[#34D399]">
                <Volume2 className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-bold text-[#101828] dark:text-white">
                  {t.insights.reminderBannerTitle}
                </p>
                <p className="mt-0.5 text-xs text-[#475569] dark:text-slate-300">
                  {t.insights.reminderBannerBody}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Volume2 className="h-4 w-4" />}
                onClick={() => {
                  dismissEodReminderForToday(shop?.id);
                  setEodReminderDue(false);
                  setEodModalOpen(true);
                }}
              >
                {t.insights.reminderBannerListen}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  dismissEodReminderForToday(shop?.id);
                  setEodReminderDue(false);
                }}
              >
                {t.insights.reminderBannerDismiss}
              </Button>
            </div>
          </div>
        </Card>
      ) : null}

      {/* Error banner */}
      {summaryError ? (
        <Card
          padding="md"
          className="border-red-300 dark:border-red-500/40 bg-red-50/70 dark:bg-red-950/25"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 text-sm text-red-700 dark:text-red-300">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{summaryError}</span>
            </div>
            <Button variant="outline" size="sm" onClick={() => void loadSummary()}>
              {t.common.retry}
            </Button>
          </div>
        </Card>
      ) : null}

      {/* New Account Onboarding Empty State Banner */}
      {isBrandNewShop ? (
        <Card tone="navy" padding="lg">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-xl space-y-2">
              <h3 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white text-balance">
                {t.dashboard.recentTransactions.emptyTitle}
              </h3>
              <p className="text-sm leading-relaxed text-[#CBD5E1]">
                {t.dashboard.recentTransactions.emptyBody}
              </p>
              {voiceSample ? (
                <p className="pt-1 text-sm font-medium text-[#34D399]">“{voiceSample}”</p>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Button
                variant="primary"
                size="lg"
                leftIcon={<Mic className="h-4 w-4" />}
                onClick={onOpenVoice}
              >
                {t.dashboard.recentTransactions.emptyCta}
              </Button>
              <Link
                to="/inventory"
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[14px] border border-white/15 bg-white/10 px-4 text-sm font-semibold text-white whitespace-nowrap transition-colors hover:bg-white/15"
              >
                <PackagePlus className="h-4 w-4" aria-hidden="true" />
                <span>{t.inventory.addProduct}</span>
              </Link>
              <Link
                to="/sales"
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[14px] border border-white/15 px-4 text-sm font-semibold text-[#E2E8F0] whitespace-nowrap transition-colors hover:bg-white/10"
              >
                <PenLine className="h-4 w-4" aria-hidden="true" />
                <span>{t.ledger.sales.addButton}</span>
              </Link>
            </div>
          </div>
        </Card>
      ) : null}

      {/* 2. Bento KPI Grid — All 6 Real Financial & Stock Stat Cards */}
      <section aria-label="Shop key metrics">
        {initialLoading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 sm:gap-5">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 sm:gap-5">
            {statCards.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.id}
                  to={item.to}
                  className="group block rounded-[24px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#10B981]"
                >
                  <Card interactive padding="md" className="flex h-full flex-col justify-between">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm font-semibold text-[#64748B] dark:text-[#94A3B8]">
                        {item.label}
                      </span>
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] ${item.iconBg}`}
                      >
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                    </div>

                    <div className="mt-4">
                      <p
                        className={`text-[28px] sm:text-[30px] font-extrabold tracking-tight leading-tight ${
                          item.valueTone === 'emerald'
                            ? 'text-[#047857] dark:text-[#34D399]'
                            : item.valueTone === 'warning'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-[#101828] dark:text-[#F8FAFC]'
                        }`}
                      >
                        <AnimatedNumber
                          value={item.value}
                          format={item.format}
                          currency={currency}
                        />
                      </p>
                      <p className="mt-1.5 text-xs font-medium text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                        {item.meta}
                      </p>
                    </div>
                  </Card>
                </Link>
              );
            })}
          </div>
        )}

        {/* Voice Speed Stat Card (computed from real mic-press -> saved timestamps) */}
        {!initialLoading && (
          <div className="mt-4 sm:mt-5">
            <Link
              to="/"
              className="group block rounded-[24px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#10B981]"
            >
              <Card interactive padding="md">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-[#10B981]/12 text-[#047857] dark:text-[#34D399]">
                      <Zap className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#101828] dark:text-[#F8FAFC]">
                        {t.dashboard.stats.voiceSpeed}
                      </p>
                      <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
                        {summary?.voiceSpeedStats && summary.voiceSpeedStats.sampleCount > 0
                          ? `${t.dashboard.stats.voiceSpeedSub} · ${summary.voiceSpeedStats.sampleCount} ${t.dashboard.stats.voiceSpeedSamplesLabel}${
                              summary.voiceSpeedStats.lastSeconds !== null
                                ? ` · ${t.dashboard.stats.voiceSpeedLastLabel}: ${summary.voiceSpeedStats.lastSeconds.toFixed(1)} ${t.dashboard.stats.voiceSpeedSecondsUnit}`
                                : ''
                            }`
                          : t.dashboard.stats.voiceSpeedEmpty}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-baseline gap-1.5 sm:text-right shrink-0 pl-[58px] sm:pl-0">
                    <span className="text-[28px] sm:text-[30px] font-extrabold tracking-tight tabular-nums text-[#047857] dark:text-[#34D399]">
                      {summary?.voiceSpeedStats?.averageSeconds !== null &&
                      summary?.voiceSpeedStats?.averageSeconds !== undefined
                        ? `${summary.voiceSpeedStats.averageSeconds.toFixed(1)}${
                            t.dashboard.stats.voiceSpeedSecondsUnit === 's' ? 's' : ''
                          }`
                        : '—'}
                    </span>
                    {summary?.voiceSpeedStats?.averageSeconds !== null &&
                      summary?.voiceSpeedStats?.averageSeconds !== undefined &&
                      t.dashboard.stats.voiceSpeedSecondsUnit !== 's' && (
                        <span className="text-sm font-bold text-[#047857] dark:text-[#34D399]">
                          {t.dashboard.stats.voiceSpeedSecondsUnit}
                        </span>
                      )}
                  </div>
                </div>
              </Card>
            </Link>
          </div>
        )}
      </section>

      {/* 2B. Proactive Insights Panel (Backend-Computed Real Metrics) */}
      <ProactiveInsightsPanel
        insights={insights}
        loading={insightsLoading}
        polishing={polishingInsights}
        shopName={shopName}
        currency={currency}
        onAiPolish={() => void handleAiPolishInsights()}
      />

      {/* 3. Bento Charts Row — Sales Performance + Weekly Revenue */}
      <section
        aria-label="Sales and revenue charts"
        className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12 items-stretch"
      >
        <div className="lg:col-span-7">
          <SalesPerformanceChart
            data={salesPerformance}
            currency={currency}
            loading={initialLoading}
            onOpenVoice={onOpenVoice}
          />
        </div>
        <div className="lg:col-span-5">
          <WeeklyRevenueChart
            data={weeklyRevenue}
            weekSalesTotal={activitySummary.weekSalesTotal}
            weekDeltaPercent={activitySummary.weekSalesDeltaPercent}
            currency={currency}
            loading={initialLoading}
          />
        </div>
      </section>

      {/* 4. Bento Activity Row — Recent Transactions + Business Activity Summary */}
      <section
        aria-label="Recent transactions and business activity summary"
        className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12 items-stretch"
      >
        {/* Recent Transactions List */}
        <Card padding="lg" className="lg:col-span-7 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E2E8F0] dark:border-[#263449]">
            <div>
              <h3 className="text-base font-bold text-[#101828] dark:text-[#F8FAFC]">
                {t.dashboard.recentTransactions.title}
              </h3>
              <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
                {t.dashboard.subtitle}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {recentTransactions.length > 0 ? (
                <Button
                  variant="ghost"
                  size="sm"
                  leftIcon={<Undo2 className="h-3.5 w-3.5" />}
                  onClick={() => setUndoOpen(true)}
                >
                  {t.common.undoLast}
                </Button>
              ) : null}
              <Link
                to="/sales"
                className="inline-flex min-h-[40px] items-center gap-1 text-sm font-semibold text-[#059669] dark:text-[#34D399] hover:underline whitespace-nowrap"
              >
                <span>{t.dashboard.recentTransactions.viewAll}</span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>

          {initialLoading ? (
            <div className="divide-y divide-[#E2E8F0] dark:divide-[#263449] pt-2">
              <SkeletonRow />
              <SkeletonRow />
              <SkeletonRow />
            </div>
          ) : recentTransactions.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
              <p className="text-base font-bold text-[#101828] dark:text-[#F8FAFC]">
                {t.dashboard.recentTransactions.emptyTitle}
              </p>
              <p className="mt-1 max-w-sm text-sm text-[#64748B] dark:text-[#94A3B8]">
                {t.dashboard.recentTransactions.emptyBody}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<Mic className="h-4 w-4" />}
                  onClick={onOpenVoice}
                >
                  {t.dashboard.recentTransactions.emptyCta}
                </Button>
                <Link
                  to="/sales"
                  className="inline-flex min-h-[40px] items-center justify-center rounded-[12px] border border-[#E2E8F0] dark:border-[#263449] px-3.5 text-sm font-semibold text-[#101828] dark:text-[#F8FAFC] hover:bg-slate-50 dark:hover:bg-[#1D2939]"
                >
                  {t.ledger.sales.addButton}
                </Link>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0] dark:divide-[#263449]">
              {recentTransactions.slice(0, 7).map((txn) => {
                const isInflow = txn.direction === 'in';
                return (
                  <div
                    key={txn.id}
                    className="flex items-center justify-between gap-3 py-3.5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                          isInflow
                            ? 'bg-[#10B981]/12 text-[#047857] dark:text-[#34D399]'
                            : 'bg-[#F1F5F9] dark:bg-[#1D2939] text-[#475569] dark:text-[#CBD5E1]'
                        }`}
                      >
                        {isInflow ? (
                          <ArrowDownLeft className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-[#101828] dark:text-[#F8FAFC]">
                          {txn.description}
                        </p>
                        <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                          <span>{formatTransactionTypeLabel(txn.type)}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{formatPaymentMethod(txn.payment_method, language)}</span>
                          {txn.occurred_at ? (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>{formatDateTime(txn.occurred_at, language)}</span>
                            </>
                          ) : null}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`shrink-0 text-sm font-extrabold tabular-nums whitespace-nowrap ${
                        isInflow
                          ? 'text-[#047857] dark:text-[#34D399]'
                          : 'text-[#101828] dark:text-[#F8FAFC]'
                      }`}
                    >
                      {isInflow ? '+' : '−'}
                      {formatCurrency(txn.amount, currency)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {/* Short Business Activity Summary Bento Card */}
        <Card
          tone="navy"
          padding="lg"
          className="lg:col-span-5 flex flex-col justify-between gap-6"
        >
          <div>
            <p className="text-xs font-semibold text-[#34D399]">
              {t.dashboard.activitySummary.title}
            </p>
            {initialLoading ? (
              <div className="mt-3 space-y-2.5">
                <div className="h-6 w-5/6 rounded-lg bg-white/10 animate-pulse" />
                <div className="h-4 w-2/3 rounded-lg bg-white/10 animate-pulse" />
              </div>
            ) : (
              <>
                <h3 className="mt-2 text-lg sm:text-xl font-bold leading-snug text-white text-balance">
                  {activitySummary.hasAnyActivity
                    ? activitySummary.headline
                    : t.dashboard.activitySummary.emptySummary}
                </h3>

                <div className="mt-5 grid grid-cols-2 gap-4 border-y border-white/10 py-4">
                  <div>
                    <p className="text-xs font-medium text-[#94A3B8]">
                      {t.dashboard.activitySummary.netTodayLabel}
                    </p>
                    <p
                      className={`mt-1 text-xl font-extrabold tracking-tight ${
                        activitySummary.netCashFlowToday >= 0
                          ? 'text-[#34D399]'
                          : 'text-amber-300'
                      }`}
                    >
                      <AnimatedNumber
                        value={activitySummary.netCashFlowToday}
                        currency={currency}
                      />
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-[#94A3B8]">
                      {t.dashboard.activitySummary.itemsSoldLabel}
                    </p>
                    <p className="mt-1 text-xl font-extrabold tracking-tight text-white">
                      <AnimatedNumber
                        value={activitySummary.todayEntriesCount}
                        format="integer"
                      />
                    </p>
                  </div>
                </div>

                <ul className="mt-4 space-y-2.5 text-sm leading-relaxed text-[#CBD5E1]">
                  {activitySummary.highlights.map((line) => (
                    <li key={line} className="flex items-start gap-2.5">
                      <span className="font-semibold text-[#34D399]" aria-hidden="true">
                        —
                      </span>
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>

          <div className="space-y-2.5 pt-2">
            {totalUdhaarToCollect > 0 ? (
              <Link
                to="/khata"
                className="flex min-h-[44px] items-center justify-between rounded-[14px] border border-[#10B981]/30 bg-[#10B981]/15 px-3.5 text-sm font-semibold text-[#34D399] transition-colors hover:bg-[#10B981]/20"
              >
                <span>{t.dashboard.stats.udhaarToCollect}</span>
                <span className="tabular-nums font-extrabold">
                  {formatCurrency(totalUdhaarToCollect, currency)} →
                </span>
              </Link>
            ) : null}
            <div className="grid grid-cols-2 gap-2.5">
              <Link
                to="/billing"
                className="inline-flex min-h-[44px] items-center justify-center rounded-[14px] bg-white/10 px-3.5 text-sm font-semibold text-white whitespace-nowrap transition-colors hover:bg-white/15"
              >
                {t.nav.routes.billing.label}
              </Link>
              <Link
                to="/khata"
                className="inline-flex min-h-[44px] items-center justify-center rounded-[14px] border border-white/15 px-3.5 text-sm font-semibold text-[#E2E8F0] whitespace-nowrap transition-colors hover:bg-white/10"
              >
                {t.nav.routes.khata.label}
              </Link>
            </div>
          </div>
        </Card>
      </section>

      {/* 5. Low-Stock Watchlist (Always shown when items exist or inventory is empty) */}
      <section aria-label={t.dashboard.lowStockWatchlist.title}>
        <Card padding="lg">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-[#E2E8F0] dark:border-[#263449]">
            <div className="flex items-center gap-2.5">
              {lowStockCount > 0 ? (
                <AlertTriangle
                  className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400"
                  aria-hidden="true"
                />
              ) : (
                <CheckCircle2
                  className="h-5 w-5 shrink-0 text-[#10B981]"
                  aria-hidden="true"
                />
              )}
              <div>
                <h3 className="text-base font-bold text-[#101828] dark:text-[#F8FAFC]">
                  {t.dashboard.lowStockWatchlist.title}
                </h3>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                  {t.dashboard.stats.lowStockSub}
                </p>
              </div>
            </div>

            <Link
              to="/inventory"
              className="inline-flex min-h-[40px] items-center gap-1 text-sm font-semibold text-[#059669] dark:text-[#34D399] hover:underline whitespace-nowrap"
            >
              <span>{t.dashboard.lowStockWatchlist.manageInventory}</span>
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          {initialLoading ? (
            <div className="divide-y divide-[#E2E8F0] dark:divide-[#263449] pt-2">
              <SkeletonRow />
              <SkeletonRow />
            </div>
          ) : lowStockProducts.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm font-bold text-[#101828] dark:text-[#F8FAFC]">
                {totalProductsCount === 0
                  ? t.inventory.emptyTitle
                  : t.dashboard.lowStockWatchlist.emptyTitle}
              </p>
              <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
                {totalProductsCount === 0
                  ? t.inventory.emptyBody
                  : t.dashboard.lowStockWatchlist.emptyBody}
              </p>
              {totalProductsCount === 0 ? (
                <Link
                  to="/inventory"
                  className="mt-3 inline-flex min-h-[44px] items-center justify-center rounded-[14px] bg-[#10B981] px-4 text-sm font-semibold text-white hover:bg-[#059669]"
                >
                  {t.inventory.addProduct}
                </Link>
              ) : null}
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0] dark:divide-[#263449]">
              {lowStockProducts.slice(0, 6).map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-4 py-3.5"
                >
                  <div className="min-w-0">
                    <p className="text-[15px] font-bold text-[#101828] dark:text-[#F8FAFC] truncate">
                      {item.name}
                    </p>
                    <p className="text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                      {item.category} · {t.dashboard.lowStockWatchlist.minLabel}:{' '}
                      {item.low_stock_threshold} {item.unit}
                    </p>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <span
                      className={`text-sm font-extrabold tabular-nums whitespace-nowrap ${
                        item.available_stock <= 0
                          ? 'text-red-700 dark:text-red-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {item.available_stock} {item.unit} {t.dashboard.lowStockWatchlist.leftLabel}
                    </span>
                    <Link
                      to="/purchases"
                      className="inline-flex min-h-[40px] items-center justify-center rounded-[12px] border border-[#E2E8F0] dark:border-[#263449] px-3.5 text-xs font-semibold text-[#101828] dark:text-[#F8FAFC] whitespace-nowrap hover:bg-slate-50 dark:hover:bg-[#1D2939]"
                    >
                      {t.ledger.purchases.addButton}
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </section>

      {/* Undo Last Entry Confirmation Modal */}
      <Modal
        open={undoOpen}
        onClose={() => setUndoOpen(false)}
        title={t.common.confirmUndoTitle}
        description={t.ledger.deleteConfirmBody}
        footer={
          <>
            <Button variant="ghost" onClick={() => setUndoOpen(false)} disabled={undoing}>
              {t.common.cancel}
            </Button>
            <Button
              variant="danger"
              loading={undoing}
              leftIcon={<Undo2 className="h-4 w-4" />}
              onClick={() => void handleUndoLast()}
            >
              {t.common.yesUndo}
            </Button>
          </>
        }
      >
        <p className="text-sm text-[#475569] dark:text-slate-300">
          {interpolate('{msg}', { msg: t.ledger.deleteConfirmBody })}
        </p>
      </Modal>

      {/* Spoken End-of-Day Summary Modal */}
      <EndOfDaySummaryModal
        open={eodModalOpen}
        onClose={() => setEodModalOpen(false)}
        accessToken={accessToken}
        currency={currency}
      />
    </div>
  );
}
