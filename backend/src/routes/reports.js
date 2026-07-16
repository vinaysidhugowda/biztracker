const express = require('express');
const { query, validationResult } = require('express-validator');
const { pool } = require('../database/connection');
const { authenticate, requirePermission, logActivity, isAdmin, enforceDataIsolation } = require('../middleware/auth');

const router = express.Router();

const num = (value) => parseFloat(value) || 0;

// Resolves which user_id a report should be scoped to, reusing the same
// isolation rules enforced elsewhere (Admin may view all data or a specific
// user's via ?userId=, Manager/Staff are always confined to their own).
// userId: null means "no filter" (Admin aggregate view across every user).
function resolveUserFilter(req, requestedUserId) {
  const userIsAdmin = isAdmin(req.user);

  if (req.dataIsolation && req.dataIsolation.enforced) {
    return { ok: true, userId: req.dataIsolation.userId };
  }
  if (!userIsAdmin && !requestedUserId) {
    return { ok: true, userId: req.user.id };
  }
  if (requestedUserId && userIsAdmin) {
    return { ok: true, userId: parseInt(requestedUserId, 10) };
  }
  if (requestedUserId && !userIsAdmin) {
    return { ok: false, userId: null };
  }
  return { ok: true, userId: null };
}

// Appends "AND user_id = $n" to a WHERE clause when the resolved filter is
// scoped to a single user, leaving the query unfiltered for an Admin's
// company-wide aggregate view.
function applyUserFilter(sql, params, userId, column = 'user_id') {
  if (userId === null) return sql;
  params.push(userId);
  return `${sql} AND ${column} = $${params.length}`;
}

// Pure UTC day-number arithmetic for shifting a date range - mirrors
// routes/dailyBusiness.js's toDayNumber() so previous-period comparisons
// never drift by a day the way naive `new Date(str).setDate(...)` math would
// once local Date getters/setters (which read/write in the server's local
// timezone) get involved.
const toDayNumber = (dateStr) => {
  const [year, month, day] = dateStr.split('-').map(Number);
  return Date.UTC(year, month - 1, day) / 86400000;
};
const fromDayNumber = (dayNumber) => new Date(dayNumber * 86400000).toISOString().split('T')[0];

// The immediately preceding period of equal length, e.g. for a 7-day range
// ending yesterday, the 7 days before that - used to compute "vs previous
// period" trend arrows on KPI cards.
function getPreviousPeriod(startDate, endDate) {
  const startDay = toDayNumber(startDate);
  const endDay = toDayNumber(endDate);
  const lengthDays = endDay - startDay + 1;
  const previousEndDay = startDay - 1;
  const previousStartDay = previousEndDay - lengthDays + 1;
  return { startDate: fromDayNumber(previousStartDay), endDate: fromDayNumber(previousEndDay) };
}

// Percentage change, null when the previous period had nothing to compare
// against (avoids a misleading "+infinity%" or divide-by-zero artifact).
function computeChangePct(current, previous) {
  if (previous === 0) return current === 0 ? 0 : null;
  return parseFloat((((current - previous) / Math.abs(previous)) * 100).toFixed(2));
}

// Lightweight totals-only aggregate (no per-day breakdown) for comparison
// periods, where only the summary numbers are needed.
async function getPeriodTotals(startDate, endDate, userId) {
  const params = [startDate, endDate];
  let sql = `
    SELECT
      COALESCE(SUM(cash + gpay + debit_card + credit_card), 0) as total_revenue,
      COALESCE(SUM(total_expenses), 0) as total_expenses,
      COALESCE(SUM(net_profit), 0) as net_profit,
      COUNT(*) as record_count
    FROM daily_business
    WHERE business_date BETWEEN $1 AND $2
  `;
  sql = applyUserFilter(sql, params, userId);
  const result = await pool.query(sql, params);
  const row = result.rows[0];
  return {
    totalRevenue: num(row.total_revenue),
    totalExpenses: num(row.total_expenses),
    netProfit: num(row.net_profit),
    recordCount: parseInt(row.record_count, 10) || 0
  };
}

