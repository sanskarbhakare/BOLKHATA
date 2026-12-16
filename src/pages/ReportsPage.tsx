import { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  SkeletonCard,
  useTheme,
  useToast,
} from '../design-system';
import { useAuth } from '../auth/AuthContext';
import { useTranslation } from '../i18n';
import {
  fetchReportApi,
  type ReportPeriod,
  type ShopReportResponse,
} from '../services/api';
import {
  exportReportToCsv,
  exportReportToPdf,
  formatMoney,
} from '../utils/exportUtils';

const PERIOD_IDS: ReportPeriod[] = ['daily', 'weekly', 'monthly'];

export function ReportsPage() {
  const { accessToken, shop } = useAuth();
  const { theme } = useTheme();
  const { toast } = useToast();
  const { t } = useTranslation();
  const isDark = theme === 'dark';

  const [period, setPeriod] = useState<ReportPeriod>('weekly');
  const [report, setReport] = useState<ShopReportResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const loadReport = useCallback(
    async (selectedPeriod: ReportPeriod) => {
      if (!accessToken) return;
      setLoading(true);
      try {
        const res = await fetchReportApi(accessToken, selectedPeriod);
        setReport(res);
      } catch (err) {
        toast({
          variant: 'error',
          title: t.common.somethingWentWrong,
          description: err instanceof Error ? err.message : t.common.tryAgain,
        });
      } finally {
        setLoading(false);
      }
    },
    [accessToken, toast, t.common.somethingWentWrong, t.common.tryAgain]
  );

  useEffect(() => {
    void loadReport(period);
  }, [loadReport, period]);

  const currency = report?.currency ?? shop?.currency ?? 'INR';
  const gridStroke = isDark ? '#1E293B' : '#E2E8F0';
  const tickColor = isDark ? '#94A3B8' : '#64748B';

  return (
    <div className="space-y-6">
      {/* Header + Period Switcher + Exports */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="text-2xl sm:text-[28px] font-extrabold tracking-tight text-[#101828] dark:text-[#F8FAFC]">
            {t.reports.title}
          </h2>
          <p className="mt-1 text-[15px] text-[#64748B] dark:text-[#94A3B8]">
            {t.reports.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="tablist"
            aria-label={t.reports.title}
            className="inline-flex items-center gap-1 rounded-[14px] border border-[#E2E8F0] dark:border-[#263449] bg-white dark:bg-[#162033] p-1"
          >
            {PERIOD_IDS.map((periodId) => (
              <button
                key={periodId}
                role="tab"
                type="button"
                aria-selected={period === periodId}
                onClick={() => setPeriod(periodId)}
                className={`min-h-[38px] rounded-[10px] px-3.5 text-sm font-semibold transition-colors ${
                  period === periodId
                    ? 'bg-[#101828] text-white dark:bg-[#10B981] dark:text-[#062018]'
                    : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#101828] dark:hover:text-white'
                }`}
              >
                {t.reports.periods[periodId]}
              </button>
            ))}
          </div>

          <Button
            variant="outline"
            size="sm"
            disabled={!report}
            leftIcon={<FileSpreadsheet className="h-4 w-4" />}
            onClick={() => {
              if (!report) return;
              exportReportToCsv(report);
              toast({ variant: 'success', title: t.reports.csvExportedToast });
            }}
          >
            {t.reports.exportCsv}
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={!report}
            leftIcon={<FileText className="h-4 w-4" />}
            onClick={() => {
              if (!report) return;
              exportReportToPdf(report);
              toast({ variant: 'success', title: t.reports.pdfExportedToast });
            }}
          >
            {t.reports.exportPdf}
          </Button>
        </div>
      </div>

      {loading || !report ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : (
        <>
          {/* KPI Strip */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card padding="lg">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                {t.reports.kpis.totalSales} · {t.reports.periods[period]}
              </p>
              <p className="mt-2 text-2xl font-extrabold tabular-nums text-[#101828] dark:text-[#F8FAFC]">
                {formatMoney(report.totals.salesTotal, currency)}
              </p>
              <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                {t.common.paymentMethods.cash}/{t.common.paymentMethods.upi}: {formatMoney(report.totals.cashReceived, currency)} · {t.common.paymentMethods.credit}:{' '}
                {formatMoney(report.totals.creditSalesTotal, currency)}
              </p>
            </Card>

            <Card padding="lg">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                {t.reports.kpis.estimatedProfit}
              </p>
              <p className="mt-2 text-2xl font-extrabold tabular-nums text-[#059669] dark:text-[#34D399]">
                {formatMoney(report.totals.estimatedGrossProfit, currency)}
              </p>
              <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                COGS: {formatMoney(report.totals.cogs, currency)} · {report.totals.salesCount}
              </p>
            </Card>

            <Card padding="lg">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                {t.reports.kpis.totalExpenses}
              </p>
              <p className="mt-2 text-2xl font-extrabold tabular-nums text-[#101828] dark:text-[#F8FAFC]">
                {formatMoney(report.totals.expensesTotal, currency)}
              </p>
              <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                {t.reports.kpis.totalPurchases}: {formatMoney(report.totals.purchasesTotal, currency)}
              </p>
            </Card>

            <Card tone="navy" padding="lg">
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                {t.dashboard.stats.grossProfit}
              </p>
              <p className="mt-2 text-2xl font-extrabold tabular-nums text-white">
                {formatMoney(report.totals.estimatedNetProfit, currency)}
              </p>
              <p className="mt-1 text-xs text-slate-300 tabular-nums">
                {formatMoney(report.totals.averageBillValue, currency)}
              </p>
            </Card>
          </div>

          {/* Charts Row */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Sales & Profit Trend */}
            <Card padding="lg" className="lg:col-span-7 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-[#101828] dark:text-[#F8FAFC]">
                    {t.reports.charts.salesTrend}
                  </h3>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                    {t.reports.periods[period]}
                  </p>
                </div>
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={report.trend} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="reportSalesFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10B981" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: tickColor, fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fill: tickColor, fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      width={52}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: isDark ? '#162033' : '#FFFFFF',
                        borderColor: isDark ? '#263449' : '#E2E8F0',
                        borderRadius: '14px',
                        fontSize: '12px',
                      }}
                      formatter={(value: unknown, name: unknown) => [
                        formatMoney(Number(value ?? 0), currency),
                        name === 'sales' ? t.dashboard.charts.salesLegend : t.dashboard.charts.profitLegend,
                      ]}
                    />
                    <Area
                      type="monotone"
                      dataKey="sales"
                      stroke="#10B981"
                      strokeWidth={2.5}
                      fill="url(#reportSalesFill)"
                    />
                    <Area
                      type="monotone"
                      dataKey="grossProfit"
                      stroke={isDark ? '#38BDF8' : '#101828'}
                      strokeWidth={2}
                      fill="none"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Card>

            {/* Expense Breakdown */}
            <Card padding="lg" className="lg:col-span-5 space-y-4">
              <div>
                <h3 className="text-base font-bold text-[#101828] dark:text-[#F8FAFC]">
                  {t.reports.charts.expenseBreakdown}
                </h3>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                  {t.reports.periods[period]}
                </p>
              </div>

              {report.expenseBreakdown.length === 0 ? (
                <EmptyState
                  emoji="💸"
                  title={t.reports.emptyTitle}
                  description={t.reports.emptyBody}
                />
              ) : (
                <>
                  <div className="h-48 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={report.expenseBreakdown.slice(0, 6)}
                        margin={{ top: 4, right: 8, left: 0, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                        <XAxis
                          dataKey="category"
                          tick={{ fill: tickColor, fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fill: tickColor, fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                          width={46}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: isDark ? '#162033' : '#FFFFFF',
                            borderColor: isDark ? '#263449' : '#E2E8F0',
                            borderRadius: '14px',
                            fontSize: '12px',
                          }}
                          formatter={(value: unknown) => [
                            formatMoney(Number(value ?? 0), currency),
                            t.dashboard.charts.expensesLegend,
                          ]}
                        />
                        <Bar dataKey="amount" fill="#F59E0B" radius={[8, 8, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-[#E2E8F0] dark:border-[#263449]">
                    {report.expenseBreakdown.slice(0, 5).map((e) => (
                      <div key={e.category} className="flex items-center justify-between text-sm">
                        <span className="font-medium text-[#1E293B] dark:text-[#E2E8F0]">
                          {e.category}{' '}
                          <span className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                            ({e.percentage}%)
                          </span>
                        </span>
                        <span className="font-bold tabular-nums text-[#101828] dark:text-[#F8FAFC]">
                          {formatMoney(e.amount, currency)}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </Card>
          </div>

          {/* Product Performance Table */}
          <Card padding="lg" className="space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-base font-bold text-[#101828] dark:text-[#F8FAFC]">
                  {t.reports.charts.productPerformance}
                </h3>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                  {t.reports.periods[period]}
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                leftIcon={<Download className="h-4 w-4" />}
                onClick={() => exportReportToCsv(report)}
              >
                {t.reports.exportCsv}
              </Button>
            </div>

            {report.productPerformance.length === 0 ? (
              <EmptyState
                emoji="📊"
                title={t.reports.emptyTitle}
                description={t.reports.emptyBody}
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] dark:border-[#263449] text-left text-xs text-[#64748B] dark:text-[#94A3B8]">
                      <th className="pb-3 font-semibold">{t.reports.table.product}</th>
                      <th className="pb-3 font-semibold text-right">{t.reports.table.qtySold}</th>
                      <th className="pb-3 font-semibold text-right">{t.reports.table.revenue}</th>
                      <th className="pb-3 font-semibold text-right">{t.reports.table.estProfit}</th>
                      <th className="pb-3 font-semibold text-right">{t.reports.kpis.profitMargin}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9] dark:divide-[#1E293B]">
                    {report.productPerformance.map((p) => (
                      <tr key={`${p.name}-${p.unit}`}>
                        <td className="py-3 font-semibold text-[#101828] dark:text-[#F8FAFC]">
                          {p.name}
                        </td>
                        <td className="py-3 text-right tabular-nums text-[#475569] dark:text-[#CBD5E1]">
                          {p.quantitySold} {p.unit}
                        </td>
                        <td className="py-3 text-right font-semibold tabular-nums text-[#101828] dark:text-[#F8FAFC]">
                          {formatMoney(p.revenue, currency)}
                        </td>
                        <td className="py-3 text-right font-bold tabular-nums text-[#059669] dark:text-[#34D399]">
                          {formatMoney(p.estimatedProfit, currency)}
                        </td>
                        <td className="py-3 text-right tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                          {p.marginPercent}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
