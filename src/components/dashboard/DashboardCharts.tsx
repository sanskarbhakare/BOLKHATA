import { useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Mic, TrendingUp } from 'lucide-react';
import { Button, Card, Skeleton, useTheme } from '../../design-system';
import { useTranslation } from '../../i18n';
import type { DailySalesPoint } from '../../services/api';
import { formatCurrency } from '../../utils/format';
import { AnimatedNumber } from './AnimatedNumber';

function formatCompactAxis(value: number, currency: string): string {
  const symbol =
    currency === 'USD'
      ? '$'
      : currency === 'GBP'
        ? '£'
        : currency === 'AED'
          ? 'AED '
          : '₹';
  if (value === 0) return `${symbol}0`;
  const abs = Math.abs(value);
  if (abs >= 100_000) return `${symbol}${(value / 100_000).toFixed(1)}L`;
  if (abs >= 1_000) return `${symbol}${(value / 1_000).toFixed(value % 1000 === 0 ? 0 : 1)}k`;
  return `${symbol}${value}`;
}

interface CustomTooltipPayloadItem {
  dataKey?: string;
  value?: number;
  payload?: DailySalesPoint;
}

function SalesPerformanceTooltip({
  active,
  payload,
  currency,
}: {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
  currency: string;
}) {
  const { t } = useTranslation();
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="min-w-[184px] rounded-2xl border border-[#E2E8F0] bg-white p-3.5 shadow-[0_12px_28px_rgba(16,24,40,0.12)] dark:border-[#263449] dark:bg-[#162033] dark:shadow-[0_14px_32px_rgba(0,0,0,0.45)]">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-bold text-[#101828] dark:text-[#F8FAFC]">
          {point.label}
        </p>
        <span className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8] tabular-nums">
          {point.salesCount} {t.dashboard.charts.salesLegend}
        </span>
      </div>

      <div className="mt-2.5 space-y-1.5 border-t border-[#E2E8F0] pt-2 dark:border-[#263449]">
        <div className="flex items-center justify-between gap-4 text-xs">
          <span className="text-[#64748B] dark:text-[#94A3B8]">{t.dashboard.charts.salesLegend}</span>
          <span className="font-bold tabular-nums text-[#047857] dark:text-[#34D399]">
            {formatCurrency(point.sales, currency)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4 text-xs">
          <span className="text-[#64748B] dark:text-[#94A3B8]">{t.dashboard.charts.profitLegend}</span>
          <span className="font-semibold tabular-nums text-[#101828] dark:text-[#F8FAFC]">
            {formatCurrency(point.grossProfit, currency)}
          </span>
        </div>
        {point.expenses > 0 && (
          <div className="flex items-center justify-between gap-4 text-xs">
            <span className="text-[#64748B] dark:text-[#94A3B8]">{t.dashboard.charts.expensesLegend}</span>
            <span className="font-medium tabular-nums text-[#64748B] dark:text-[#94A3B8]">
              {formatCurrency(point.expenses, currency)}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

function WeeklyRevenueTooltip({
  active,
  payload,
  currency,
}: {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
  currency: string;
}) {
  const { t } = useTranslation();
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="min-w-[170px] rounded-2xl border border-[#E2E8F0] bg-white p-3.5 shadow-[0_12px_28px_rgba(16,24,40,0.12)] dark:border-[#263449] dark:bg-[#162033] dark:shadow-[0_14px_32px_rgba(0,0,0,0.45)]">
      <p className="text-xs font-bold text-[#101828] dark:text-[#F8FAFC]">
        {point.shortDay} · {point.label}
      </p>
      <p className="mt-1.5 text-lg font-extrabold tabular-nums text-[#10B981]">
        {formatCurrency(point.sales, currency)}
      </p>
      <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
        {point.salesCount} · {t.dashboard.charts.salesLegend}
      </p>
    </div>
  );
}

export interface SalesPerformanceChartProps {
  data: DailySalesPoint[];
  currency: string;
  loading: boolean;
  onOpenVoice: () => void;
}

export function SalesPerformanceChart({
  data,
  currency,
  loading,
  onOpenVoice,
}: SalesPerformanceChartProps) {
  const { theme } = useTheme();
  const { t } = useTranslation();
  const [range, setRange] = useState<'7d' | '14d'>('14d');

  const visibleData = range === '7d' ? data.slice(-7) : data;
  const periodSalesTotal = visibleData.reduce((sum, d) => sum + d.sales, 0);
  const periodProfitTotal = visibleData.reduce((sum, d) => sum + d.grossProfit, 0);
  const hasSalesData = visibleData.some((d) => d.sales > 0 || d.grossProfit > 0);

  const isDark = theme === 'dark';
  const gridStroke = isDark ? '#263449' : '#E2E8F0';
  const axisTickColor = isDark ? '#94A3B8' : '#64748B';
  const profitStroke = isDark ? '#94A3B8' : '#101828';

  return (
    <Card padding="lg" className="flex h-full flex-col justify-between gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="text-base font-bold text-[#101828] dark:text-[#F8FAFC]">
            {t.dashboard.charts.salesPerformanceTitle}
          </h3>
          <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
            {t.dashboard.charts.salesPerformanceSubtitle}
          </p>
          {!loading && hasSalesData && (
            <div className="mt-3 flex flex-wrap items-baseline gap-x-5 gap-y-1">
              <div className="flex items-baseline gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#10B981]" aria-hidden="true" />
                <span className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                  {t.dashboard.charts.salesLegend}:
                </span>
                <AnimatedNumber
                  value={periodSalesTotal}
                  currency={currency}
                  className="text-sm font-extrabold text-[#101828] dark:text-[#F8FAFC]"
                />
              </div>
              <div className="flex items-baseline gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-sm bg-[#101828] dark:bg-[#94A3B8]"
                  aria-hidden="true"
                />
                <span className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                  {t.dashboard.charts.profitLegend}:
                </span>
                <AnimatedNumber
                  value={periodProfitTotal}
                  currency={currency}
                  className="text-sm font-bold text-[#101828] dark:text-[#F8FAFC]"
                />
              </div>
            </div>
          )}
        </div>

        {/* Interactive range segmented control */}
        <div
          role="group"
          aria-label={t.dashboard.charts.salesPerformanceTitle}
          className="inline-flex shrink-0 self-start rounded-xl bg-[#F1F5F9] p-1 dark:bg-[#0B1220]"
        >
          {(
            [
              { id: '7d', label: '7D' },
              { id: '14d', label: '14D' },
            ] as const
          ).map((option) => {
            const active = range === option.id;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => setRange(option.id)}
                className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold whitespace-nowrap tabular-nums transition-colors ${
                  active
                    ? 'bg-white text-[#101828] shadow-xs dark:bg-[#162033] dark:text-[#F8FAFC]'
                    : 'text-[#64748B] hover:text-[#101828] dark:text-[#94A3B8] dark:hover:text-white'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      {loading ? (
        <div className="h-[240px] w-full space-y-3 pt-2">
          <Skeleton className="h-full w-full rounded-2xl" />
        </div>
      ) : !hasSalesData ? (
        <div className="flex min-h-[240px] flex-col items-center justify-center rounded-2xl bg-[#F8FAFC] px-6 py-8 text-center dark:bg-[#0B1220]/70">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#10B981]/12 text-[#047857] dark:text-[#34D399]">
            <TrendingUp className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="mt-3 text-base font-bold text-[#101828] dark:text-[#F8FAFC]">
            {t.dashboard.recentTransactions.emptyTitle}
          </p>
          <p className="mt-1 max-w-sm text-sm text-[#64748B] dark:text-[#94A3B8]">
            {t.dashboard.charts.noChartData}
          </p>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Mic className="h-4 w-4" />}
            onClick={onOpenVoice}
            className="mt-4"
          >
            {t.dashboard.recentTransactions.emptyCta}
          </Button>
        </div>
      ) : (
        <div className="h-[240px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={visibleData}
              margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
            >
              <defs>
                <linearGradient id="dukaanSalesFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10B981" stopOpacity={isDark ? 0.28 : 0.2} />
                  <stop offset="100%" stopColor="#10B981" stopOpacity={0.01} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                tick={{ fill: axisTickColor, fontSize: 12 }}
                interval="preserveStartEnd"
                minTickGap={22}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fill: axisTickColor, fontSize: 12 }}
                tickFormatter={(val: number) => formatCompactAxis(val, currency)}
                width={58}
              />
              <Tooltip
                content={<SalesPerformanceTooltip currency={currency} />}
                cursor={{
                  stroke: isDark ? '#475569' : '#CBD5E1',
                  strokeWidth: 1,
                  strokeDasharray: '4 4',
                }}
              />
              <Area
                type="monotone"
                dataKey="sales"
                name={t.dashboard.charts.salesLegend}
                stroke="#10B981"
                strokeWidth={2.5}
                fill="url(#dukaanSalesFill)"
                activeDot={{ r: 5, fill: '#10B981', stroke: isDark ? '#162033' : '#FFFFFF', strokeWidth: 2 }}
              />
              <Area
                type="monotone"
                dataKey="grossProfit"
                name={t.dashboard.charts.profitLegend}
                stroke={profitStroke}
                strokeWidth={1.75}
                strokeDasharray="4 4"
                fill="none"
                activeDot={{ r: 4, fill: profitStroke, stroke: isDark ? '#162033' : '#FFFFFF', strokeWidth: 2 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}

export interface WeeklyRevenueChartProps {
  data: DailySalesPoint[];
  weekSalesTotal: number;
  weekDeltaPercent: number | null;
  currency: string;
  loading: boolean;
}

export function WeeklyRevenueChart({
  data,
  weekSalesTotal,
  weekDeltaPercent,
  currency,
  loading,
}: WeeklyRevenueChartProps) {
  const { theme } = useTheme();
  const { t } = useTranslation();
  const isDark = theme === 'dark';
  const gridStroke = isDark ? '#263449' : '#E2E8F0';
  const axisTickColor = isDark ? '#94A3B8' : '#64748B';
  const baseBarColor = isDark ? '#334155' : '#101828';
  const todayBarColor = '#10B981';

  const hasWeeklyRevenue = data.some((d) => d.sales > 0);

  return (
    <Card padding="lg" className="flex h-full flex-col justify-between gap-5">
      <div>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#101828] dark:text-[#F8FAFC]">
              {t.dashboard.charts.weeklyRevenueTitle}
            </h3>
            <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
              {t.dashboard.charts.weeklyRevenueSubtitle}
            </p>
          </div>
          {!loading && weekDeltaPercent !== null && (
            <span
              className={`text-xs font-bold tabular-nums whitespace-nowrap ${
                weekDeltaPercent >= 0
                  ? 'text-[#047857] dark:text-[#34D399]'
                  : 'text-amber-700 dark:text-amber-400'
              }`}
            >
              {weekDeltaPercent >= 0 ? `+${weekDeltaPercent}%` : `${weekDeltaPercent}%`}
            </span>
          )}
        </div>

        {loading ? (
          <Skeleton className="mt-3 h-8 w-36" />
        ) : (
          <p className="mt-2.5 text-2xl font-extrabold tracking-tight text-[#101828] dark:text-[#F8FAFC]">
            <AnimatedNumber value={weekSalesTotal} currency={currency} />
          </p>
        )}
      </div>

      {loading ? (
        <div className="h-[220px] w-full">
          <Skeleton className="h-full w-full rounded-2xl" />
        </div>
      ) : !hasWeeklyRevenue ? (
        <div className="flex min-h-[220px] flex-col items-center justify-center rounded-2xl bg-[#F8FAFC] px-5 py-8 text-center dark:bg-[#0B1220]/70">
          <p className="text-sm font-bold text-[#101828] dark:text-[#F8FAFC]">
            {t.dashboard.charts.weeklyRevenueTitle}
          </p>
          <p className="mt-1 max-w-xs text-xs leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
            {t.dashboard.charts.noChartData}
          </p>
        </div>
      ) : (
        <div className="h-[220px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={data}
              margin={{ top: 8, right: 4, left: -14, bottom: 0 }}
              barCategoryGap="24%"
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
              <XAxis
                dataKey="shortDay"
                axisLine={false}
                tickLine={false}
                tick={{ fill: axisTickColor, fontSize: 12 }}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fill: axisTickColor, fontSize: 12 }}
                tickFormatter={(val: number) => formatCompactAxis(val, currency)}
                width={56}
              />
              <Tooltip
                content={<WeeklyRevenueTooltip currency={currency} />}
                cursor={{ fill: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(16,24,40,0.04)' }}
              />
              <Bar dataKey="sales" radius={[10, 10, 4, 4]} maxBarSize={36}>
                {data.map((entry) => (
                  <Cell
                    key={entry.date}
                    fill={entry.isToday ? todayBarColor : baseBarColor}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}
