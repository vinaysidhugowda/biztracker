const express = require('express');
const { body, validationResult, query } = require('express-validator');
const { pool } = require('../database/connection');
const { authenticate, requirePermission, logActivity, isAdmin, enforceStaffRestrictions, enforceDataIsolation } = require('../middleware/auth');

const router = express.Router();

const categories = ['Brandy', 'Whisky', 'Rum', 'GinVodka', 'LAB', 'Wine', 'Beer'];

// Calculate statement totals (excluding Beer)
function calculateStatementTotals(items) {
  const totals = {
    opening: 0,
    purchase: 0,
    sales: 0,
    closing: 0
  };

  items.forEach(item => {
    // Exclude Beer from main totals
    if (item.category !== 'Beer') {
      totals.opening += parseFloat(item.opening) || 0;
      totals.purchase += parseFloat(item.purchase) || 0;
      totals.sales += parseFloat(item.sales) || 0;
      totals.closing += parseFloat(item.closing) || 0;
    }
  });

  return totals;
}

// Get liter statements
router.get('/',
  authenticate,
  enforceDataIsolation,
  requirePermission('liter_statement', 'view'),
  logActivity,
  [
    query('month').optional().isInt({ min: 1, max: 12 }),
    query('year').optional().isInt({ min: 2000 }),
    query('userId').optional().isInt()
  ],
  async (req, res, next) => {
    try {
      const { month, year, userId } = req.query;
      let query = 'SELECT * FROM liter_statements WHERE 1=1';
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

      if (month) {
        query += ` AND month = $${paramCount++}`;
        params.push(month);
      }

      if (year) {
        query += ` AND year = $${paramCount++}`;
        params.push(year);
      }

      query += ' ORDER BY year DESC, month DESC LIMIT 2000';

      const result = await pool.query(query, params);
      
      // Optimize: Fetch all items in one query instead of N+1 queries
      if (result.rows.length === 0) {
        return res.json({ statements: [] });
      }
      
      const statementIds = result.rows.map(s => s.id);
      const itemsResult = await pool.query(
        'SELECT * FROM statement_items WHERE statement_id = ANY($1::int[])',
        [statementIds]
      );
      
      // Group items by statement_id
      const itemsByStatement = {};
      itemsResult.rows.forEach(item => {
        if (!itemsByStatement[item.statement_id]) {
          itemsByStatement[item.statement_id] = [];
        }
        itemsByStatement[item.statement_id].push(item);
      });
      
      // Calculate totals for each statement
      const statementsWithTotals = result.rows.map(statement => {
        const items = itemsByStatement[statement.id] || [];
        const totals = calculateStatementTotals(items);
        
        // Calculate beer total separately
        const beerItem = items.find(item => item.category === 'Beer');
        const beerTotal = beerItem ? (parseFloat(beerItem.opening) + parseFloat(beerItem.purchase)) : 0;
        
        return {
          ...statement,
          totals: {
            opening: totals.opening.toFixed(3),
            purchase: totals.purchase.toFixed(3),
            total: (totals.opening + totals.purchase).toFixed(3),
            sales: totals.sales.toFixed(3),
            closing: totals.closing.toFixed(3),
            beer: beerTotal.toFixed(3)
          }
        };
      });
      
      res.json({ statements: statementsWithTotals });
    } catch (error) {
      next(error);
    }
  }
);