// vs-previous-period comparison block reused by both /summary and /financial.
async function getPeriodComparison(startDate, endDate, current, userId) {
  const previousRange = getPreviousPeriod(startDate, endDate);
  const previous = await getPeriodTotals(previousRange.startDate, previousRange.endDate, userId);
  return {
    previousPeriod: previousRange,
    previousTotals: {
      totalRevenue: parseFloat(previous.totalRevenue.toFixed(2)),
      totalExpenses: parseFloat(previous.totalExpenses.toFixed(2)),
      netProfit: parseFloat(previous.netProfit.toFixed(2)),
      recordCount: previous.recordCount
    },
    revenueChange: computeChangePct(current.totalRevenue, previous.totalRevenue),
    expensesChange: computeChangePct(current.totalExpenses, previous.totalExpenses),
    profitChange: computeChangePct(current.netProfit, previous.netProfit)
  };
}

// Average performance by weekday within the range - surfaces which days of
// the week actually drive revenue/profit, the kind of pattern a raw
// day-by-day trend line doesn't make obvious at a glance.
async function getDayOfWeekBreakdown(startDate, endDate, userId) {
  const params = [startDate, endDate];
  let sql = `
    SELECT
      EXTRACT(DOW FROM business_date)::int as dow,
      AVG(cash + gpay + debit_card + credit_card) as avg_revenue,
      AVG(net_profit) as avg_profit,
      COUNT(*) as record_count
    FROM daily_business
    WHERE business_date BETWEEN $1 AND $2
  `;
  sql = applyUserFilter(sql, params, userId);
  sql += ' GROUP BY dow ORDER BY dow';

  const result = await pool.query(sql, params);
  const DOW_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const byDow = new Map(result.rows.map(row => [row.dow, row]));

  // Reorder Mon..Sun (standard business-week reading order) rather than
  // Postgres's native Sun=0 ordering.
  return [1, 2, 3, 4, 5, 6, 0].map(dow => {
    const row = byDow.get(dow);
    return {
      day: DOW_NAMES[dow],
      avgRevenue: row ? parseFloat(num(row.avg_revenue).toFixed(2)) : 0,
      avgProfit: row ? parseFloat(num(row.avg_profit).toFixed(2)) : 0,
      recordCount: row ? parseInt(row.record_count, 10) : 0
    };
  });
}

// Top expense reasons within a date range, unnested from the dynamic
// other_expenses_details JSONB array recorded on each daily_business row.
async function getExpenseCategoryTotals(startDate, endDate, userId, limit = 8) {
  const params = [startDate, endDate];
  let sql = `
    SELECT COALESCE(NULLIF(TRIM(elem->>'reason'), ''), 'Other') AS reason,
           SUM((elem->>'amount')::numeric) AS amount
    FROM daily_business db
    CROSS JOIN LATERAL jsonb_array_elements(COALESCE(db.other_expenses_details, '[]'::jsonb)) elem
    WHERE db.business_date BETWEEN $1 AND $2
  `;
  sql = applyUserFilter(sql, params, userId, 'db.user_id');
  sql += ` GROUP BY 1 ORDER BY amount DESC LIMIT ${parseInt(limit, 10)}`;

  const result = await pool.query(sql, params);
  return result.rows.map(row => ({ reason: row.reason, amount: num(row.amount) }));
}

