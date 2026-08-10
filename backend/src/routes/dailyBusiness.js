const express = require('express');
const { body, validationResult, query } = require('express-validator');
const { pool } = require('../database/connection');
const { authenticate, requirePermission, logActivity, isAdmin, enforceStaffRestrictions, enforceDataIsolation } = require('../middleware/auth');

const router = express.Router();

// Convert a date (either a 'YYYY-MM-DD' string from a request body, or a
// Date object as returned by node-postgres for a DATE column, which it
// constructs in *local* time) into a day number based only on its calendar
// year/month/day. Comparing raw Date objects/timestamps here is what caused
// the original bug: a request-body string parsed by `new Date(str)` is
// treated as UTC midnight while a DB-returned DATE is local midnight, so the
// two would disagree by a day whenever the server's UTC offset isn't zero.
const toDayNumber = (dateInput) => {
  if (dateInput instanceof Date) {
    return Date.UTC(dateInput.getFullYear(), dateInput.getMonth(), dateInput.getDate()) / 86400000;
  }
  const [year, month, day] = String(dateInput).split('-').map(Number);
  return Date.UTC(year, month - 1, day) / 86400000;
};

const limitReasonWords = (text = '', maxWords = 100) => {
  if (!text) return '';
  const words = text.toString().trim().split(/\s+/);
  return words.slice(0, maxWords).join(' ');
};

// Normalize dynamic expenses list and totals
function normalizeExpenses(expensesInput, dataFallback = {}) {
  let expenses = [];

  if (Array.isArray(expensesInput)) {
    expenses = expensesInput;
  } else if (typeof expensesInput === 'string') {
    try {
      const parsed = JSON.parse(expensesInput);
      if (Array.isArray(parsed)) expenses = parsed;
    } catch (_) {
      expenses = [];
    }
  } else if (Array.isArray(dataFallback.other_expenses_details)) {
    expenses = dataFallback.other_expenses_details;
  }

  // Fallback to legacy fixed expenses if no dynamic entries are provided
  if (!expenses.length) {
    const legacy = [
      { reason: 'Excise Person', amount: parseFloat(dataFallback.excise_person) || 0 },
      { reason: 'Police Person', amount: parseFloat(dataFallback.police_person) || 0 },
      { reason: 'Food', amount: parseFloat(dataFallback.food) || 0 },
      { reason: 'Salary Payment', amount: parseFloat(dataFallback.salary_payment) || 0 },
      { reason: 'Other Expenses', amount: parseFloat(dataFallback.other_expenses) || 0 }
    ].filter(item => item.amount > 0);
    expenses = legacy;
  }

  const normalized = expenses
    .map(exp => {
      const amount = parseFloat(exp.amount);
      const safeAmount = Number.isFinite(amount) && amount >= 0 ? amount : 0;
      const reason = limitReasonWords(exp.reason || '').trim();
      return {
        reason: reason || 'Expense',
        amount: parseFloat(safeAmount.toFixed(2))
      };
    })
    .filter(exp => exp.amount > 0 || exp.reason);

  const total = normalized.reduce((sum, item) => sum + (parseFloat(item.amount) || 0), 0);

  return { normalizedExpenses: normalized, expensesTotal: parseFloat(total.toFixed(2)) };
}

// Calculate totals using dynamic expenses
function calculateTotals(data) {
  const opening = parseFloat(data.opening_balance) || 0;
  const cash = parseFloat(data.cash) || 0;
  const gpay = parseFloat(data.gpay) || 0;
  const debitCard = parseFloat(data.debit_card) || 0;
  const creditCard = parseFloat(data.credit_card) || 0;

  const { normalizedExpenses, expensesTotal } = normalizeExpenses(data.expenses || data.other_expenses_details, data);

  // Business income (excluding opening balance)
  const businessIncome = cash + gpay + debitCard + creditCard;
  // Total income (including opening balance)
  const totalIncome = opening + businessIncome;
  // Total expenses from dynamic list (or legacy fallback)
  const totalExpenses = expensesTotal;
  // Net profit = Business Income - Expenses (excluding opening balance, as it's not actual income)
  const netProfit = businessIncome - totalExpenses;
  // Closing balance = Opening balance + Cash sales - Total Expenses
  const closingBalance = opening + cash - totalExpenses;

  return { 
    businessIncome,
    totalIncome, 
    totalExpenses, 
    netProfit,
    closingBalance,
    expensesTotal,
    expensesDetails: normalizedExpenses
  };
}

