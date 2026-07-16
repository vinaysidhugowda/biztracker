const express = require('express');
const { query, validationResult } = require('express-validator');
const { pool } = require('../database/connection');
const { authenticate, requirePermission, isAdmin, enforceDataIsolation } = require('../middleware/auth');

const router = express.Router();

// Get activity logs
router.get('/',
  authenticate,
  enforceDataIsolation,
  requirePermission('user_management', 'view'),
  [
    query('userId').optional().isInt(),
    query('module').optional().trim(),
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
    query('limit').optional().isInt({ min: 1, max: 100 })
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { userId, module, startDate, endDate, limit = 50 } = req.query;

      let query = `
        SELECT 
          al.*,
          u.name as user_name,
          u.phone as user_phone
        FROM activity_logs al
        LEFT JOIN users u ON al.user_id = u.id
        WHERE 1=1
        -- Exclude GET requests and only show meaningful business activities
        AND NOT (al.action LIKE 'GET%' OR al.action LIKE '%GET%')
        AND al.module IN ('daily_business', 'stock_check', 'liter_statement')
      `;
      const params = [];
      let paramCount = 1;

      const userIsAdmin = isAdmin(req.user);

      if (req.dataIsolation && req.dataIsolation.enforced) {
        query += ` AND al.user_id = $${paramCount++}`;
        params.push(req.dataIsolation.userId);
      } else if (!userIsAdmin && !userId) {
        query += ` AND al.user_id = $${paramCount++}`;
        params.push(req.user.id);
      } else if (userId && userIsAdmin) {
        query += ` AND al.user_id = $${paramCount++}`;
        params.push(userId);
      } else if (userId && !userIsAdmin) {
        return res.status(403).json({ error: 'Access denied' });
      }

      if (module) {
        query += ` AND al.module = $${paramCount++}`;
        params.push(module);
      }

      if (startDate) {
        query += ` AND al.created_at >= $${paramCount++}`;
        params.push(startDate);
      }

      if (endDate) {
        query += ` AND al.created_at <= $${paramCount++}`;
        params.push(endDate);
      }

      query += ` ORDER BY al.created_at DESC LIMIT $${paramCount++}`;
      params.push(limit);

      const result = await pool.query(query, params);

      res.json({ activities: result.rows });
    } catch (error) {
      next(error);
    }
  }
);

module.exports = router;