// ==================== Business Analytics ====================
// KPI summary + revenue/expense/profit trend for a date range.
router.get('/summary',
  authenticate,
  enforceDataIsolation,
  requirePermission('reports', 'view'),
  logActivity,
  [
    query('startDate').isISO8601().withMessage('Start date is required'),
    query('endDate').isISO8601().withMessage('End date is required'),
    query('userId').optional().isInt(),
    query('groupBy').optional().isIn(['day', 'month'])
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { startDate, endDate, userId, groupBy = 'day' } = req.query;
      const filter = resolveUserFilter(req, userId);
      if (!filter.ok) {
        return res.status(403).json({ error: 'Access denied' });
      }

      const params = [startDate, endDate];
      let sql = `
        SELECT TO_CHAR(business_date, 'YYYY-MM-DD') AS date,
               cash, gpay, debit_card, credit_card, total_expenses, net_profit
        FROM daily_business
        WHERE business_date BETWEEN $1 AND $2
      `;
      sql = applyUserFilter(sql, params, filter.userId);
      sql += ' ORDER BY business_date ASC';

      const result = await pool.query(sql, params);

      const dayRows = result.rows.map(row => ({
        date: row.date,
        revenue: num(row.cash) + num(row.gpay) + num(row.debit_card) + num(row.credit_card),
        expenses: num(row.total_expenses),
        profit: num(row.net_profit),
        cash: num(row.cash),
        gpay: num(row.gpay),
        debitCard: num(row.debit_card),
        creditCard: num(row.credit_card)
      }));

      // Bucket by day or month using plain string slicing of the already
      // text-formatted date - avoids constructing JS Date objects from a
      // DATE column, which is what caused the timezone bug documented in
      // routes/dailyBusiness.js's toDayNumber().
      const bucketKey = (dateStr) => (groupBy === 'month' ? dateStr.slice(0, 7) : dateStr);
      const trendMap = new Map();
      dayRows.forEach(row => {
        const key = bucketKey(row.date);
        if (!trendMap.has(key)) {
          trendMap.set(key, { period: key, revenue: 0, expenses: 0, profit: 0 });
        }
        const bucket = trendMap.get(key);
        bucket.revenue += row.revenue;
        bucket.expenses += row.expenses;
        bucket.profit += row.profit;
      });
      const trend = Array.from(trendMap.values())
        .sort((a, b) => a.period.localeCompare(b.period))
        .map(bucket => ({
          period: bucket.period,
          revenue: parseFloat(bucket.revenue.toFixed(2)),
          expenses: parseFloat(bucket.expenses.toFixed(2)),
          profit: parseFloat(bucket.profit.toFixed(2))
        }));

      const totals = dayRows.reduce((acc, row) => {
        acc.totalRevenue += row.revenue;
        acc.totalExpenses += row.expenses;
        acc.netProfit += row.profit;
        acc.cash += row.cash;
        acc.gpay += row.gpay;
        acc.debitCard += row.debitCard;
        acc.creditCard += row.creditCard;
        return acc;
      }, { totalRevenue: 0, totalExpenses: 0, netProfit: 0, cash: 0, gpay: 0, debitCard: 0, creditCard: 0 });

      const recordCount = dayRows.length;
      let bestDay = null;
      let worstDay = null;
      dayRows.forEach(row => {
        if (!bestDay || row.profit > bestDay.profit) bestDay = { date: row.date, profit: row.profit };
        if (!worstDay || row.profit < worstDay.profit) worstDay = { date: row.date, profit: row.profit };
      });

      const [expenseCategories, comparison, dayOfWeekBreakdown] = await Promise.all([
        getExpenseCategoryTotals(startDate, endDate, filter.userId),
        getPeriodComparison(startDate, endDate, {
          totalRevenue: totals.totalRevenue,
          totalExpenses: totals.totalExpenses,
          netProfit: totals.netProfit
        }, filter.userId),
        getDayOfWeekBreakdown(startDate, endDate, filter.userId)
      ]);

      res.json({
        period: { startDate, endDate },
        kpis: {
          totalRevenue: parseFloat(totals.totalRevenue.toFixed(2)),
          totalExpenses: parseFloat(totals.totalExpenses.toFixed(2)),
          netProfit: parseFloat(totals.netProfit.toFixed(2)),
          profitMargin: totals.totalRevenue > 0 ? parseFloat(((totals.netProfit / totals.totalRevenue) * 100).toFixed(2)) : 0,
          avgDailyRevenue: recordCount > 0 ? parseFloat((totals.totalRevenue / recordCount).toFixed(2)) : 0,
          avgDailyProfit: recordCount > 0 ? parseFloat((totals.netProfit / recordCount).toFixed(2)) : 0,
          recordCount,
          bestDay,
          worstDay
        },
        paymentBreakdown: {
          cash: parseFloat(totals.cash.toFixed(2)),
          gpay: parseFloat(totals.gpay.toFixed(2)),
          debitCard: parseFloat(totals.debitCard.toFixed(2)),
          creditCard: parseFloat(totals.creditCard.toFixed(2))
        },
        trend,
        expenseCategories,
        comparison,
        dayOfWeekBreakdown
      });
    } catch (error) {
      next(error);
    }
  }
);