// Get previous month's closing balance
router.get('/previous-closing/:month/:year',
  authenticate,
  requirePermission('liter_statement', 'view'),
  logActivity,
  async (req, res, next) => {
    try {
      const { month, year } = req.params;
      const monthNum = parseInt(month);
      const yearNum = parseInt(year);

      // Calculate previous month
      let prevMonth = monthNum - 1;
      let prevYear = yearNum;
      
      if (prevMonth < 1) {
        prevMonth = 12;
        prevYear = yearNum - 1;
      }

      // Get previous month's statement
      let query = 'SELECT * FROM liter_statements WHERE month = $1 AND year = $2';
      const params = [prevMonth, prevYear];
      
      // Apply data isolation
      const userIsAdmin = isAdmin(req.user);
      if (req.dataIsolation && req.dataIsolation.enforced) {
        query += ' AND user_id = $3';
        params.push(req.dataIsolation.userId);
      } else if (!userIsAdmin) {
        query += ' AND user_id = $3';
        params.push(req.user.id);
      }

      query += ' ORDER BY created_at DESC LIMIT 1';

      const statementResult = await pool.query(query, params);

      if (statementResult.rows.length === 0) {
        return res.json({ 
          closingBalances: null,
          message: 'No previous month statement found'
        });
      }

      const prevStatement = statementResult.rows[0];

      // Get closing balances for each category
      const itemsResult = await pool.query(
        'SELECT category, closing FROM statement_items WHERE statement_id = $1',
        [prevStatement.id]
      );

      const closingBalances = {};
      itemsResult.rows.forEach(item => {
        closingBalances[item.category] = parseFloat(item.closing) || 0;
      });

      res.json({
        closingBalances,
        previousMonth: prevMonth,
        previousYear: prevYear
      });
    } catch (error) {
      next(error);
    }
  }
);

// Get liter statement by ID with items
router.get('/:id', authenticate, requirePermission('liter_statement', 'view'), logActivity, async (req, res, next) => {
  try {
    const statementResult = await pool.query(
      'SELECT * FROM liter_statements WHERE id = $1',
      [req.params.id]
    );

    if (statementResult.rows.length === 0) {
      return res.status(404).json({ error: 'Statement not found' });
    }

    const statement = statementResult.rows[0];

    // Check permission
    const userIsAdmin = isAdmin(req.user);
    
    if (!userIsAdmin && statement.user_id !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    }

    // Get statement items
    const itemsResult = await pool.query(
      'SELECT * FROM statement_items WHERE statement_id = $1 ORDER BY category',
      [req.params.id]
    );

    res.json({
      statement,
      items: itemsResult.rows
    });
  } catch (error) {
    next(error);
  }
});

// Create liter statement
router.post('/',
  authenticate,
  requirePermission('liter_statement', 'create'),
  logActivity,
  [
    body('month').isInt({ min: 1, max: 12 }).withMessage('Valid month is required'),
    body('year').isInt({ min: 2000 }).withMessage('Valid year is required'),
    body('range').optional().trim(),
    body('shop_name').optional().trim(),
    body('code').optional().trim(),
    body('items').isArray().withMessage('Items array is required')
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { month, year, range, shop_name, code, items } = req.body;

      // Check if statement already exists
      const existing = await pool.query(
        'SELECT id FROM liter_statements WHERE user_id = $1 AND month = $2 AND year = $3',
        [req.user.id, month, year]
      );

      if (existing.rows.length > 0) {
        return res.status(400).json({ error: 'Statement already exists for this month and year' });
      }

      // Validate items
      if (!items || items.length === 0) {
        return res.status(400).json({ error: 'At least one item is required' });
      }

      const client = await pool.connect();

      try {
        await client.query('BEGIN');

        // Create statement
        const statementResult = await client.query(
          `INSERT INTO liter_statements (user_id, month, year, range, shop_name, code)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING *`,
          [req.user.id, month, year, range || null, shop_name || null, code || null]
        );

        const statement = statementResult.rows[0];

        // Calculate closing balances for each item
        const processedItems = items.map(item => {
          const opening = parseFloat(item.opening) || 0;
          const purchase = parseFloat(item.purchase) || 0;
          const sales = parseFloat(item.sales) || 0;
          const closing = opening + purchase - sales;
          return {
            ...item,
            closing: closing
          };
        });

        // Bulk insert statement items instead of one round-trip per item
        if (processedItems.length > 0) {
          const valuesSql = processedItems
            .map((_, i) => {
              const base = i * 5;
              return `($1, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6})`;
            })
            .join(', ');
          const params = [statement.id];
          processedItems.forEach(item => {
            params.push(item.category, item.opening || 0, item.purchase || 0, item.sales || 0, item.closing || 0);
          });

          await client.query(
            `INSERT INTO statement_items (statement_id, category, opening, purchase, sales, closing)
             VALUES ${valuesSql}`,
            params
          );
        }

        await client.query('COMMIT');

        // Get created items
        const itemsResult = await client.query(
          'SELECT * FROM statement_items WHERE statement_id = $1 ORDER BY category',
          [statement.id]
        );

        res.status(201).json({
          statement,
          items: itemsResult.rows,
          message: 'Liter statement created successfully'
        });
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    } catch (error) {
      next(error);
    }
  }
);