async function getPreviousClosingBalance(userId, businessDate) {
  const result = await pool.query(
    `SELECT closing_balance, cash_received, business_date
     FROM daily_business
     WHERE user_id = $1 AND business_date < $2
     ORDER BY business_date DESC
     LIMIT 1`,
    [userId, businessDate]
  );
  return result.rows[0] || null;
}

// Get daily business records
router.get('/',
  authenticate,
  enforceDataIsolation,
  requirePermission('daily_business', 'view'),
  logActivity,
  [
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
    query('userId').optional().isInt()
  ],
  async (req, res, next) => {
    try {
      const { startDate, endDate, userId, limit } = req.query;
      let query = 'SELECT * FROM daily_business WHERE 1=1';
      const params = [];
      let paramCount = 1;

      // Filter by user if not admin or specific userId requested
      const userIsAdmin = isAdmin(req.user);
      
      // Apply data isolation for Manager and Staff (from middleware)
      if (req.dataIsolation && req.dataIsolation.enforced) {
        query += ` AND user_id = $${paramCount++}`;
        params.push(req.dataIsolation.userId);
      } else if (!userIsAdmin && !userId) {
        // Non-admin users can only see their own data
        query += ` AND user_id = $${paramCount++}`;
        params.push(req.user.id);
      } else if (userId && userIsAdmin) {
        // Admin can filter by specific userId
        query += ` AND user_id = $${paramCount++}`;
        params.push(userId);
      } else if (userId && !userIsAdmin) {
        // Non-admin cannot filter by other users' IDs
        return res.status(403).json({ error: 'Access denied' });
      }

      if (startDate) {
        query += ` AND business_date >= $${paramCount++}`;
        params.push(startDate);
      }
      if (endDate) {
        query += ` AND business_date <= $${paramCount++}`;
        params.push(endDate);
      }

      const queryLimit = limit ? Math.min(parseInt(limit) || 2000, 2000) : 2000;
      query += ` ORDER BY business_date DESC, created_at DESC LIMIT ${queryLimit}`;

      const result = await pool.query(query, params);
      res.json({ records: result.rows });
    } catch (error) {
      next(error);
    }
  }
);

// Get suggested opening balance (previous day's closing)
router.get('/opening-balance',
  authenticate,
  requirePermission('daily_business', 'create'),
  [
    query('business_date').isISO8601().withMessage('Valid date is required')
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { business_date } = req.query;
      const previousRecord = await getPreviousClosingBalance(req.user.id, business_date);

      if (!previousRecord) {
        return res.json({ opening_balance: null, source_date: null });
      }

      const openingBalance = (parseFloat(previousRecord.closing_balance) || 0) - (parseFloat(previousRecord.cash_received) || 0);

      res.json({
        opening_balance: openingBalance,
        source_date: previousRecord.business_date
      });
    } catch (error) {
      next(error);
    }
  }
);

// Get daily business by ID
router.get('/:id', authenticate, requirePermission('daily_business', 'view'), logActivity, async (req, res, next) => {
  try {
    const result = await pool.query(
      'SELECT * FROM daily_business WHERE id = $1',
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Record not found' });
    }

    // Check permission (users can only view their own unless admin)
    const record = result.rows[0];
    const userIsAdmin = isAdmin(req.user);
    
    if (!userIsAdmin && record.user_id !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    }

    res.json({ record });
  } catch (error) {
    next(error);
  }
});