// ==================== Financial Reports ====================
// Income vs expenses table for a date range, with category breakdown.
router.get('/financial',
  authenticate,
  enforceDataIsolation,
  requirePermission('reports', 'view'),
  logActivity,
  [
    query('startDate').isISO8601().withMessage('Start date is required'),
    query('endDate').isISO8601().withMessage('End date is required'),
    query('userId').optional().isInt()
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { startDate, endDate, userId } = req.query;
      const filter = resolveUserFilter(req, userId);
      if (!filter.ok) {
        return res.status(403).json({ error: 'Access denied' });
      }

      const params = [startDate, endDate];
      let sql = `
        SELECT id, business_date, cash, gpay, debit_card, credit_card,
               opening_balance, total_expenses, net_profit, closing_balance,
               other_expenses_details
        FROM daily_business
        WHERE business_date BETWEEN $1 AND $2
      `;
      sql = applyUserFilter(sql, params, filter.userId);
      sql += ' ORDER BY business_date DESC LIMIT 2000';

      const result = await pool.query(sql, params);

      const records = result.rows.map(row => {
        const businessIncome = num(row.cash) + num(row.gpay) + num(row.debit_card) + num(row.credit_card);
        return {
          id: row.id,
          business_date: row.business_date,
          cash: num(row.cash),
          gpay: num(row.gpay),
          debit_card: num(row.debit_card),
          credit_card: num(row.credit_card),
          business_income: parseFloat(businessIncome.toFixed(2)),
          total_expenses: num(row.total_expenses),
          net_profit: num(row.net_profit),
          closing_balance: num(row.closing_balance),
          expenses_details: Array.isArray(row.other_expenses_details) ? row.other_expenses_details : []
        };
      });

      const totals = records.reduce((acc, row) => {
        acc.cash += row.cash;
        acc.gpay += row.gpay;
        acc.debitCard += row.debit_card;
        acc.creditCard += row.credit_card;
        acc.totalRevenue += row.business_income;
        acc.totalExpenses += row.total_expenses;
        acc.netProfit += row.net_profit;
        return acc;
      }, { cash: 0, gpay: 0, debitCard: 0, creditCard: 0, totalRevenue: 0, totalExpenses: 0, netProfit: 0 });

      const [expenseCategories, comparison] = await Promise.all([
        getExpenseCategoryTotals(startDate, endDate, filter.userId, 20),
        getPeriodComparison(startDate, endDate, {
          totalRevenue: totals.totalRevenue,
          totalExpenses: totals.totalExpenses,
          netProfit: totals.netProfit
        }, filter.userId)
      ]);

      res.json({
        period: { startDate, endDate },
        records,
        totals: {
          cash: parseFloat(totals.cash.toFixed(2)),
          gpay: parseFloat(totals.gpay.toFixed(2)),
          debitCard: parseFloat(totals.debitCard.toFixed(2)),
          creditCard: parseFloat(totals.creditCard.toFixed(2)),
          totalRevenue: parseFloat(totals.totalRevenue.toFixed(2)),
          totalExpenses: parseFloat(totals.totalExpenses.toFixed(2)),
          netProfit: parseFloat(totals.netProfit.toFixed(2)),
          profitMargin: totals.totalRevenue > 0 ? parseFloat(((totals.netProfit / totals.totalRevenue) * 100).toFixed(2)) : 0
        },
        expenseCategories,
        comparison
      });
    } catch (error) {
      next(error);
    }
  }
);

