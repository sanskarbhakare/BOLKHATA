import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  BookUser,
  Boxes,
  IndianRupee,
  LayoutDashboard,
  Mic,
  RefreshCw,
  TrendingUp,
  Volume2,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { AnimatedNumber } from '../components/dashboard/AnimatedNumber';
import { EndOfDaySummaryModal } from '../components/dashboard/EndOfDaySummaryModal';
import {
  Button,
  Card,
  SkeletonCard,
  SkeletonRow,
  type ShopLanguage,
} from '../design-system';
import { getDateLocale, useTranslation } from '../i18n';
import { fetchShopSummary, type ShopSummaryResponse } from '../services/api';
import { formatCurrency, formatDateTime, formatPaymentMethod } from '../utils/format';

export interface TodayPageProps {
  onOpenVoice: () => void;
  refreshSignal: number;
}

function formatTodayHeadingDate(lang: ShopLanguage): string {
  const locale = getDateLocale(lang);
  try {
    return new Date().toLocaleDateString(locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
  } catch {
    return new Date().toLocaleDateString('en-IN', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
  }
}

export function TodayPage({ onOpenVoice, refreshSignal }: TodayPageProps) {
  const { language, t } = useTranslation();
  const { accessToken, shop } = useAuth();

  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState<ShopSummaryResponse | null>(null);
  const [eodModalOpen, setEodModalOpen] = useState(false);
  const hasLoadedOnceRef = useRef(false);

  const loadSummary = useCallback(async () => {
    if (!accessToken) {
      setInitialLoading(false);
      return;
    }

    if (!hasLoadedOnceRef.current) {
      setInitialLoading(true);
    } else {
      setRefreshing(true);
    }
    setError('');

    try {
      const data = await fetchShopSummary(accessToken);
      setSummary(data);
      hasLoadedOnceRef.current = true;
    } catch (err) {
      setError(err instanceof Error ? err.message : t.dashboard.loadError);
    } finally {
      setInitialLoading(false);
      setRefreshing(false);
    }
  }, [accessToken, t.dashboard.loadError]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary, refreshSignal]);

  const currency = summary?.shop?.currency ?? shop?.currency ?? 'INR';
  const todaySales = summary?.todaySalesTotal ?? 0;
  const estimatedProfit = summary?.estimatedGrossProfit ?? 0;
  const pendingKhata = summary?.totalUdhaarToCollect ?? 0;
  const lowStockCount = summary?.lowStockCount ?? 0;
  const recentEntries = (summary?.recentTransactions ?? []).slice(0, 4);
  const todayEntriesCount = summary?.activitySummary?.todayEntriesCount ?? 0;

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header */}
      <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[#059669] dark:text-[#34D399]">
            {formatTodayHeadingDate(language)}
          </p>
          <h2 className="mt-0.5 text-2xl font-extrabold tracking-tight text-[#101828] dark:text-[#F8FAFC] sm:text-3xl">
            {t.today.title}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-[#475569] dark:text-[#94A3B8]">
            {t.today.subtitle}
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadSummary()}
            disabled={refreshing}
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
            size="sm"
            onClick={() => setEodModalOpen(true)}
            leftIcon={<Volume2 className="h-4 w-4" aria-hidden="true" />}
          >
            {t.today.eodSummaryCta}
          </Button>
        </div>
      </section>

      {/* Error banner */}
      {error && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-[20px] border border-red-200 bg-red-50/90 p-4 text-red-900 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
            <p className="text-sm font-medium">{error}</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => void loadSummary()}>
            {t.common.retry}
          </Button>
        </div>
      )}

      {/* Three Big Numbers */}
      {initialLoading ? (
        <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </section>
      ) : (
        <section
          aria-label={t.today.title}
          className="grid grid-cols-1 gap-4 md:grid-cols-3"
        >
          {/* 1. Today's Sales */}
          <Link
            to="/sales"
            className="group block rounded-[24px] bg-[#101828] p-6 text-white shadow-[0_18px_38px_-16px_rgba(16,24,40,0.45)] transition-transform duration-150 hover:-translate-y-0.5 active:scale-[0.985] motion-reduce:transition-none motion-reduce:transform-none dark:border dark:border-[#10B981]/30 dark:bg-[#162033]"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-semibold text-slate-300">
                {t.today.salesLabel}
              </span>
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#10B981]/20 text-[#34D399]">
                <IndianRupee className="h-5 w-5" aria-hidden="true" />
              </span>
            </div>
            <p className="mt-4 text-4xl font-extrabold tracking-tight tabular-nums text-white sm:text-[42px]">
              <AnimatedNumber value={todaySales} currency={currency} />
            </p>
            <div className="mt-4 flex items-center justify-between text-xs font-semibold text-slate-300">
              <span>{t.today.salesHint}</span>
              <ArrowRight className="h-4 w-4 text-[#34D399] transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
            </div>
          </Link>

          {/* 2. Estimated Profit */}
          <Link
            to="/reports"
            className="group block rounded-[24px] border border-[#E2E8F0] bg-white p-6 shadow-[0_12px_30px_-16px_rgba(16,24,40,0.12)] transition-transform duration-150 hover:-translate-y-0.5 active:scale-[0.985] motion-reduce:transition-none motion-reduce:transform-none dark:border-[#263449] dark:bg-[#162033]"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-semibold text-[#475569] dark:text-[#CBD5E1]">
                {t.today.profitLabel}
              </span>
              <span
                className={`flex h-11 w-11 items-center justify-center rounded-2xl ${
                  estimatedProfit >= 0
                    ? 'bg-[#10B981]/15 text-[#059669] dark:text-[#34D399]'
                    : 'bg-[#F59E0B]/15 text-[#B45309] dark:text-[#FBBF24]'
                }`}
              >
                <TrendingUp className="h-5 w-5" aria-hidden="true" />
              </span>
            </div>
            <p
              className={`mt-4 text-4xl font-extrabold tracking-tight tabular-nums sm:text-[42px] ${
                estimatedProfit >= 0
                  ? 'text-[#047857] dark:text-[#34D399]'
                  : 'text-[#B45309] dark:text-[#FBBF24]'
              }`}
            >
              <AnimatedNumber value={estimatedProfit} currency={currency} />
            </p>
            <div className="mt-4 flex items-center justify-between text-xs font-semibold text-[#64748B] dark:text-[#94A3B8]">
              <span>{t.today.profitHint}</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
            </div>
          </Link>

          {/* 3. Pending Khata */}
          <Link
            to="/khata"
            className="group block rounded-[24px] border border-[#E2E8F0] bg-white p-6 shadow-[0_12px_30px_-16px_rgba(16,24,40,0.12)] transition-transform duration-150 hover:-translate-y-0.5 active:scale-[0.985] motion-reduce:transition-none motion-reduce:transform-none dark:border-[#263449] dark:bg-[#162033]"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-semibold text-[#475569] dark:text-[#CBD5E1]">
                {t.today.pendingKhataLabel}
              </span>
              <span
                className={`flex h-11 w-11 items-center justify-center rounded-2xl ${
                  pendingKhata > 0
                    ? 'bg-[#F59E0B]/15 text-[#B45309] dark:text-[#FBBF24]'
                    : 'bg-[#10B981]/15 text-[#059669] dark:text-[#34D399]'
                }`}
              >
                <BookUser className="h-5 w-5" aria-hidden="true" />
              </span>
            </div>
            <p
              className={`mt-4 text-4xl font-extrabold tracking-tight tabular-nums sm:text-[42px] ${
                pendingKhata > 0
                  ? 'text-[#B45309] dark:text-[#FBBF24]'
                  : 'text-[#101828] dark:text-[#F8FAFC]'
              }`}
            >
              <AnimatedNumber value={pendingKhata} currency={currency} />
            </p>
            <div className="mt-4 flex items-center justify-between text-xs font-semibold text-[#64748B] dark:text-[#94A3B8]">
              <span>
                {pendingKhata > 0 ? t.today.pendingKhataHint : t.today.allSettledHint}
              </span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
            </div>
          </Link>
        </section>
      )}

      {/* Primary Quick Actions */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Button
          variant="primary"
          size="lg"
          fullWidth
          onClick={onOpenVoice}
          leftIcon={<Mic className="h-5 w-5" aria-hidden="true" />}
        >
          {t.today.speakEntryCta}
        </Button>

        <Link
          to="/dashboard"
          className="flex min-h-[52px] items-center justify-between gap-3 rounded-[16px] border border-[#E2E8F0] bg-white px-4 py-3 text-sm font-bold text-[#101828] shadow-xs transition-transform duration-150 hover:bg-[#F8FAFC] active:scale-[0.98] motion-reduce:transition-none dark:border-[#263449] dark:bg-[#162033] dark:text-[#F8FAFC] dark:hover:bg-[#1D2939]"
        >
          <span className="flex items-center gap-2.5">
            <LayoutDashboard className="h-5 w-5 text-[#10B981]" aria-hidden="true" />
            <span>{t.today.viewDashboardCta}</span>
          </span>
          <ArrowRight className="h-4 w-4 text-[#64748B]" aria-hidden="true" />
        </Link>

        <Link
          to="/inventory"
          className="flex min-h-[52px] items-center justify-between gap-3 rounded-[16px] border border-[#E2E8F0] bg-white px-4 py-3 text-sm font-bold text-[#101828] shadow-xs transition-transform duration-150 hover:bg-[#F8FAFC] active:scale-[0.98] motion-reduce:transition-none dark:border-[#263449] dark:bg-[#162033] dark:text-[#F8FAFC] dark:hover:bg-[#1D2939]"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Boxes
              className={`h-5 w-5 shrink-0 ${
                lowStockCount > 0 ? 'text-[#F59E0B]' : 'text-[#10B981]'
              }`}
              aria-hidden="true"
            />
            <span className="truncate">
              {lowStockCount > 0
                ? `${lowStockCount} ${t.today.lowStockAlert}`
                : t.today.allStockHealthy}
            </span>
          </span>
          <ArrowRight className="h-4 w-4 shrink-0 text-[#64748B]" aria-hidden="true" />
        </Link>
      </section>

      {/* Recent Entries or Friendly Empty State */}
      <Card padding="lg">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-lg font-bold text-[#101828] dark:text-[#F8FAFC]">
              {t.today.recentHeading}
            </h3>
            {todayEntriesCount > 0 && (
              <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                {todayEntriesCount} {t.today.entriesTodayLabel}
              </p>
            )}
          </div>
          <Link
            to="/history"
            className="inline-flex min-h-[40px] items-center gap-1 rounded-xl px-3 text-sm font-semibold text-[#059669] hover:bg-[#10B981]/10 dark:text-[#34D399]"
          >
            <span>{t.today.viewHistoryCta}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        {initialLoading ? (
          <div className="space-y-3">
            <SkeletonRow />
            <SkeletonRow />
            <SkeletonRow />
          </div>
        ) : recentEntries.length === 0 ? (
          <div className="rounded-[18px] border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-5 py-8 text-center dark:border-[#334155] dark:bg-[#101828]/50">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#10B981]/15 text-[#059669] dark:text-[#34D399]">
              <Mic className="h-6 w-6" aria-hidden="true" />
            </span>
            <h4 className="mt-3 text-base font-bold text-[#101828] dark:text-[#F8FAFC]">
              {t.today.emptyTitle}
            </h4>
            <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-[#475569] dark:text-[#94A3B8]">
              {t.today.emptyBody}
            </p>
            <div className="mt-5 flex justify-center">
              <Button
                variant="primary"
                onClick={onOpenVoice}
                leftIcon={<Mic className="h-4 w-4" />}
              >
                {t.today.speakEntryCta}
              </Button>
            </div>
          </div>
        ) : (
          <ul className="divide-y divide-[#E2E8F0] dark:divide-[#263449]">
            {recentEntries.map((tx) => {
              const isInflow = tx.direction === 'in';
              return (
                <li
                  key={tx.id}
                  className="flex items-center justify-between gap-3 py-3.5 first:pt-1 last:pb-1"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        isInflow
                          ? 'bg-[#10B981]/12 text-[#059669] dark:text-[#34D399]'
                          : 'bg-[#F59E0B]/12 text-[#B45309] dark:text-[#FBBF24]'
                      }`}
                    >
                      {isInflow ? (
                        <ArrowDownLeft className="h-5 w-5" aria-hidden="true" />
                      ) : (
                        <ArrowUpRight className="h-5 w-5" aria-hidden="true" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[#101828] dark:text-[#F8FAFC]">
                        {tx.description}
                      </p>
                      <p className="truncate text-xs text-[#64748B] dark:text-[#94A3B8]">
                        {formatPaymentMethod(tx.payment_method, language)} ·{' '}
                        {formatDateTime(tx.occurred_at, language)}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 text-base font-extrabold tabular-nums ${
                      isInflow
                        ? 'text-[#047857] dark:text-[#34D399]'
                        : 'text-[#101828] dark:text-[#F8FAFC]'
                    }`}
                  >
                    {isInflow ? '+' : '-'}
                    {formatCurrency(tx.amount, currency)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <EndOfDaySummaryModal
        open={eodModalOpen}
        onClose={() => setEodModalOpen(false)}
        accessToken={accessToken}
        currency={currency}
      />
    </div>
  );
}