// Create daily business record
router.post('/',
  authenticate,
  requirePermission('daily_business', 'create'),
  logActivity,
  [
    body('business_date').isISO8601().withMessage('Valid date is required'),
    body('opening_balance').optional().isFloat({ min: 0 }),
    body('cash').optional().isFloat({ min: 0 }),
    body('gpay').optional().isFloat({ min: 0 }),
    body('debit_card').optional().isFloat({ min: 0 }),
    body('credit_card').optional().isFloat({ min: 0 }),
    body('cash_received').optional().isFloat({ min: 0 }),
    body('expenses').optional().isArray(),
    body('expenses.*.reason').optional().isString(),
    body('expenses.*.amount').optional().isFloat({ min: 0 })
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        const errorMessages = errors.array().map(err => err.msg).join(', ');
        return res.status(400).json({ error: errorMessages });
      }

      const {
        business_date,
        opening_balance = 0,
        cash = 0,
        gpay = 0,
        debit_card = 0,
        credit_card = 0,
        expenses = [],
        cash_received = 0
      } = req.body;

      const { normalizedExpenses, expensesTotal } = normalizeExpenses(expenses, req.body);
      const other_expenses = expensesTotal;

      // Check if record already exists for this date and user
      const existing = await pool.query(
        'SELECT id FROM daily_business WHERE user_id = $1 AND business_date = $2',
        [req.user.id, business_date]
      );

      if (existing.rows.length > 0) {
        return res.status(400).json({ error: 'Record already exists for this date' });
      }

      // Enforce consecutive dates - check if there are any existing records
      const allRecords = await pool.query(
        'SELECT business_date FROM daily_business WHERE user_id = $1 ORDER BY business_date DESC LIMIT 1',
        [req.user.id]
      );

      if (allRecords.rows.length > 0) {
        const latestDayNumber = toDayNumber(allRecords.rows[0].business_date);
        const selectedDayNumber = toDayNumber(business_date);
        const nextConsecutiveDayNumber = latestDayNumber + 1;

        // Check if selected date is not the next consecutive date
        if (selectedDayNumber !== nextConsecutiveDayNumber) {
          const latestDateStr = new Date(latestDayNumber * 86400000).toISOString().split('T')[0];
          const nextDateStr = new Date(nextConsecutiveDayNumber * 86400000).toISOString().split('T')[0];
          return res.status(400).json({
            error: `Dates must be entered consecutively. The last entry was on ${latestDateStr}. Please enter the next day: ${nextDateStr}`
          });
        }
      }

      const previousRecord = await getPreviousClosingBalance(req.user.id, business_date);
      const initialOpeningBalance = parseFloat(opening_balance) || 0;
      const finalOpeningBalance = previousRecord
        ? (parseFloat(previousRecord.closing_balance) || 0) - (parseFloat(previousRecord.cash_received) || 0)
        : initialOpeningBalance;

      // Calculate totals
      const { businessIncome, totalIncome, totalExpenses, netProfit, closingBalance } = calculateTotals({
        opening_balance: finalOpeningBalance,
        cash,
        gpay,
        debit_card,
        credit_card,
        other_expenses,
        other_expenses_details: normalizedExpenses
      });

      // Insert record
      const result = await pool.query(
        `INSERT INTO daily_business (
          user_id, business_date, opening_balance, cash, gpay, debit_card, credit_card,
          excise_person, police_person, food, salary_payment, other_expenses, other_expenses_details,
          total_income, total_expenses, net_profit, closing_balance, cash_received
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
        RETURNING *`,
        [
          req.user.id, business_date, finalOpeningBalance, cash, gpay, debit_card, credit_card,
          0, 0, 0, 0, other_expenses, JSON.stringify(normalizedExpenses),
          totalIncome, totalExpenses, netProfit, closingBalance, cash_received
        ]
      );

      res.status(201).json({
        record: result.rows[0],
        message: 'Daily business record created successfully',
        autoOpeningBalance: previousRecord ? {
          value: finalOpeningBalance,
          sourceDate: previousRecord.business_date
        } : null
      });
    } catch (error) {
      next(error);
    }
  }
);