// ==================== Stock Reports ====================
// Current inventory levels, movement, and low-stock flags from Stock Check,
// plus the latest Liter Statement summary for context.
router.get('/stock',
  authenticate,
  requirePermission('reports', 'view'),
  logActivity,
  [
    query('categoryId').optional().isInt(),
    query('search').optional().trim(),
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
    query('lowStockThreshold').optional().isInt({ min: 0 }),
    query('month').optional().isInt({ min: 1, max: 12 }),
    query('year').optional().isInt({ min: 2000 })
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { categoryId, search, startDate, endDate, month, year } = req.query;
      const lowStockThreshold = req.query.lowStockThreshold !== undefined ? parseInt(req.query.lowStockThreshold, 10) : 10;

      let sql = `
        SELECT
          c.id as category_id,
          c.name as category_name,
          ub.name as brand_name,
          bv.id as variant_id,
          bv.size,
          bv.package_type,
          bv.current_count,
          COUNT(se.id) as entry_count,
          SUM(CASE WHEN se.type = 'in' THEN se.count ELSE 0 END) as total_in,
          SUM(CASE WHEN se.type = 'out' THEN se.count ELSE 0 END) as total_out
        FROM brand_variants bv
        JOIN user_brands ub ON bv.brand_id = ub.id
        JOIN stock_categories c ON ub.category_id = c.id
        LEFT JOIN stock_entries se ON bv.id = se.brand_id
          AND se.entry_date BETWEEN COALESCE($2, se.entry_date) AND COALESCE($3, se.entry_date)
        WHERE ub.user_id = $1
      `;
      const params = [req.user.id, startDate || null, endDate || null];
      let paramCount = 4;

      if (categoryId) {
        sql += ` AND ub.category_id = $${paramCount++}`;
        params.push(categoryId);
      }
      if (search) {
        sql += ` AND ub.name ILIKE $${paramCount++}`;
        params.push(`%${search}%`);
      }

      sql += ' GROUP BY c.id, c.name, ub.name, bv.id, bv.size, bv.package_type, bv.current_count ORDER BY c.name, ub.name, bv.size';

      const result = await pool.query(sql, params);

      const categorySummary = new Map();
      const stock = result.rows.map(row => {
        let displayName = row.brand_name;
        if (row.package_type && !displayName.toUpperCase().endsWith(`- ${row.package_type.toUpperCase()}`)) {
          displayName = `${displayName} - ${row.package_type}`;
        }
        const currentCount = parseInt(row.current_count, 10) || 0;
        const isLowStock = currentCount <= lowStockThreshold;

        if (!categorySummary.has(row.category_id)) {
          categorySummary.set(row.category_id, {
            categoryId: row.category_id,
            categoryName: row.category_name,
            totalBrands: 0,
            totalUnits: 0,
            lowStockCount: 0
          });
        }
        const summary = categorySummary.get(row.category_id);
        summary.totalBrands += 1;
        summary.totalUnits += currentCount;
        if (isLowStock) summary.lowStockCount += 1;

        return {
          categoryId: row.category_id,
          categoryName: row.category_name,
          brandName: displayName,
          variantId: row.variant_id,
          size: row.size,
          packageType: row.package_type,
          currentCount,
          isLowStock,
          totalIn: parseInt(row.total_in, 10) || 0,
          totalOut: parseInt(row.total_out, 10) || 0,
          entryCount: parseInt(row.entry_count, 10) || 0
        };
      });

      // Latest (or requested) Liter Statement, for a liters-based cross-check
      // against the bottle-count stock above.
      let literStatement = null;
      const literParams = [req.user.id];
      let literSql = 'SELECT id, month, year, range, shop_name, code FROM liter_statements WHERE user_id = $1';
      if (month && year) {
        literSql += ' AND month = $2 AND year = $3';
        literParams.push(month, year);
      }
      literSql += ' ORDER BY year DESC, month DESC LIMIT 1';

      const statementResult = await pool.query(literSql, literParams);
      if (statementResult.rows.length > 0) {
        const statement = statementResult.rows[0];
        const itemsResult = await pool.query(
          'SELECT category, opening, purchase, sales, closing FROM statement_items WHERE statement_id = $1 ORDER BY category',
          [statement.id]
        );
        const items = itemsResult.rows.map(item => ({
          category: item.category,
          opening: num(item.opening),
          purchase: num(item.purchase),
          sales: num(item.sales),
          closing: num(item.closing)
        }));
        const totals = items.reduce((acc, item) => {
          if (item.category !== 'Beer') {
            acc.opening += item.opening;
            acc.purchase += item.purchase;
            acc.sales += item.sales;
            acc.closing += item.closing;
          }
          return acc;
        }, { opening: 0, purchase: 0, sales: 0, closing: 0 });

        literStatement = {
          month: statement.month,
          year: statement.year,
          shopName: statement.shop_name,
          items,
          totals: {
            opening: parseFloat(totals.opening.toFixed(3)),
            purchase: parseFloat(totals.purchase.toFixed(3)),
            sales: parseFloat(totals.sales.toFixed(3)),
            closing: parseFloat(totals.closing.toFixed(3))
          }
        };
      }

      res.json({
        filters: { categoryId: categoryId || null, search: search || null, lowStockThreshold },
        categories: Array.from(categorySummary.values()),
        stock,
        literStatement
      });
    } catch (error) {
      next(error);
    }
  }
);

