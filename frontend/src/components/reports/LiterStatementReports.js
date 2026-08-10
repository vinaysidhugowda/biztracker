import React, { useEffect, useMemo, useState } from 'react';
import api from '../../utils/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { getErrorMessage } from '../../utils/errorHandler';
import { formatMonthLabel } from '../../utils/reportUtils';
import Card from '../common/Card';
import Button from '../common/Button';
import PageHeader from '../common/PageHeader';
import EmptyState from '../common/EmptyState';
import { TableSkeleton } from '../common/Skeleton';
import { Table, THead, Th, Tr, Td } from '../common/Table';
import { FormField, Select } from '../common/FormField';
import ExportButtons from './ExportButtons';

const LiterStatementReports = ({ onBack }) => {
  const { hasPermission } = useAuth();
  const toast = useToast();

  const [statements, setStatements] = useState([]);
  const [selectedYear, setSelectedYear] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    api.get('/liter-statements')
      .then((res) => {
        if (!cancelled) {
          const sorted = (res.data.statements || []).sort((a, b) => {
            if (a.year !== b.year) return b.year - a.year;
            return b.month - a.month;
          });
          setStatements(sorted);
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
  }, [toast]);

  const years = useMemo(() => {
    const uniqueYears = [...new Set(statements.map(s => s.year))].sort((a, b) => b - a);
    return uniqueYears;
  }, [statements]);

  const filteredData = useMemo(() => {
    let data = statements;
    if (selectedYear) {
      data = data.filter(s => s.year.toString() === selectedYear.toString());
    }
    
    return data.map(stmt => {
      const opening = stmt.totals?.opening || 0;
      const purchase = stmt.totals?.purchase || 0;
      const sales = stmt.totals?.sales || 0;
      const closing = stmt.totals?.closing || 0;
      const total = opening + purchase;

      return {
        id: stmt.id,
        label: `${formatMonthLabel(stmt.month)} ${stmt.year}`,
        month: stmt.month,
        year: stmt.year,
        opening,
        purchase,
        total,
        sales,
        closing
      };
    });
  }, [statements, selectedYear]);

  const formatLiters = (val) => Number(val).toLocaleString('en-IN', { maximumFractionDigits: 3 });

  const exportColumns = [
    { key: 'label', label: 'Month' },
    { key: 'opening', label: 'Opening' },
    { key: 'purchase', label: 'Purchase' },
    { key: 'total', label: 'Total' },
    { key: 'sales', label: 'Sales' },
    { key: 'closing', label: 'Closing Balance' }
  ];

  return (
    <div className="max-w-7xl mx-auto px-2 sm:px-3">
      <PageHeader
        icon="fa-wine-bottle"
        title="Liter Statement Reports"
        subtitle="Monthly liter sales and stock breakdown"
        actions={
          <Button variant="ghost" size="sm" icon="fa-arrow-left" onClick={onBack}>
            Back to Reports
          </Button>
        }
      />

      <Card className="mb-6" padding="md">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <FormField label="Filter by Year" className="w-32 mb-0">
            <Select value={selectedYear} onChange={(e) => setSelectedYear(e.target.value)}>
              <option value="">All Years</option>
              {years.map(y => (
                <option key={y} value={y}>{y}</option>
              ))}
            </Select>
          </FormField>
          
          <div className="flex items-end">
            {hasPermission('reports', 'export') && (
              <ExportButtons
                title="Liter Statement Report"
                columns={exportColumns}
                rows={filteredData}
                filename={`liter-statement-report${selectedYear ? '-' + selectedYear : ''}`}
              />
            )}
          </div>
        </div>
      </Card>

      {error && !loading && (
        <EmptyState icon="fa-triangle-exclamation" title="Couldn't load liter statements" description={error} />
      )}

      {loading ? (
        <Card padding="md" className="mb-6"><TableSkeleton rows={6} columns={6} /></Card>
      ) : filteredData.length === 0 ? (
        <Card className="mb-6">
          <EmptyState icon="fa-wine-bottle" title="No liter statements found" description="Adjust your filters or create a liter statement first." />
        </Card>
      ) : (
        <Card padding="none" className="mb-6 overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-700">
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">Liter Statements Data</h3>
          </div>
          <Table>
            <THead>
              <Tr>
                <Th>Month</Th>
                <Th>Opening</Th>
                <Th>Purchase</Th>
                <Th>Total</Th>
                <Th>Sales</Th>
                <Th>Closing Balance</Th>
              </Tr>
            </THead>
            <tbody>
              {filteredData.map((row) => (
                <Tr key={row.id}>
                  <Td className="font-semibold text-slate-700 dark:text-slate-200">
                    {row.label}
                  </Td>
                  <Td>{formatLiters(row.opening)}</Td>
                  <Td>{formatLiters(row.purchase)}</Td>
                  <Td className="font-semibold">{formatLiters(row.total)}</Td>
                  <Td className="text-emerald-600 dark:text-emerald-400 font-semibold">{formatLiters(row.sales)}</Td>
                  <Td className="text-blue-600 dark:text-blue-400 font-semibold">{formatLiters(row.closing)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
    </div>
  );
};

export default LiterStatementReports;
