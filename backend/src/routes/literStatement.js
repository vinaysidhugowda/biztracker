const express = require('express');
const { body, validationResult, query } = require('express-validator');
const { pool } = require('../database/connection');
const { authenticate, requirePermission, logActivity, isAdmin, enforceStaffRestrictions, enforceDataIsolation } = require('../middleware/auth');
const { hasPermission } = require('../utils/permissions');

const router = express.Router();

const ALL_CATEGORIES = ['Brandy', 'Whisky', 'Rum', 'GinVodka', 'LAB', 'Wine', 'Beer'];
const DEFAULT_TOTAL_CATEGORIES = ['Brandy', 'Whisky', 'Rum', 'GinVodka', 'LAB']; // legacy: exclude Beer & Wine

// Calculate statement totals.
// If categoryOrder is provided (from shop_settings), only sum categories that come before 'Total'
// Otherwise fall back to the legacy defaults.
function calculateStatementTotals(items, enabledCategories, categoryOrder) {
  const totals = {
    opening: 0,
    purchase: 0,
    sales: 0,
    closing: 0
  };

  // Determine which categories contribute to the Total column
  let totalCategories;
  if (categoryOrder && Array.isArray(categoryOrder) && categoryOrder.length > 0 && enabledCategories && enabledCategories.length > 0) {
    const activeOrder = categoryOrder.filter(c => enabledCategories.includes(c) || c === 'Total');
    const totalIndex = activeOrder.indexOf('Total');
    if (totalIndex !== -1) {
      totalCategories = new Set(activeOrder.slice(0, totalIndex));
    } else {
      totalCategories = new Set(activeOrder);
    }
  } else if (enabledCategories && Array.isArray(enabledCategories) && enabledCategories.length > 0) {
    totalCategories = new Set(enabledCategories.filter(c => c !== 'Total'));
  } else {
    totalCategories = new Set(DEFAULT_TOTAL_CATEGORIES);
  }

  items.forEach(item => {
    if (totalCategories.has(item.category)) {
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
      const { month, year, userId, limit } = req.query;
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

      const queryLimit = limit ? Math.min(parseInt(limit) || 2000, 2000) : 2000;
      query += ` ORDER BY year DESC, month DESC, created_at DESC LIMIT ${queryLimit}`;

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
      
      // Fetch shop_settings for the current user to use dynamic Total calculation
      let userShopSettings = null;
      if (!isAdmin(req.user)) {
        const ssResult = await pool.query(
          'SELECT shop_settings FROM users WHERE id = $1',
          [req.user.id]
        );
        userShopSettings = ssResult.rows[0]?.shop_settings || null;
      }
      const enabledCategories = userShopSettings?.categories || null;
      const categoryOrder = userShopSettings?.categoryOrder || null;

      // Calculate totals for each statement
      const statementsWithTotals = result.rows.map(statement => {
        const items = itemsByStatement[statement.id] || [];
        const totals = calculateStatementTotals(items, enabledCategories, categoryOrder);
        
        // Beer total: use Beer from enabled categories if applicable, else fall back to Beer item
        let beerTotal = 0;
        if (enabledCategories) {
          // Only show beer in summary if it's an enabled (non-Total) category
          if (enabledCategories.includes('Beer')) {
            const beerItem = items.find(item => item.category === 'Beer');
            beerTotal = beerItem ? (parseFloat(beerItem.opening) + parseFloat(beerItem.purchase)) : 0;
          }
        } else {
          const beerItem = items.find(item => item.category === 'Beer');
          beerTotal = beerItem ? (parseFloat(beerItem.opening) + parseFloat(beerItem.purchase)) : 0;
        }
        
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

    // Get permit invoice details if user has permission
    const hasInvoicePermission = userIsAdmin || await hasPermission(req.user.id, req.user.currentRole, 'liter_statement', 'permit_invoice_details');
    let invoices = [];
    
    if (hasInvoicePermission) {
      const invoicesResult = await pool.query(
        'SELECT * FROM permit_invoice_details WHERE statement_id = $1 ORDER BY date, id',
        [req.params.id]
      );
      invoices = invoicesResult.rows;
    }

    res.json({
      statement,
      items: itemsResult.rows,
      invoices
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

      const { month, year, range, shop_name, code, items, invoices } = req.body;

      // Check permit_invoice_details permission if invoices are provided
      const userIsAdmin = isAdmin(req.user);
      const hasInvoicePermission = userIsAdmin || await hasPermission(req.user.id, req.user.currentRole, 'liter_statement', 'permit_invoice_details');

      if (invoices !== undefined && Array.isArray(invoices) && invoices.length > 0) {
        if (!hasInvoicePermission) {
          return res.status(403).json({ error: 'You do not have permission to add Permit Invoice Details' });
        }
      }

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
          const closing = parseFloat(item.closing) || 0;
          const sales = opening + purchase - closing;
          return {
            ...item,
            sales: sales,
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

        // Bulk insert invoices if provided and authorized
        if (hasInvoicePermission && Array.isArray(invoices) && invoices.length > 0) {
          const valuesSql = invoices
            .map((_, i) => {
              const base = i * 7;
              return `($1, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8})`;
            })
            .join(', ');
          
          const params = [statement.id];
          invoices.forEach(inv => {
            const iml = parseFloat(inv.iml) || 0;
            const beer = parseFloat(inv.beer) || 0;
            const wine = parseFloat(inv.wine) || 0;
            const lab = parseFloat(inv.lab) || 0;
            const total = iml + beer + wine + lab;
            params.push(
              inv.date,
              inv.invoice_no,
              iml,
              beer,
              wine,
              lab,
              total
            );
          });

          await client.query(
            `INSERT INTO permit_invoice_details (statement_id, date, invoice_no, iml, beer, wine, lab, total)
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

        // Get created invoices if authorized
        let createdInvoices = [];
        if (hasInvoicePermission) {
          const invoicesResult = await client.query(
            'SELECT * FROM permit_invoice_details WHERE statement_id = $1 ORDER BY date, id',
            [statement.id]
          );
          createdInvoices = invoicesResult.rows;
        }

        res.status(201).json({
          statement,
          items: itemsResult.rows,
          invoices: createdInvoices,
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
      const { range, shop_name, code, items, invoices } = req.body;

      // Check if statement exists
      const existing = await pool.query('SELECT * FROM liter_statements WHERE id = $1', [id]);
      if (existing.rows.length === 0) {
        return res.status(404).json({ error: 'Statement not found' });
      }

      const statement = existing.rows[0];

      // Check permission
      const userIsAdmin = isAdmin(req.user);
      const hasInvoicePermission = userIsAdmin || await hasPermission(req.user.id, req.user.currentRole, 'liter_statement', 'permit_invoice_details');

      if (invoices !== undefined) {
        if (!hasInvoicePermission) {
          return res.status(403).json({ error: 'You do not have permission to modify Permit Invoice Details' });
        }
      }
      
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
            const closing = parseFloat(item.closing) || 0;
            const sales = opening + purchase - closing;
            params.push(item.category, opening, purchase, sales, closing);
          });

          await client.query(
            `INSERT INTO statement_items (statement_id, category, opening, purchase, sales, closing)
             VALUES ${valuesSql}`,
            params
          );
        }

        // Update invoices if provided and authorized
        if (invoices !== undefined && hasInvoicePermission) {
          // Delete existing invoices
          await client.query('DELETE FROM permit_invoice_details WHERE statement_id = $1', [id]);

          // Insert new ones if any
          if (Array.isArray(invoices) && invoices.length > 0) {
            const valuesSql = invoices
              .map((_, i) => {
                const base = i * 7;
                return `($1, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8})`;
              })
              .join(', ');
            
            const params = [id];
            invoices.forEach(inv => {
              const iml = parseFloat(inv.iml) || 0;
              const beer = parseFloat(inv.beer) || 0;
              const wine = parseFloat(inv.wine) || 0;
              const lab = parseFloat(inv.lab) || 0;
              const total = iml + beer + wine + lab;
              params.push(
                inv.date,
                inv.invoice_no,
                iml,
                beer,
                wine,
                lab,
                total
              );
            });

            await client.query(
              `INSERT INTO permit_invoice_details (statement_id, date, invoice_no, iml, beer, wine, lab, total)
               VALUES ${valuesSql}`,
              params
            );
          }
        }

        await client.query('COMMIT');

        // Get updated statement and items
        const statementResult = await client.query('SELECT * FROM liter_statements WHERE id = $1', [id]);
        const itemsResult = await client.query(
          'SELECT * FROM statement_items WHERE statement_id = $1 ORDER BY category',
          [id]
        );

        // Get updated invoices if authorized
        let updatedInvoices = [];
        if (hasInvoicePermission) {
          const invoicesResult = await client.query(
            'SELECT * FROM permit_invoice_details WHERE statement_id = $1 ORDER BY date, id',
            [id]
          );
          updatedInvoices = invoicesResult.rows;
        }

        res.json({
          statement: statementResult.rows[0],
          items: itemsResult.rows,
          invoices: updatedInvoices,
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