// Update liter statement
router.put('/:id',
  authenticate,
  enforceStaffRestrictions,
  requirePermission('liter_statement', 'edit'),
  logActivity,
  [
    body('range').optional().trim(),
    body('shop_name').optional().trim(),
    body('code').optional().trim(),
    body('items').optional().isArray()
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { id } = req.params;
      const { range, shop_name, code, items } = req.body;

      // Check if statement exists
      const existing = await pool.query('SELECT * FROM liter_statements WHERE id = $1', [id]);
      if (existing.rows.length === 0) {
        return res.status(404).json({ error: 'Statement not found' });
      }

      const statement = existing.rows[0];

      // Check permission
      const userIsAdmin = isAdmin(req.user);
      
      if (!userIsAdmin && statement.user_id !== req.user.id) {
        return res.status(403).json({ error: 'Access denied' });
      }

      const client = await pool.connect();

      try {
        await client.query('BEGIN');

        // Update statement
        const updates = [];
        const values = [];
        let paramCount = 1;

        if (range !== undefined) {
          updates.push(`range = $${paramCount++}`);
          values.push(range || null);
        }
        if (shop_name !== undefined) {
          updates.push(`shop_name = $${paramCount++}`);
          values.push(shop_name || null);
        }
        if (code !== undefined) {
          updates.push(`code = $${paramCount++}`);
          values.push(code || null);
        }

        if (updates.length > 0) {
          values.push(id);
          await client.query(
            `UPDATE liter_statements SET ${updates.join(', ')} WHERE id = $${paramCount}`,
            values
          );
        }

        // Update items if provided
        if (items && items.length > 0) {
          // Delete existing items
          await client.query('DELETE FROM statement_items WHERE statement_id = $1', [id]);

          // Bulk insert updated items instead of one round-trip per item
          const valuesSql = items
            .map((_, i) => {
              const base = i * 5;
              return `($1, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6})`;
            })
            .join(', ');
          const params = [id];
          items.forEach(item => {
            const opening = parseFloat(item.opening) || 0;
            const purchase = parseFloat(item.purchase) || 0;
            const sales = parseFloat(item.sales) || 0;
            const closing = opening + purchase - sales;
            params.push(item.category, opening, purchase, sales, closing);
          });

          await client.query(
            `INSERT INTO statement_items (statement_id, category, opening, purchase, sales, closing)
             VALUES ${valuesSql}`,
            params
          );
        }

        await client.query('COMMIT');

        // Get updated statement and items
        const statementResult = await client.query('SELECT * FROM liter_statements WHERE id = $1', [id]);
        const itemsResult = await client.query(
          'SELECT * FROM statement_items WHERE statement_id = $1 ORDER BY category',
          [id]
        );

        res.json({
          statement: statementResult.rows[0],
          items: itemsResult.rows,
          message: 'Liter statement updated successfully'
        });
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    } catch (error) {
      next(error);
    }
  }
);

// Delete liter statement
router.delete('/:id', authenticate, enforceStaffRestrictions, requirePermission('liter_statement', 'delete'), logActivity, async (req, res, next) => {
  try {
    const { id } = req.params;

    // Check if statement exists
    const existing = await pool.query('SELECT user_id FROM liter_statements WHERE id = $1', [id]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ error: 'Statement not found' });
    }

    // Check permission
    const userIsAdmin = isAdmin(req.user);
    
    if (!userIsAdmin && existing.rows[0].user_id !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    }

    // Delete statement (items will be deleted via CASCADE)
    await pool.query('DELETE FROM liter_statements WHERE id = $1', [id]);

    res.json({ message: 'Liter statement deleted successfully' });
  } catch (error) {
    next(error);
  }
});

module.exports = router;

