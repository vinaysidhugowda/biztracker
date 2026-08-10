import React, { useEffect, useRef, useState } from 'react';
import {
  ResponsiveContainer, BarChart, Bar, Cell,
  CartesianGrid, XAxis, YAxis, Tooltip
} from 'recharts';
import api from '../../utils/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { getErrorMessage } from '../../utils/errorHandler';
import { CHART_COLORS } from '../../utils/chartTheme';
import Card from '../common/Card';
import Button from '../common/Button';
import PageHeader from '../common/PageHeader';
import EmptyState from '../common/EmptyState';
import Badge from '../common/Badge';
import { FormField, Input, Select } from '../common/FormField';
import { TableSkeleton } from '../common/Skeleton';
import { Table, THead, Th, Tr, Td } from '../common/Table';
import Pagination from '../common/Pagination';
import KpiCard from './KpiCard';
import ExportButtons from './ExportButtons';
import ChartTooltip from './ChartTooltip';

const ITEMS_PER_PAGE = 10;
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const StockReports = ({ onBack }) => {
  const { hasPermission } = useAuth();
  const toast = useToast();

  const [categories, setCategories] = useState([]);
  const [categoryId, setCategoryId] = useState('');
  const [search, setSearch] = useState('');
  const [threshold, setThreshold] = useState(10);
  const [literFilter, setLiterFilter] = useState({ month: '', year: '' });

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const categoryChartRef = useRef(null);

  useEffect(() => {
    api.get('/stock/categories')
      .then((res) => setCategories(res.data.categories || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    const params = { lowStockThreshold: threshold };
    if (categoryId) params.categoryId = categoryId;
    if (search) params.search = search;
    if (literFilter.month && literFilter.year) {
      params.month = literFilter.month;
      params.year = literFilter.year;
    }

    api.get('/reports/stock', { params })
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
  }, [categoryId, search, threshold, literFilter.month, literFilter.year]);

  const stock = data?.stock || [];
  const totalPages = Math.ceil(stock.length / ITEMS_PER_PAGE);
  const paginatedStock = stock.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE);

  const totalUnits = stock.reduce((sum, row) => sum + row.currentCount, 0);
  const lowStockCount = stock.filter((row) => row.isLowStock).length;
  
  const totalUnitsSold = stock.reduce((sum, row) => sum + row.totalOut, 0);
  const totalUnitsRestocked = stock.reduce((sum, row) => sum + row.totalIn, 0);

  const topMovingBrands = [...stock].sort((a, b) => b.totalOut - a.totalOut).filter(row => row.totalOut > 0).slice(0, 5).map(row => ({
    name: row.brandName,
    units: row.totalOut
  }));

  const topRestockedBrands = [...stock].sort((a, b) => b.totalIn - a.totalIn).filter(row => row.totalIn > 0).slice(0, 5).map(row => ({
    name: row.brandName,
    units: row.totalIn
  }));

  const categoryChartData = data?.categories || [];

  const exportColumns = [
    { key: 'categoryName', label: 'Category' },
    { key: 'brandName', label: 'Brand' },
    { key: 'size', label: 'Size' },
    { key: 'currentCount', label: 'Current Stock' },
    { key: 'totalIn', label: 'Total In' },
    { key: 'totalOut', label: 'Total Out' }
  ];

  const exportSummary = [
    { label: 'Total Units', value: totalUnits.toLocaleString('en-IN') },
    { label: 'Categories', value: String(categoryChartData.length) },
    { label: 'Low Stock', value: String(lowStockCount) }
  ];

  return (
    <div className="max-w-7xl mx-auto px-2 sm:px-3">
      <PageHeader
        icon="fa-boxes"
        title="Stock Reports"
        subtitle="Inventory levels, movement, and low-stock alerts"
        actions={
          <Button variant="ghost" size="sm" icon="fa-arrow-left" onClick={onBack}>
            Back to Reports
          </Button>
        }
      />

      <Card className="mb-6" padding="md">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <FormField label="Category">
            <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">All Categories</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>{cat.name}</option>
              ))}
            </Select>
          </FormField>
          <FormField label="Search Brand">
            <Input type="text" placeholder="Search by brand name..." value={search} onChange={(e) => setSearch(e.target.value)} />
          </FormField>
          <FormField label="Low Stock Threshold" hint="Flag items at or below this count">
            <Input type="number" min="0" value={threshold} onChange={(e) => setThreshold(Math.max(0, parseInt(e.target.value, 10) || 0))} />
          </FormField>
          <div className="flex items-end">
            {hasPermission('reports', 'export') && (
              <ExportButtons
                title="Stock Report"
                columns={exportColumns}
                rows={stock}
                filename="stock-report"
                summary={exportSummary}
                chartRef={categoryChartRef}
              />
            )}
          </div>
        </div>
      </Card>

      {error && !loading && (
        <EmptyState icon="fa-triangle-exclamation" title="Couldn't load stock data" description={error} />
      )}

      {!error && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <KpiCard icon="fa-cubes" label="Total Units in Stock" value={totalUnits.toLocaleString('en-IN')} color="from-blue-500 to-cyan-500" />
            <KpiCard icon="fa-arrow-right-from-bracket" label="Units Sold (Out)" value={totalUnitsSold.toLocaleString('en-IN')} color="from-emerald-500 to-green-500" />
            <KpiCard icon="fa-arrow-right-to-bracket" label="Units Restocked (In)" value={totalUnitsRestocked.toLocaleString('en-IN')} color="from-purple-500 to-indigo-500" />
            <KpiCard
              icon="fa-triangle-exclamation"
              label="Low Stock Items"
              value={lowStockCount}
              subtext={lowStockCount > 0 ? 'Needs restocking' : 'All good'}
              color={lowStockCount > 0 ? 'from-red-500 to-rose-500' : 'from-emerald-500 to-green-500'}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
            {topMovingBrands.length > 0 ? (
              <Card padding="md">
                <h3 className="text-base font-bold text-slate-800 dark:text-slate-100 mb-4">Top 5 Fast-Moving Brands</h3>
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={topMovingBrands} layout="vertical" margin={{ top: 0, right: 20, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 11, fill: CHART_COLORS.axis }} tickLine={false} axisLine={{ stroke: CHART_COLORS.grid }} />
                    <YAxis dataKey="name" type="category" width={120} tick={{ fontSize: 11, fill: CHART_COLORS.axis }} tickLine={false} axisLine={false} />
                    <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(148,163,184,0.08)' }} />
                    <Bar dataKey="units" name="Units Sold" fill={CHART_COLORS.profit} radius={[0, 4, 4, 0]} barSize={24} />
                  </BarChart>
                </ResponsiveContainer>
              </Card>
            ) : (
              <Card padding="md">
                <h3 className="text-base font-bold text-slate-800 dark:text-slate-100 mb-4">Top 5 Fast-Moving Brands</h3>
                <EmptyState icon="fa-chart-bar" title="No sales data" description="Start entering daily stock check data." />
              </Card>
            )}

            {topRestockedBrands.length > 0 ? (
              <Card padding="md">
                <h3 className="text-base font-bold text-slate-800 dark:text-slate-100 mb-4">Most Restocked Brands</h3>
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={topRestockedBrands} layout="vertical" margin={{ top: 0, right: 20, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 11, fill: CHART_COLORS.axis }} tickLine={false} axisLine={{ stroke: CHART_COLORS.grid }} />
                    <YAxis dataKey="name" type="category" width={120} tick={{ fontSize: 11, fill: CHART_COLORS.axis }} tickLine={false} axisLine={false} />
                    <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(148,163,184,0.08)' }} />
                    <Bar dataKey="units" name="Units Restocked" fill={CHART_COLORS.revenue} radius={[0, 4, 4, 0]} barSize={24} />
                  </BarChart>
                </ResponsiveContainer>
              </Card>
            ) : (
              <Card padding="md">
                <h3 className="text-base font-bold text-slate-800 dark:text-slate-100 mb-4">Most Restocked Brands</h3>
                <EmptyState icon="fa-boxes-packing" title="No restock data" description="Start entering daily stock check data." />
              </Card>
            )}
          </div>

          {categoryChartData.length > 0 && (
            <Card className="mb-6" padding="md">
              <div ref={categoryChartRef} className="bg-white dark:bg-slate-800 p-1">
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-100 mb-1">Units by Category</h3>
              <p className="text-xs text-slate-400 dark:text-slate-500 mb-4">
                <span className="inline-block w-2.5 h-2.5 rounded-full mr-1.5 align-middle" style={{ backgroundColor: CHART_COLORS.revenue }}></span>
                Healthy stock
                <span className="inline-block w-2.5 h-2.5 rounded-full ml-4 mr-1.5 align-middle" style={{ backgroundColor: CHART_COLORS.expenses }}></span>
                Has low-stock items
              </p>
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={categoryChartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} vertical={false} />
                  <XAxis dataKey="categoryName" tick={{ fontSize: 11, fill: CHART_COLORS.axis }} tickLine={false} axisLine={{ stroke: CHART_COLORS.grid }} />
                  <YAxis tick={{ fontSize: 11, fill: CHART_COLORS.axis }} tickLine={false} axisLine={false} width={36} allowDecimals={false} />
                  <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(148,163,184,0.08)' }} />
                  <Bar dataKey="totalUnits" name="Units" radius={[6, 6, 0, 0]} maxBarSize={56}>
                    {categoryChartData.map((entry) => (
                      <Cell key={entry.categoryId} fill={entry.lowStockCount > 0 ? CHART_COLORS.expenses : CHART_COLORS.revenue} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
              </div>
            </Card>
          )}

          <Card padding="none" className="mb-6 overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-700">
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">Current Stock Status</h3>
            </div>
            {loading ? (
              <TableSkeleton rows={6} columns={5} />
            ) : stock.length === 0 ? (
              <EmptyState icon="fa-box-open" title="No stock data found" description="Add brands in Stock Check to see them here." />
            ) : (
              <>
                <Table>
                  <THead>
                    <Tr>
                      <Th>Category</Th>
                      <Th>Brand</Th>
                      <Th>Size</Th>
                      <Th>Current Stock</Th>
                      <Th>In / Out</Th>
                      <Th>Status</Th>
                    </Tr>
                  </THead>
                  <tbody>
                    {paginatedStock.map((row) => (
                      <Tr key={row.variantId}>
                        <Td>{row.categoryName}</Td>
                        <Td className="font-semibold text-slate-700 dark:text-slate-200">{row.brandName}</Td>
                        <Td>{row.size}</Td>
                        <Td className="font-bold">{row.currentCount}</Td>
                        <Td>
                          <span className="text-emerald-600 dark:text-emerald-400">+{row.totalIn}</span>
                          {' / '}
                          <span className="text-red-500 dark:text-red-400">-{row.totalOut}</span>
                        </Td>
                        <Td>
                          {row.isLowStock ? (
                            <Badge color="danger"><i className="fas fa-triangle-exclamation mr-1"></i>Low Stock</Badge>
                          ) : (
                            <Badge color="success">In Stock</Badge>
                          )}
                        </Td>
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
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">Liter Statement Summary</h3>
              <div className="flex items-center gap-2">
                <Select
                  value={literFilter.month}
                  onChange={(e) => setLiterFilter((prev) => ({
                    ...prev,
                    month: e.target.value,
                    year: e.target.value && !prev.year ? new Date().getFullYear() : prev.year
                  }))}
                  className="!py-2 !text-xs w-auto"
                >
                  <option value="">Latest available</option>
                  {MONTH_NAMES.map((name, idx) => (
                    <option key={name} value={idx + 1}>{name}</option>
                  ))}
                </Select>
                {literFilter.month && (
                  <Input
                    type="number"
                    placeholder="Year"
                    value={literFilter.year}
                    onChange={(e) => setLiterFilter((prev) => ({ ...prev, year: e.target.value }))}
                    className="!py-2 !text-xs w-24"
                  />
                )}
              </div>
            </div>

            {!data?.literStatement ? (
              <EmptyState icon="fa-file-alt" title="No liter statement found" description="Create one from the Liter Statement page." className="!py-8" />
            ) : (
              <>
                <p className="text-xs text-slate-400 dark:text-slate-500 mb-4">
                  Showing {MONTH_NAMES[data.literStatement.month - 1]} {data.literStatement.year}
                  {data.literStatement.shopName ? ` · ${data.literStatement.shopName}` : ''}
                </p>
                <Table>
                  <THead>
                    <Tr>
                      <Th>Category</Th>
                      <Th>Opening</Th>
                      <Th>Purchase</Th>
                      <Th>Sales</Th>
                      <Th>Closing</Th>
                    </Tr>
                  </THead>
                  <tbody>
                    {data.literStatement.items.map((item) => (
                      <Tr key={item.category}>
                        <Td className="font-semibold text-slate-700 dark:text-slate-200">{item.category}</Td>
                        <Td>{item.opening.toFixed(3)}</Td>
                        <Td>{item.purchase.toFixed(3)}</Td>
                        <Td>{item.sales.toFixed(3)}</Td>
                        <Td className="font-bold">{item.closing.toFixed(3)}</Td>
                      </Tr>
                    ))}
                    <Tr className="bg-slate-50 dark:bg-slate-700/30">
                      <Td className="font-bold">Total (excl. Beer)</Td>
                      <Td className="font-bold">{data.literStatement.totals.opening.toFixed(3)}</Td>
                      <Td className="font-bold">{data.literStatement.totals.purchase.toFixed(3)}</Td>
                      <Td className="font-bold">{data.literStatement.totals.sales.toFixed(3)}</Td>
                      <Td className="font-bold">{data.literStatement.totals.closing.toFixed(3)}</Td>
                    </Tr>
                  </tbody>
                </Table>
              </>
            )}
          </Card>
        </>
      )}
    </div>
  );
};

export default StockReports;
