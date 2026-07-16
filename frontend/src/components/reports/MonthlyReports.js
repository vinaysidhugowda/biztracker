import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ResponsiveContainer, ComposedChart, Bar, Line,
  CartesianGrid, XAxis, YAxis, Tooltip, Legend
} from 'recharts';
import api from '../../utils/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { getErrorMessage, formatRupee } from '../../utils/errorHandler';
import { formatMonthLabel } from '../../utils/reportUtils';
import { CHART_COLORS, formatCompactNumber } from '../../utils/chartTheme';
import Card from '../common/Card';
import Button from '../common/Button';
import PageHeader from '../common/PageHeader';
import EmptyState from '../common/EmptyState';
import Badge from '../common/Badge';
import { FormField, Input } from '../common/FormField';
import { TableSkeleton } from '../common/Skeleton';
import { Table, THead, Th, Tr, Td } from '../common/Table';
import KpiCard from './KpiCard';
import ExportButtons from './ExportButtons';
import ChartTooltip from './ChartTooltip';

const MonthlyReports = ({ onBack }) => {
  const { hasPermission } = useAuth();
  const toast = useToast();

  const [year, setYear] = useState(new Date().getFullYear());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const chartRef = useRef(null);

  useEffect(() => {
    if (!year) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    api.get('/reports/monthly', { params: { year } })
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
  }, [year]);

  const chartData = useMemo(() => {
    if (!data?.monthly) return [];
    return data.monthly.map((row) => ({ ...row, label: formatMonthLabel(row.month) }));
  }, [data]);

  const exportColumns = [
    { key: 'label', label: 'Month' },
    { key: 'totalRevenue', label: 'Revenue' },
    { key: 'totalExpenses', label: 'Expenses' },
    { key: 'netProfit', label: 'Net Profit' },
    { key: 'momGrowth', label: 'MoM Growth %' },
    { key: 'recordCount', label: 'Business Days' }
  ];

  const exportSummary = data ? [
    { label: 'Year Revenue', value: formatRupee(data.yearTotals.totalRevenue) },
    { label: 'Year Expenses', value: formatRupee(data.yearTotals.totalExpenses) },
    { label: 'Year Profit', value: formatRupee(data.yearTotals.netProfit) },
    { label: 'Best Month', value: data.bestMonth ? formatMonthLabel(data.bestMonth.month) : '—' }
  ] : undefined;

  return (
    <div className="max-w-7xl mx-auto px-2 sm:px-3">
      <PageHeader
        icon="fa-calendar-alt"
        title="Monthly Reports"
        subtitle="Monthly summaries and month-over-month trends"
        actions={
          <Button variant="ghost" size="sm" icon="fa-arrow-left" onClick={onBack}>
            Back to Reports
          </Button>
        }
      />

      <Card className="mb-6" padding="md">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <FormField label="Year" className="w-32">
            <Input type="number" value={year} min="2000" onChange={(e) => setYear(parseInt(e.target.value, 10) || new Date().getFullYear())} />
          </FormField>
          {hasPermission('reports', 'export') && (
            <ExportButtons
              title={`Monthly Report ${year}`}
              subtitle={`Year ${year}`}
              columns={exportColumns}
              rows={chartData}
              filename={`monthly-report-${year}`}
              summary={exportSummary}
              chartRef={chartRef}
            />
          )}
        </div>
      </Card>

      {error && !loading && (
        <EmptyState icon="fa-triangle-exclamation" title="Couldn't load monthly data" description={error} />
      )}

      {!error && (
        <>
          {data && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
              <KpiCard
                icon="fa-sack-dollar"
                label="Year Revenue"
                value={formatRupee(data.yearTotals.totalRevenue)}
                color="from-blue-500 to-cyan-500"
                trend={data.yoyComparison?.revenueChange}
                subtext={data.yoyComparison ? `vs ${data.yoyComparison.previousYear}` : undefined}
              />
              <KpiCard
                icon="fa-file-invoice-dollar"
                label="Year Expenses"
                value={formatRupee(data.yearTotals.totalExpenses)}
                color="from-red-500 to-rose-500"
                trend={data.yoyComparison?.expensesChange}
                trendInverted
                subtext={data.yoyComparison ? `vs ${data.yoyComparison.previousYear}` : undefined}
              />
              <KpiCard
                icon="fa-chart-line"
                label="Year Net Profit"
                value={formatRupee(data.yearTotals.netProfit)}
                color="from-emerald-500 to-green-500"
                trend={data.yoyComparison?.profitChange}
                subtext={data.yoyComparison ? `vs ${data.yoyComparison.previousYear}` : undefined}
              />
              <KpiCard
                icon="fa-trophy"
                label="Best Month"
                value={data.bestMonth ? formatMonthLabel(data.bestMonth.month) : '—'}
                subtext={data.bestMonth ? formatRupee(data.bestMonth.netProfit) : undefined}
                color="from-amber-500 to-orange-500"
              />
            </div>
          )}

          {loading ? (
            <Card padding="md" className="mb-6"><TableSkeleton rows={4} columns={4} /></Card>
          ) : chartData.length === 0 ? (
            <Card className="mb-6">
              <EmptyState icon="fa-calendar-xmark" title={`No records for ${year}`} description="Try a different year." />
            </Card>
          ) : (
            <Card className="mb-6" padding="md">
              <div ref={chartRef} className="bg-white dark:bg-slate-800 p-1">
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-100 mb-4">Monthly Revenue, Expenses &amp; Profit</h3>
              <ResponsiveContainer width="100%" height={320}>
                <ComposedChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: CHART_COLORS.axis }} tickLine={false} axisLine={{ stroke: CHART_COLORS.grid }} />
                  <YAxis tick={{ fontSize: 11, fill: CHART_COLORS.axis }} tickLine={false} axisLine={false} tickFormatter={formatCompactNumber} width={44} />
                  <Tooltip content={<ChartTooltip formatter={formatRupee} />} cursor={{ fill: 'rgba(148,163,184,0.08)' }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="totalRevenue" name="Revenue" fill={CHART_COLORS.revenue} radius={[4, 4, 0, 0]} maxBarSize={36} />
                  <Bar dataKey="totalExpenses" name="Expenses" fill={CHART_COLORS.expenses} radius={[4, 4, 0, 0]} maxBarSize={36} />
                  <Line type="monotone" dataKey="netProfit" name="Net Profit" stroke={CHART_COLORS.profit} strokeWidth={2.5} dot={{ r: 3.5 }} />
                </ComposedChart>
              </ResponsiveContainer>
              </div>
            </Card>
          )}

          <Card padding="none" className="overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-700">
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">Month-over-Month Comparison</h3>
            </div>
            {loading ? (
              <TableSkeleton rows={6} columns={5} />
            ) : chartData.length === 0 ? (
              <EmptyState icon="fa-table" title="No data to display" />
            ) : (
              <Table>
                <THead>
                  <Tr>
                    <Th>Month</Th>
                    <Th>Revenue</Th>
                    <Th>Expenses</Th>
                    <Th>Net Profit</Th>
                    <Th>Growth</Th>
                    <Th>Business Days</Th>
                  </Tr>
                </THead>
                <tbody>
                  {chartData.map((row) => (
                    <Tr key={row.month}>
                      <Td className="font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">{row.label}</Td>
                      <Td>{formatRupee(row.totalRevenue)}</Td>
                      <Td>{formatRupee(row.totalExpenses)}</Td>
                      <Td className={row.netProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-red-500 dark:text-red-400 font-semibold'}>
                        {formatRupee(row.netProfit)}
                      </Td>
                      <Td>
                        {row.momGrowth === null || row.momGrowth === undefined ? (
                          <span className="text-slate-400 dark:text-slate-500">—</span>
                        ) : (
                          <Badge color={row.momGrowth >= 0 ? 'success' : 'danger'}>
                            <i className={`fas ${row.momGrowth >= 0 ? 'fa-arrow-trend-up' : 'fa-arrow-trend-down'} mr-1`}></i>
                            {Math.abs(row.momGrowth).toFixed(1)}%
                          </Badge>
                        )}
                      </Td>
                      <Td>{row.recordCount}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </>
      )}
    </div>
  );
};

export default MonthlyReports;
