const express = require('express');
const { body, validationResult, query } = require('express-validator');
const { pool } = require('../database/connection');
const { authenticate, requirePermission, logActivity, isAdmin, enforceStaffRestrictions, enforceDataIsolation } = require('../middleware/auth');

const router = express.Router();

// Calculate totals
function calculateTotals(data) {
  const opening = parseFloat(data.opening_balance) || 0;
  const cash = parseFloat(data.cash) || 0;
  const gpay = parseFloat(data.gpay) || 0;
  const debitCard = parseFloat(data.debit_card) || 0;
  const creditCard = parseFloat(data.credit_card) || 0;
  const excise = parseFloat(data.excise_person) || 0;
  const police = parseFloat(data.police_person) || 0;
  const food = parseFloat(data.food) || 0;
  const salary = parseFloat(data.salary_payment) || 0;
  const otherExpenses = parseFloat(data.other_expenses) || 0;

  // Business income (excluding opening balance)
  const businessIncome = cash + gpay + debitCard + creditCard;
  // Total income (including opening balance)
  const totalIncome = opening + businessIncome;
  // Core expenses (for net profit calculation)
  const coreExpenses = excise + police + food + salary;
  // Total expenses (including other expenses)
  const totalExpenses = coreExpenses + otherExpenses;
  // Net profit = (Opening + Business Income) - Core Expenses (excluding other expenses)
  const netProfit = (opening + businessIncome) - coreExpenses;
  // Closing balance = Total Income - Total Expenses
  const closingBalance = totalIncome - totalExpenses;

  return { 
    businessIncome,
    totalIncome, 
    totalExpenses, 
    netProfit,
    closingBalance 
  };
}

async function getPreviousClosingBalance(userId, businessDate) {
  const result = await pool.query(
    `SELECT closing_balance, business_date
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
      const { startDate, endDate, userId } = req.query;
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

      query += ' ORDER BY business_date DESC, created_at DESC';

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

      res.json({
        opening_balance: parseFloat(previousRecord.closing_balance) || 0,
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
    body('excise_person').optional().isFloat({ min: 0 }),
    body('police_person').optional().isFloat({ min: 0 }),
    body('food').optional().isFloat({ min: 0 }),
    body('salary_payment').optional().isFloat({ min: 0 }),
    body('other_expenses').optional().isFloat({ min: 0 })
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
        excise_person = 0,
        police_person = 0,
        food = 0,
        salary_payment = 0,
        other_expenses = 0
      } = req.body;

      // Check if record already exists for this date and user
      const existing = await pool.query(
        'SELECT id FROM daily_business WHERE user_id = $1 AND business_date = $2',
        [req.user.id, business_date]
      );

      if (existing.rows.length > 0) {
        return res.status(400).json({ error: 'Record already exists for this date' });
      }

      const previousRecord = await getPreviousClosingBalance(req.user.id, business_date);
      const initialOpeningBalance = parseFloat(opening_balance) || 0;
      const finalOpeningBalance = previousRecord
        ? parseFloat(previousRecord.closing_balance) || 0
        : initialOpeningBalance;

      // Calculate totals
      const { businessIncome, totalIncome, totalExpenses, netProfit, closingBalance } = calculateTotals({
        opening_balance: finalOpeningBalance,
        cash,
        gpay,
        debit_card,
        credit_card,
        excise_person,
        police_person,
        food,
        salary_payment,
        other_expenses
      });

      // Insert record
      const result = await pool.query(
        `INSERT INTO daily_business (
          user_id, business_date, opening_balance, cash, gpay, debit_card, credit_card,
          excise_person, police_person, food, salary_payment, other_expenses,
          total_income, total_expenses, net_profit, closing_balance
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
        RETURNING *`,
        [
          req.user.id, business_date, finalOpeningBalance, cash, gpay, debit_card, credit_card,
          excise_person, police_person, food, salary_payment, other_expenses,
          totalIncome, totalExpenses, netProfit, closingBalance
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
    body('excise_person').optional().isFloat({ min: 0 }),
    body('police_person').optional().isFloat({ min: 0 }),
    body('food').optional().isFloat({ min: 0 }),
    body('salary_payment').optional().isFloat({ min: 0 }),
    body('other_expenses').optional().isFloat({ min: 0 })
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

      // Calculate totals
      const { businessIncome, totalIncome, totalExpenses, netProfit, closingBalance } = calculateTotals(updatedData);

      // Update record
      const result = await pool.query(
        `UPDATE daily_business SET
          business_date = $1, opening_balance = $2, cash = $3, gpay = $4,
          debit_card = $5, credit_card = $6, excise_person = $7,
          police_person = $8, food = $9, salary_payment = $10, other_expenses = $11,
          total_income = $12, total_expenses = $13, net_profit = $14, closing_balance = $15
        WHERE id = $16
        RETURNING *`,
        [
          updatedData.business_date || record.business_date,
          updatedData.opening_balance ?? record.opening_balance,
          updatedData.cash ?? record.cash,
          updatedData.gpay ?? record.gpay,
          updatedData.debit_card ?? record.debit_card,
          updatedData.credit_card ?? record.credit_card,
          updatedData.excise_person ?? record.excise_person,
          updatedData.police_person ?? record.police_person,
          updatedData.food ?? record.food,
          updatedData.salary_payment ?? record.salary_payment,
          updatedData.other_expenses ?? (record.other_expenses || 0),
          totalIncome,
          totalExpenses,
          netProfit,
          closingBalance,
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

