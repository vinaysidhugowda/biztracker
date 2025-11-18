const express = require('express');
const { query, validationResult } = require('express-validator');
const { pool } = require('../database/connection');
const { authenticate, requirePermission, logActivity } = require('../middleware/auth');

const router = express.Router();

// Get daily business report
router.get('/daily',
  authenticate,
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

      let query = `
        SELECT 
          business_date,
          SUM(total_income) as total_income,
          SUM(total_expenses) as total_expenses,
          SUM(closing_balance) as total_closing,
          COUNT(*) as record_count
        FROM daily_business
        WHERE business_date >= $1 AND business_date <= $2
      `;
      const params = [startDate, endDate];
      let paramCount = 3;

      if (!req.user.roles.includes('manager') && !userId) {
        query += ` AND user_id = $${paramCount++}`;
        params.push(req.user.id);
      } else if (userId) {
        query += ` AND user_id = $${paramCount++}`;
        params.push(userId);
      }

      query += ' GROUP BY business_date ORDER BY business_date DESC';

      const result = await pool.query(query, params);

      // Calculate totals
      const totals = result.rows.reduce((acc, row) => {
        acc.totalIncome += parseFloat(row.total_income) || 0;
        acc.totalExpenses += parseFloat(row.total_expenses) || 0;
        acc.totalClosing += parseFloat(row.total_closing) || 0;
        acc.recordCount += parseInt(row.record_count) || 0;
        return acc;
      }, { totalIncome: 0, totalExpenses: 0, totalClosing: 0, recordCount: 0 });

      res.json({
        period: { startDate, endDate },
        daily: result.rows,
        totals
      });
    } catch (error) {
      next(error);
    }
  }
);

// Get monthly summary
router.get('/monthly',
  authenticate,
  requirePermission('reports', 'view'),
  logActivity,
  [
    query('year').optional().isInt({ min: 2000 }),
    query('userId').optional().isInt()
  ],
  async (req, res, next) => {
    try {
      const { year, userId } = req.query;
      const currentYear = year || new Date().getFullYear();

      let query = `
        SELECT 
          TO_CHAR(business_date, 'YYYY-MM') as month,
          SUM(total_income) as total_income,
          SUM(total_expenses) as total_expenses,
          SUM(closing_balance) as total_closing,
          COUNT(*) as record_count
        FROM daily_business
        WHERE EXTRACT(YEAR FROM business_date) = $1
      `;
      const params = [currentYear];
      let paramCount = 2;

      if (!req.user.roles.includes('manager') && !userId) {
        query += ` AND user_id = $${paramCount++}`;
        params.push(req.user.id);
      } else if (userId) {
        query += ` AND user_id = $${paramCount++}`;
        params.push(userId);
      }

      query += ' GROUP BY TO_CHAR(business_date, \'YYYY-MM\') ORDER BY month DESC';

      const result = await pool.query(query, params);

      res.json({
        year: currentYear,
        monthly: result.rows
      });
    } catch (error) {
      next(error);
    }
  }
);

// Get stock report
router.get('/stock',
  authenticate,
  requirePermission('reports', 'view'),
  logActivity,
  [
    query('categoryId').optional().isInt(),
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601()
  ],
  async (req, res, next) => {
    try {
      const { categoryId, startDate, endDate } = req.query;

      let query = `
        SELECT 
          c.name as category_name,
          b.name as brand_name,
          b.current_count,
          COUNT(se.id) as entry_count,
          SUM(CASE WHEN se.type = 'in' THEN se.count ELSE 0 END) as total_in,
          SUM(CASE WHEN se.type = 'out' THEN se.count ELSE 0 END) as total_out
        FROM brands b
        JOIN stock_categories c ON b.category_id = c.id
        LEFT JOIN stock_entries se ON b.id = se.brand_id
        WHERE 1=1
      `;
      const params = [];
      let paramCount = 1;

      if (categoryId) {
        query += ` AND b.category_id = $${paramCount++}`;
        params.push(categoryId);
      }

      if (startDate) {
        query += ` AND se.entry_date >= $${paramCount++}`;
        params.push(startDate);
      }

      if (endDate) {
        query += ` AND se.entry_date <= $${paramCount++}`;
        params.push(endDate);
      }

      query += ' GROUP BY c.name, b.name, b.current_count ORDER BY c.name, b.name';

      const result = await pool.query(query, params);

      res.json({ stock: result.rows });
    } catch (error) {
      next(error);
    }
  }
);

module.exports = router;