// Update daily business record
router.put('/:id',
  authenticate,
  enforceStaffRestrictions,
  requirePermission('daily_business', 'edit'),
  logActivity,
  [
    body('business_date').optional().isISO8601(),
    body('opening_balance').optional().isFloat({ min: 0 }),
    body('cash').optional().isFloat({ min: 0 }),
    body('gpay').optional().isFloat({ min: 0 }),
    body('debit_card').optional().isFloat({ min: 0 }),
    body('credit_card').optional().isFloat({ min: 0 }),
    body('cash_received').optional().isFloat({ min: 0 }),
    body('expenses').optional().isArray(),
    body('expenses.*.reason').optional().isString(),
    body('expenses.*.amount').optional().isFloat({ min: 0 })
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { id } = req.params;

      // Check if record exists
      const existing = await pool.query('SELECT * FROM daily_business WHERE id = $1', [id]);
      if (existing.rows.length === 0) {
        return res.status(404).json({ error: 'Record not found' });
      }

      const record = existing.rows[0];

      // Check permission
      const userIsAdmin = isAdmin(req.user);
      
      if (!userIsAdmin && record.user_id !== req.user.id) {
        return res.status(403).json({ error: 'Access denied' });
      }

      // Merge existing data with updates
      const updatedData = {
        ...record,
        ...req.body
      };

      const { normalizedExpenses, expensesTotal } = normalizeExpenses(req.body.expenses || record.other_expenses_details, updatedData);

      // Ensure legacy columns are not carrying stale values when using dynamic expenses
      updatedData.other_expenses = expensesTotal;
      updatedData.other_expenses_details = normalizedExpenses;
      updatedData.excise_person = 0;
      updatedData.police_person = 0;
      updatedData.food = 0;
      updatedData.salary_payment = 0;

      // Calculate totals
      const { businessIncome, totalIncome, totalExpenses, netProfit, closingBalance } = calculateTotals(updatedData);

      // Update record
      const result = await pool.query(
        `UPDATE daily_business SET
          business_date = $1, opening_balance = $2, cash = $3, gpay = $4,
          debit_card = $5, credit_card = $6, excise_person = $7,
          police_person = $8, food = $9, salary_payment = $10, other_expenses = $11,
          other_expenses_details = $12,
          total_income = $13, total_expenses = $14, net_profit = $15, closing_balance = $16, cash_received = $17
        WHERE id = $18
        RETURNING *`,
        [
          updatedData.business_date || record.business_date,
          updatedData.opening_balance ?? record.opening_balance,
          updatedData.cash ?? record.cash,
          updatedData.gpay ?? record.gpay,
          updatedData.debit_card ?? record.debit_card,
          updatedData.credit_card ?? record.credit_card,
          0,
          0,
          0,
          0,
          updatedData.other_expenses ?? (record.other_expenses || 0),
          JSON.stringify(normalizedExpenses),
          totalIncome,
          totalExpenses,
          netProfit,
          closingBalance,
          updatedData.cash_received ?? (record.cash_received || 0),
          id
        ]
      );

      res.json({ record: result.rows[0], message: 'Daily business record updated successfully' });
    } catch (error) {
      next(error);
    }
  }
);

// Delete daily business record
router.delete('/:id', authenticate, enforceStaffRestrictions, requirePermission('daily_business', 'delete'), logActivity, async (req, res, next) => {
  try {
    const { id } = req.params;

    // Check if record exists
    const existing = await pool.query('SELECT user_id FROM daily_business WHERE id = $1', [id]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ error: 'Record not found' });
    }

    // Check permission
    const userIsAdmin = isAdmin(req.user);
    
    if (!userIsAdmin && existing.rows[0].user_id !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    }

    await pool.query('DELETE FROM daily_business WHERE id = $1', [id]);

    res.json({ message: 'Daily business record deleted successfully' });
  } catch (error) {
    next(error);
  }
});

module.exports = router;

