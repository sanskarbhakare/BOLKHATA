import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BookUser,
  Boxes,
  CheckCircle2,
  Flame,
  Lightbulb,
  MessageCircle,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { Button, Card, SkeletonRow, type ShopLanguage } from '../../design-system';
import { useTranslation } from '../../i18n';
import type { ShopProactiveInsightsResponse } from '../../services/api';
import { buildWhatsAppUdhaarReminderUrl } from '../../utils/exportUtils';
import { formatCurrency } from '../../utils/format';

export interface ProactiveInsightsPanelProps {
  insights: ShopProactiveInsightsResponse | null;
  loading: boolean;
  polishing: boolean;
  shopName: string;
  currency: string;
  onAiPolish: () => void;
}

export function ProactiveInsightsPanel({
  insights,
  loading,
  polishing,
  shopName,
  currency,
  onAiPolish,
}: ProactiveInsightsPanelProps) {
  const { language, t } = useTranslation();
  const [reminderLang, setReminderLang] = useState<ShopLanguage>(language);

  useEffect(() => {
    setReminderLang(language);
  }, [language]);

  const weekday = insights?.weekdayComparison;
  const restockNow = insights?.restockNow ?? [];
  const stockRunway = insights?.stockRunway ?? [];
  const bestSellers = insights?.bestSellersWeek ?? [];
  const khata = insights?.khata;
  const plainLines = insights?.insights ?? [];

  return (
    <section aria-label={t.insights.title} className="space-y-4">
      <Card padding="lg" className="space-y-5">
        {/* Panel Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-[#E2E8F0] dark:border-[#263449]">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-[#10B981]/12 text-[#047857] dark:text-[#34D399]">
              <Lightbulb className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-base sm:text-lg font-extrabold tracking-tight text-[#101828] dark:text-[#F8FAFC]">
                {t.insights.title}
              </h3>
              <p className="mt-0.5 text-xs sm:text-sm text-[#64748B] dark:text-[#94A3B8]">
                {insights?.aiRephrased
                  ? t.insights.aiPolishedNote
                  : t.insights.backendGroundedNote}
              </p>
            </div>
          </div>

          <Button
            variant="outline"
            size="sm"
            loading={polishing}
            disabled={loading || !insights}
            leftIcon={<Sparkles className="h-3.5 w-3.5" />}
            onClick={onAiPolish}
          >
            {polishing ? t.insights.aiPolishing : t.insights.aiPolishButton}
          </Button>
        </div>

        {/* Plain-language top takeaway lines */}
        {loading ? (
          <div className="space-y-2.5">
            <SkeletonRow />
            <SkeletonRow />
          </div>
        ) : plainLines.length > 0 ? (
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {plainLines.map((line) => (
              <div
                key={line.id}
                className={`flex items-start gap-2.5 rounded-2xl border p-3.5 text-sm leading-relaxed ${
                  line.tone === 'warning'
                    ? 'border-amber-500/35 bg-amber-50/70 text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/20 dark:text-amber-100'
                    : line.tone === 'positive'
                      ? 'border-[#10B981]/30 bg-emerald-50/60 text-[#064E3B] dark:border-[#10B981]/25 dark:bg-emerald-950/20 dark:text-emerald-100'
                      : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#1E293B] dark:border-[#263449] dark:bg-[#101828] dark:text-slate-200'
                }`}
              >
                {line.tone === 'warning' ? (
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
                    aria-hidden="true"
                  />
                ) : line.tone === 'positive' ? (
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]"
                    aria-hidden="true"
                  />
                ) : (
                  <Lightbulb
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#64748B] dark:text-slate-400"
                    aria-hidden="true"
                  />
                )}
                <span>{line.text}</span>
              </div>
            ))}
          </div>
        ) : null}

        {/* Detailed 4-card breakdown */}
        {!loading && insights ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* 1. Today vs Same Weekday Last Week */}
            <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#263449] bg-[#F8FAFC] dark:bg-[#101828] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                  {t.insights.weekdayTitle}
                </p>
                <TrendingUp className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
              </div>

              {weekday && weekday.hasEnoughData && weekday.percentChange !== null ? (
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <p className="text-2xl font-extrabold tabular-nums text-[#101828] dark:text-white">
                      {formatCurrency(weekday.todaySales, currency)}
                    </p>
                    <p className="mt-0.5 text-xs text-[#64748B] dark:text-slate-400 tabular-nums">
                      {t.insights.lastWeekLabel}: {formatCurrency(weekday.lastWeekSameDaySales, currency)}
                    </p>
                  </div>
                  <div
                    className={`inline-flex items-center gap-1 text-base font-extrabold tabular-nums ${
                      weekday.percentChange >= 0
                        ? 'text-[#059669] dark:text-[#34D399]'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {weekday.percentChange >= 0 ? (
                      <ArrowUpRight className="h-5 w-5" aria-hidden="true" />
                    ) : (
                      <ArrowDownRight className="h-5 w-5" aria-hidden="true" />
                    )}
                    <span>
                      {weekday.percentChange > 0 ? '+' : ''}
                      {weekday.percentChange}%
                    </span>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-[#64748B] dark:text-slate-400">
                  {t.insights.noWeekdayBaseline}
                </p>
              )}
            </div>

            {/* 2. Best-Selling Products This Week */}
            <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#263449] bg-[#F8FAFC] dark:bg-[#101828] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                  {t.insights.bestSellersTitle}
                </p>
                <Flame className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
              </div>

              {bestSellers.length === 0 ? (
                <p className="text-sm text-[#64748B] dark:text-slate-400">
                  {t.insights.noBestSellersYet}
                </p>
              ) : (
                <div className="divide-y divide-[#E2E8F0] dark:divide-[#263449]">
                  {bestSellers.slice(0, 4).map((prod, idx) => (
                    <div
                      key={`${prod.productId ?? prod.name}-${idx}`}
                      className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[#101828] dark:text-white">
                          {idx + 1}. {prod.name}
                        </p>
                        <p className="text-xs text-[#64748B] dark:text-slate-400 tabular-nums">
                          {prod.quantitySold} {prod.unit}
                        </p>
                      </div>
                      <span className="shrink-0 font-bold tabular-nums text-[#059669] dark:text-[#34D399]">
                        {formatCurrency(prod.revenue, currency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 3. Stock Runway (Days Left) & Items to Restock Now */}
            <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#263449] bg-[#F8FAFC] dark:bg-[#101828] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                  {restockNow.length > 0 ? t.insights.restockNowTitle : t.insights.stockRunwayTitle}
                </p>
                <Link
                  to="/inventory"
                  className="text-xs font-semibold text-[#059669] dark:text-[#34D399] hover:underline"
                >
                  {t.dashboard.lowStockWatchlist.manageInventory} →
                </Link>
              </div>

              {stockRunway.length === 0 ? (
                <p className="text-sm text-[#64748B] dark:text-slate-400">
                  {t.insights.allStockHealthy}
                </p>
              ) : (
                <div className="divide-y divide-[#E2E8F0] dark:divide-[#263449]">
                  {(restockNow.length > 0 ? restockNow : stockRunway).slice(0, 4).map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[#101828] dark:text-white">
                          {item.name}
                        </p>
                        <p className="text-xs text-[#64748B] dark:text-slate-400 tabular-nums">
                          {item.availableStock} {item.unit}
                          {item.dailySalesRate !== null
                            ? ` · ~${item.dailySalesRate} ${item.unit}${t.insights.perDaySuffix}`
                            : ''}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 text-xs font-extrabold tabular-nums ${
                          item.availableStock <= 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : item.needsRestockNow
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-[#059669] dark:text-[#34D399]'
                        }`}
                      >
                        {item.availableStock <= 0
                          ? t.insights.outOfStockLabel
                          : item.estimatedDaysLeft !== null
                            ? `~${item.estimatedDaysLeft} ${t.insights.daysLeftLabel}`
                            : t.insights.noRateDataLabel}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 4. Total Khata & Customers with Oldest Dues + One-tap WhatsApp Reminder */}
            <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#263449] bg-[#F8FAFC] dark:bg-[#101828] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <BookUser className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
                  <p className="text-xs font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                    {t.insights.khataTitle}
                  </p>
                </div>

                {khata && khata.oldestDues.length > 0 && (
                  <div className="flex items-center gap-1 text-xs">
                    {(
                      [
                        { id: 'mr', label: 'मराठी' },
                        { id: 'hi', label: 'हिन्दी' },
                        { id: 'en', label: 'EN' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setReminderLang(opt.id)}
                        className={`min-h-[28px] rounded-lg px-2 font-semibold transition-colors ${
                          reminderLang === opt.id
                            ? 'bg-[#101828] text-white dark:bg-[#10B981] dark:text-[#101828]'
                            : 'text-[#64748B] hover:text-[#101828] dark:text-slate-400 dark:hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {!khata || khata.totalToCollect <= 0 ? (
                <div className="flex items-center gap-2 text-sm text-[#059669] dark:text-[#34D399]">
                  <Boxes className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{t.insights.noPendingKhata}</span>
                </div>
              ) : (
                <>
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-xl font-extrabold tabular-nums text-[#101828] dark:text-white">
                      {formatCurrency(khata.totalToCollect, currency)}
                    </p>
                    <Link
                      to="/khata"
                      className="text-xs font-semibold text-[#059669] dark:text-[#34D399] hover:underline"
                    >
                      {t.nav.routes.khata.label} →
                    </Link>
                  </div>

                  <div className="divide-y divide-[#E2E8F0] dark:divide-[#263449]">
                    {khata.oldestDues.slice(0, 3).map((cust) => (
                      <div
                        key={cust.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-[#101828] dark:text-white">
                            {cust.name}
                          </p>
                          <p className="text-xs text-[#64748B] dark:text-slate-400 tabular-nums">
                            {formatCurrency(cust.balance, currency)} · {cust.daysPending}{' '}
                            {t.insights.daysPendingLabel}
                          </p>
                        </div>

                        <a
                          href={buildWhatsAppUdhaarReminderUrl({
                            shopName,
                            customerName: cust.name,
                            customerPhone: cust.phone,
                            balance: cust.balance,
                            currency,
                            language: reminderLang,
                          })}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#10B981]/12 px-3 text-xs font-semibold text-[#047857] dark:text-[#34D399] hover:bg-[#10B981]/20 transition-colors"
                        >
                          <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t.insights.sendReminderButton}</span>
                        </a>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        ) : null}
      </Card>
    </section>
  );
}
