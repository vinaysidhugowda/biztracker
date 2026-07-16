import React, { useEffect, useState } from 'react';
import api from '../../utils/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { getErrorMessage, formatRupee, formatDate } from '../../utils/errorHandler';
import { getDefaultDateRange } from '../../utils/reportUtils';
import Card from '../common/Card';
import Button from '../common/Button';
import PageHeader from '../common/PageHeader';
import EmptyState from '../common/EmptyState';
import { TableSkeleton } from '../common/Skeleton';
import { Table, THead, Th, Tr, Td } from '../common/Table';
import Pagination from '../common/Pagination';
import KpiCard from './KpiCard';
import DateRangePicker from './DateRangePicker';
import ExportButtons from './ExportButtons';

const ITEMS_PER_PAGE = 10;

const FinancialReports = ({ onBack }) => {
  const { hasPermission } = useAuth();
  const toast = useToast();

  const [range, setRange] = useState(() => getDefaultDateRange(30));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    if (!range.startDate || !range.endDate) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    api.get('/reports/financial', { params: range })
      .then((res) => {
        if (!cancelled) {
          setData(res.data);
          setCurrentPage(1);
        }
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
  }, [range.startDate, range.endDate]);

  const records = data?.records || [];
  const totalPages = Math.ceil(records.length / ITEMS_PER_PAGE);
  const paginatedRecords = records.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE);

  const exportColumns = [
    { key: 'date', label: 'Date' },
    { key: 'cash', label: 'Cash' },
    { key: 'gpay', label: 'GPay' },
    { key: 'debit_card', label: 'Debit Card' },
    { key: 'credit_card', label: 'Credit Card' },
    { key: 'business_income', label: 'Income' },
    { key: 'total_expenses', label: 'Expenses' },
    { key: 'net_profit', label: 'Net Profit' }
  ];
  const exportRows = records.map((row) => ({ ...row, date: formatDate(row.business_date) }));

  const exportSummary = data ? [
    { label: 'Income', value: formatRupee(data.totals.totalRevenue) },
    { label: 'Expenses', value: formatRupee(data.totals.totalExpenses) },
    { label: 'Net Profit', value: formatRupee(data.totals.netProfit) },
    { label: 'Margin', value: `${data.totals.profitMargin}%` }
  ] : undefined;

  return (
    <div className="max-w-7xl mx-auto px-2 sm:px-3">
      <PageHeader
        icon="fa-file-invoice-dollar"
        title="Financial Reports"
        subtitle="Income, expenses, and profit analysis"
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
              title="Financial Report"
              subtitle={`${range.startDate} to ${range.endDate}`}
              columns={exportColumns}
              rows={exportRows}
              filename="financial-report"
              summary={exportSummary}
            />
          )}
        </div>
      </Card>

      {error && !loading && (
        <EmptyState icon="fa-triangle-exclamation" title="Couldn't load financial data" description={error} />
      )}

      {!error && (
        <>
          {data && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
              <KpiCard
                icon="fa-arrow-trend-up"
                label="Total Income"
                value={formatRupee(data.totals.totalRevenue)}
                color="from-blue-500 to-cyan-500"
                trend={data.comparison?.revenueChange}
              />
              <KpiCard
                icon="fa-arrow-trend-down"
                label="Total Expenses"
                value={formatRupee(data.totals.totalExpenses)}
                color="from-red-500 to-rose-500"
                trend={data.comparison?.expensesChange}
                trendInverted
              />
              <KpiCard
                icon="fa-coins"
                label="Net Profit"
                value={formatRupee(data.totals.netProfit)}
                color="from-emerald-500 to-green-500"
                trend={data.comparison?.profitChange}
              />
              <KpiCard icon="fa-percent" label="Profit Margin" value={`${data.totals.profitMargin}%`} color="from-purple-500 to-indigo-500" />
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Card padding="none" className="lg:col-span-2 overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-700">
                <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">Income vs Expenses</h3>
              </div>
              {loading ? (
                <TableSkeleton rows={6} columns={5} />
              ) : records.length === 0 ? (
                <EmptyState icon="fa-file-invoice" title="No records in this range" description="Try a different date range." />
              ) : (
                <>
                  <Table>
                    <THead>
                      <Tr>
                        <Th>Date</Th>
                        <Th>Income</Th>
                        <Th>Expenses</Th>
                        <Th>Net Profit</Th>
                        <Th>Closing Balance</Th>
                      </Tr>
                    </THead>
                    <tbody>
                      {paginatedRecords.map((row) => (
                        <Tr key={row.id}>
                          <Td className="font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">{formatDate(row.business_date)}</Td>
                          <Td>{formatRupee(row.business_income)}</Td>
                          <Td>{formatRupee(row.total_expenses)}</Td>
                          <Td className={row.net_profit >= 0 ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-red-500 dark:text-red-400 font-semibold'}>
                            {formatRupee(row.net_profit)}
                          </Td>
                          <Td>{formatRupee(row.closing_balance)}</Td>
                        </Tr>
                      ))}
                    </tbody>
                  </Table>
                  {totalPages > 1 && (
                    <div className="p-4 border-t border-slate-100 dark:border-slate-700">
                      <Pagination currentPage={currentPage} totalPages={totalPages} onPageChange={setCurrentPage} />
                    </div>
                  )}
                </>
              )}
            </Card>

            <Card padding="md">
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-100 mb-4">Expense Categories</h3>
              {loading ? (
                <TableSkeleton rows={5} columns={2} />
              ) : !data || data.expenseCategories.length === 0 ? (
                <EmptyState icon="fa-receipt" title="No expenses recorded" className="!py-8" />
              ) : (
                <div className="space-y-3 max-h-[26rem] overflow-y-auto pr-1">
                  {data.expenseCategories.map((cat) => (
                    <div key={cat.reason} className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-700/40">
                      <span className="text-sm font-semibold text-slate-600 dark:text-slate-300 truncate">{cat.reason}</span>
                      <span className="text-sm font-bold text-slate-800 dark:text-slate-100 shrink-0">{formatRupee(cat.amount)}</span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
};

export default FinancialReports;