// ==================== Monthly Reports ====================
// Month-over-month income/expense/profit summary for a year.
router.get('/monthly',
  authenticate,
  enforceDataIsolation,
  requirePermission('reports', 'view'),
  logActivity,
  [
    query('year').optional().isInt({ min: 2000 }),
    query('userId').optional().isInt()
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { userId } = req.query;
      const currentYear = req.query.year ? parseInt(req.query.year, 10) : new Date().getFullYear();
      const filter = resolveUserFilter(req, userId);
      if (!filter.ok) {
        return res.status(403).json({ error: 'Access denied' });
      }

      const params = [currentYear];
      let sql = `
        SELECT
          TO_CHAR(business_date, 'YYYY-MM') as month,
          SUM(cash) as cash,
          SUM(gpay) as gpay,
          SUM(debit_card) as debit_card,
          SUM(credit_card) as credit_card,
          SUM(cash + gpay + debit_card + credit_card) as total_revenue,
          SUM(total_expenses) as total_expenses,
          SUM(net_profit) as net_profit,
          COUNT(*) as record_count
        FROM daily_business
        WHERE EXTRACT(YEAR FROM business_date) = $1
      `;
      sql = applyUserFilter(sql, params, filter.userId);
      sql += ' GROUP BY month ORDER BY month ASC';

      const result = await pool.query(sql, params);

      const monthly = result.rows.map(row => ({
        month: row.month,
        cash: num(row.cash),
        gpay: num(row.gpay),
        debitCard: num(row.debit_card),
        creditCard: num(row.credit_card),
        totalRevenue: num(row.total_revenue),
        totalExpenses: num(row.total_expenses),
        netProfit: num(row.net_profit),
        recordCount: parseInt(row.record_count, 10) || 0
      }));

      // Month-over-month growth, compared against the previous *entry* in
      // this already-chronological list (not necessarily the calendar month
      // before, if a month has no records).
      monthly.forEach((row, index) => {
        if (index === 0) {
          row.momGrowth = null;
          return;
        }
        const prevProfit = monthly[index - 1].netProfit;
        row.momGrowth = prevProfit !== 0
          ? parseFloat((((row.netProfit - prevProfit) / Math.abs(prevProfit)) * 100).toFixed(2))
          : null;
      });

      const yearTotals = monthly.reduce((acc, row) => {
        acc.totalRevenue += row.totalRevenue;
        acc.totalExpenses += row.totalExpenses;
        acc.netProfit += row.netProfit;
        acc.recordCount += row.recordCount;
        return acc;
      }, { totalRevenue: 0, totalExpenses: 0, netProfit: 0, recordCount: 0 });

      let bestMonth = null;
      let worstMonth = null;
      monthly.forEach(row => {
        if (!bestMonth || row.netProfit > bestMonth.netProfit) bestMonth = { month: row.month, netProfit: row.netProfit };
        if (!worstMonth || row.netProfit < worstMonth.netProfit) worstMonth = { month: row.month, netProfit: row.netProfit };
      });

      // Year-over-year comparison, reusing the same totals-only aggregate as
      // the period comparisons above (a full calendar year is just a
      // date range from Jan 1 to Dec 31).
      const previousYear = currentYear - 1;
      const previousYearTotals = await getPeriodTotals(`${previousYear}-01-01`, `${previousYear}-12-31`, filter.userId);

      res.json({
        year: currentYear,
        monthly,
        yearTotals: {
          totalRevenue: parseFloat(yearTotals.totalRevenue.toFixed(2)),
          totalExpenses: parseFloat(yearTotals.totalExpenses.toFixed(2)),
          netProfit: parseFloat(yearTotals.netProfit.toFixed(2)),
          recordCount: yearTotals.recordCount
        },
        bestMonth,
        worstMonth,
        yoyComparison: previousYearTotals.recordCount > 0 ? {
          previousYear,
          previousYearTotals,
          revenueChange: computeChangePct(yearTotals.totalRevenue, previousYearTotals.totalRevenue),
          expensesChange: computeChangePct(yearTotals.totalExpenses, previousYearTotals.totalExpenses),
          profitChange: computeChangePct(yearTotals.netProfit, previousYearTotals.netProfit)
        } : null
      });
    } catch (error) {
      next(error);
    }
  }
);

module.exports = router;
