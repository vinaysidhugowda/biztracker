import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar, Cell,
  CartesianGrid, XAxis, YAxis, Tooltip, Legend
} from 'recharts';
import api from '../../utils/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { getErrorMessage, formatRupee } from '../../utils/errorHandler';
import { getDefaultDateRange, formatDayLabel, formatMonthLabel } from '../../utils/reportUtils';
import { CHART_COLORS, formatCompactNumber } from '../../utils/chartTheme';
import Card from '../common/Card';
import Button from '../common/Button';
import PageHeader from '../common/PageHeader';
import EmptyState from '../common/EmptyState';
import { LoadingState } from '../common/Spinner';
import { Table, THead, Th, Tr, Td } from '../common/Table';
import KpiCard from './KpiCard';
import DateRangePicker from './DateRangePicker';
import ExportButtons from './ExportButtons';
import ChartTooltip from './ChartTooltip';

const BusinessAnalytics = ({ onBack }) => {
  const { hasPermission } = useAuth();
  const toast = useToast();

  const [range, setRange] = useState(() => getDefaultDateRange(30));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const trendChartRef = useRef(null);

  const dayCount = useMemo(() => {
    if (!range.startDate || !range.endDate) return 0;
    const diff = (new Date(range.endDate) - new Date(range.startDate)) / (1000 * 60 * 60 * 24);
    return Math.max(1, Math.round(diff) + 1);
  }, [range.startDate, range.endDate]);

  const groupBy = dayCount > 60 ? 'month' : 'day';
  const formatPeriodLabel = groupBy === 'month' ? formatMonthLabel : formatDayLabel;

  useEffect(() => {
    if (!range.startDate || !range.endDate) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    api.get('/reports/summary', { params: { ...range, groupBy } })
      .then((res) => {
        if (!cancelled) setData(res.data);
      })
      .catch((err) => {
        if (!cancelled) {
          const message = getErrorMessage(err);
          setError(message);
          toast.error(message);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range.startDate, range.endDate, groupBy]);

  const trendChartData = useMemo(() => {
    if (!data?.trend) return [];
    return data.trend.map((row) => ({ ...row, label: formatPeriodLabel(row.period) }));
  }, [data, formatPeriodLabel]);

  const paymentChartData = useMemo(() => {
    if (!data?.paymentBreakdown) return [];
    const pb = data.paymentBreakdown;
    return [
      { method: 'Cash', amount: pb.cash, fill: CHART_COLORS.cash },
      { method: 'GPay', amount: pb.gpay, fill: CHART_COLORS.gpay },
      { method: 'Debit Card', amount: pb.debitCard, fill: CHART_COLORS.debitCard },
      { method: 'Credit Card', amount: pb.creditCard, fill: CHART_COLORS.creditCard }
    ];
  }, [data]);

  const bestWeekday = useMemo(() => {
    const days = (data?.dayOfWeekBreakdown || []).filter((d) => d.recordCount > 0);
    if (days.length === 0) return null;
    return days.reduce((best, d) => (d.avgProfit > best.avgProfit ? d : best), days[0]);
  }, [data]);

  const exportColumns = [
    { key: 'label', label: 'Period' },
    { key: 'revenue', label: 'Revenue' },
    { key: 'expenses', label: 'Expenses' },
    { key: 'profit', label: 'Net Profit' }
  ];

  const exportSummary = data ? [
    { label: 'Revenue', value: formatRupee(data.kpis.totalRevenue) },
    { label: 'Expenses', value: formatRupee(data.kpis.totalExpenses) },
    { label: 'Net Profit', value: formatRupee(data.kpis.netProfit) },
    { label: 'Margin', value: `${data.kpis.profitMargin}%` }
  ] : undefined;

  return (
    <div className="max-w-7xl mx-auto px-2 sm:px-3">
      <PageHeader
        icon="fa-chart-bar"
        title="Business Analytics"
        subtitle="Comprehensive business performance overview"
        actions={
          <Button variant="ghost" size="sm" icon="fa-arrow-left" onClick={onBack}>
            Back to Reports
          </Button>
        }
      />

      <Card className="mb-6" padding="md">
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
          <DateRangePicker startDate={range.startDate} endDate={range.endDate} onChange={setRange} />
          {hasPermission('reports', 'export') && (
            <ExportButtons
              title="Business Analytics"
              subtitle={`${range.startDate} to ${range.endDate}`}
              columns={exportColumns}
              rows={trendChartData}
              filename="business-analytics"
              summary={exportSummary}
              chartRef={trendChartRef}
            />
          )}
        </div>
      </Card>

      {loading && <LoadingState label="Crunching the numbers..." />}

      {!loading && error && (
        <EmptyState icon="fa-triangle-exclamation" title="Couldn't load analytics" description={error} />
      )}

      {!loading && !error && data && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <KpiCard
              icon="fa-sack-dollar"
              label="Total Revenue"
              value={formatRupee(data.kpis.totalRevenue)}
              subtext={`${data.kpis.recordCount} business days`}
              color="from-blue-500 to-cyan-500"
              trend={data.comparison?.revenueChange}
            />
            <KpiCard
              icon="fa-file-invoice-dollar"
              label="Total Expenses"
              value={formatRupee(data.kpis.totalExpenses)}
              color="from-red-500 to-rose-500"
              trend={data.comparison?.expensesChange}
              trendInverted
            />
            <KpiCard
              icon="fa-chart-line"
              label="Net Profit"
              value={formatRupee(data.kpis.netProfit)}
              subtext={`Avg ${formatRupee(data.kpis.avgDailyProfit)}/day`}
              color="from-emerald-500 to-green-500"
              trend={data.comparison?.profitChange}
            />
            <KpiCard
              icon="fa-percent"
              label="Profit Margin"
              value={`${data.kpis.profitMargin}%`}
              color="from-purple-500 to-indigo-500"
            />
          </div>

          {trendChartData.length === 0 ? (
            <Card className="mb-6">
              <EmptyState icon="fa-chart-area" title="No records in this range" description="Try selecting a wider date range or add Daily Business entries first." />
            </Card>
          ) : (
            <Card className="mb-6" padding="md">
              <div ref={trendChartRef} className="bg-white dark:bg-slate-800 p-1">
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-100 mb-4">Revenue, Expenses &amp; Profit Trend</h3>
              <ResponsiveContainer width="100%" height={300}>
                <AreaChart data={trendChartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={CHART_COLORS.revenue} stopOpacity={0.28} />
                      <stop offset="100%" stopColor={CHART_COLORS.revenue} stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="expensesFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={CHART_COLORS.expenses} stopOpacity={0.24} />
                      <stop offset="100%" stopColor={CHART_COLORS.expenses} stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="profitFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={CHART_COLORS.profit} stopOpacity={0.3} />
                      <stop offset="100%" stopColor={CHART_COLORS.profit} stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: CHART_COLORS.axis }} tickLine={false} axisLine={{ stroke: CHART_COLORS.grid }} />
                  <YAxis tick={{ fontSize: 11, fill: CHART_COLORS.axis }} tickLine={false} axisLine={false} tickFormatter={formatCompactNumber} width={44} />
                  <Tooltip content={<ChartTooltip formatter={formatRupee} />} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Area type="monotone" dataKey="revenue" name="Revenue" stroke={CHART_COLORS.revenue} fill="url(#revenueFill)" strokeWidth={2} />
                  <Area type="monotone" dataKey="expenses" name="Expenses" stroke={CHART_COLORS.expenses} fill="url(#expensesFill)" strokeWidth={2} />
                  <Area type="monotone" dataKey="profit" name="Net Profit" stroke={CHART_COLORS.profit} fill="url(#profitFill)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
              </div>
            </Card>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
            <Card padding="md">
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-100 mb-4">Payment Method Breakdown</h3>
              {paymentChartData.every((row) => row.amount === 0) ? (
                <EmptyState icon="fa-wallet" title="No payments recorded" className="!py-8" />
              ) : (
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={paymentChartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} vertical={false} />
                    <XAxis dataKey="method" tick={{ fontSize: 11, fill: CHART_COLORS.axis }} tickLine={false} axisLine={{ stroke: CHART_COLORS.grid }} />
                    <YAxis tick={{ fontSize: 11, fill: CHART_COLORS.axis }} tickLine={false} axisLine={false} tickFormatter={formatCompactNumber} width={44} />
                    <Tooltip content={<ChartTooltip formatter={formatRupee} />} cursor={{ fill: 'rgba(148,163,184,0.08)' }} />
                    <Bar dataKey="amount" name="Amount" radius={[6, 6, 0, 0]} maxBarSize={56}>
                      {paymentChartData.map((entry) => (
                        <Cell key={entry.method} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </Card>

            <Card padding="md">
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-100 mb-4">Top Expense Categories</h3>
              {data.expenseCategories.length === 0 ? (
                <EmptyState icon="fa-receipt" title="No expenses recorded" className="!py-8" />
              ) : (
                <div className="space-y-3">
                  {data.expenseCategories.map((cat) => {
                    const max = data.expenseCategories[0].amount || 1;
                    const pct = Math.max(4, (cat.amount / max) * 100);
                    return (
                      <div key={cat.reason}>
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="font-semibold text-slate-600 dark:text-slate-300 truncate">{cat.reason}</span>
                          <span className="font-bold text-slate-700 dark:text-slate-200 shrink-0 ml-2">{formatRupee(cat.amount)}</span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-700 overflow-hidden">
                          <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: CHART_COLORS.expenses }}></div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>

          {data.dayOfWeekBreakdown && data.dayOfWeekBreakdown.some((d) => d.recordCount > 0) && (
            <Card className="mb-6" padding="md">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
                <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">Performance by Day of Week</h3>
                {bestWeekday && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-600 dark:text-amber-400">
                    <i className="fas fa-trophy" aria-hidden="true"></i>
                    Best day: {bestWeekday.day} (avg {formatRupee(bestWeekday.avgProfit)} profit)
                  </span>
                )}
              </div>
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={data.dayOfWeekBreakdown} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} vertical={false} />
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: CHART_COLORS.axis }} tickLine={false} axisLine={{ stroke: CHART_COLORS.grid }} />
                  <YAxis tick={{ fontSize: 11, fill: CHART_COLORS.axis }} tickLine={false} axisLine={false} tickFormatter={formatCompactNumber} width={44} />
                  <Tooltip content={<ChartTooltip formatter={formatRupee} />} cursor={{ fill: 'rgba(148,163,184,0.08)' }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="avgRevenue" name="Avg Revenue" fill={CHART_COLORS.revenue} radius={[4, 4, 0, 0]} maxBarSize={32} />
                  <Bar dataKey="avgProfit" name="Avg Profit" fill={CHART_COLORS.profit} radius={[4, 4, 0, 0]} maxBarSize={32} />
                </BarChart>
              </ResponsiveContainer>
            </Card>
          )}

          {trendChartData.length > 0 && (
            <Card padding="md">
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-100 mb-4">Trend Data</h3>
              <div className="max-h-80 overflow-y-auto">
                <Table>
                  <THead sticky>
                    <Tr>
                      <Th>Period</Th>
                      <Th>Revenue</Th>
                      <Th>Expenses</Th>
                      <Th>Net Profit</Th>
                    </Tr>
                  </THead>
                  <tbody>
                    {trendChartData.map((row) => (
                      <Tr key={row.period}>
                        <Td>{row.label}</Td>
                        <Td>{formatRupee(row.revenue)}</Td>
                        <Td>{formatRupee(row.expenses)}</Td>
                        <Td className={row.profit >= 0 ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-red-500 dark:text-red-400 font-semibold'}>
                          {formatRupee(row.profit)}
                        </Td>
                      </Tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
};

export default BusinessAnalytics;
