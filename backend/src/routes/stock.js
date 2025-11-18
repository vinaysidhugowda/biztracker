const express = require('express');
const { body, validationResult, query } = require('express-validator');
const { pool } = require('../database/connection');
const { authenticate, requirePermission, logActivity, isAdmin } = require('../middleware/auth');

const router = express.Router();

// Get all categories
router.get('/categories', authenticate, requirePermission('stock_check', 'view'), logActivity, async (req, res, next) => {
  try {
    const result = await pool.query(
      'SELECT id, name, description FROM stock_categories ORDER BY name'
    );
    res.json({ categories: result.rows });
  } catch (error) {
    next(error);
  }
});

// Get brands by category (with all fields)
router.get('/categories/:categoryId/brands', authenticate, requirePermission('stock_check', 'view'), logActivity, async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT id, name, current_count, size, ob, invoice_price, mrp_price, selling_price 
       FROM brands WHERE category_id = $1 ORDER BY name`,
      [req.params.categoryId]
    );
    res.json({ brands: result.rows });
  } catch (error) {
    next(error);
  }
});

// Get brands by category for selection (excludes brands already in current stock check)
router.get('/categories/:categoryId/brands-for-selection', authenticate, requirePermission('stock_check', 'view'), logActivity, async (req, res, next) => {
  try {
    const { categoryId } = req.params;
    const { excludeIds } = req.query; // Comma-separated brand IDs to exclude
    
    let query = `
      SELECT id, name, size, ob, invoice_price, mrp_price, selling_price 
      FROM brands 
      WHERE category_id = $1
    `;
    const params = [categoryId];
    
    // Exclude brands that are already in the current stock check
    if (excludeIds && excludeIds.length > 0) {
      const excludeArray = excludeIds.split(',').map(id => parseInt(id.trim())).filter(id => !isNaN(id));
      if (excludeArray.length > 0) {
        query += ` AND id NOT IN (${excludeArray.map((_, i) => `$${i + 2}`).join(',')})`;
        params.push(...excludeArray);
      }
    }
    
    query += ' ORDER BY name';
    
    const result = await pool.query(query, params);
    res.json({ brands: result.rows });
  } catch (error) {
    next(error);
  }
});

// Get all brands with categories (with all fields)
router.get('/brands', authenticate, requirePermission('stock_check', 'view'), logActivity, async (req, res, next) => {
  try {
    const { categoryId, search } = req.query;
    let query = `
      SELECT b.id, b.name, b.current_count, b.category_id, c.name as category_name,
             b.size, b.ob, b.invoice_price, b.mrp_price, b.selling_price
      FROM brands b
      JOIN stock_categories c ON b.category_id = c.id
      WHERE 1=1
    `;
    const params = [];
    let paramCount = 1;

    if (categoryId) {
      query += ` AND b.category_id = $${paramCount++}`;
      params.push(categoryId);
    }

    if (search) {
      query += ` AND (b.name ILIKE $${paramCount} OR c.name ILIKE $${paramCount})`;
      params.push(`%${search}%`);
      paramCount++;
    }

    query += ' ORDER BY c.name, b.name';

    const result = await pool.query(query, params);
    res.json({ brands: result.rows });
  } catch (error) {
    next(error);
  }
});

// Create stock check entry
router.post('/check',
  authenticate,
  requirePermission('stock_check', 'create'),
  logActivity,
  [
    body('brandId').isInt().withMessage('Brand ID is required'),
    body('count').isInt().withMessage('Count is required'),
    body('entryDate').optional().isISO8601(),
    body('type').isIn(['in', 'out', 'adjustment']).withMessage('Type must be in, out, or adjustment'),
    body('notes').optional().trim()
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { brandId, count, entryDate, type, notes } = req.body;

      // Check if brand exists
      const brandResult = await pool.query('SELECT id, current_count FROM brands WHERE id = $1', [brandId]);
      if (brandResult.rows.length === 0) {
        return res.status(404).json({ error: 'Brand not found' });
      }

      const brand = brandResult.rows[0];
      let newCount = brand.current_count;

      // Update count based on type
      if (type === 'in' || type === 'adjustment') {
        newCount = brand.current_count + count;
      } else if (type === 'out') {
        newCount = Math.max(0, brand.current_count - count);
      }

      // Start transaction
      await pool.query('BEGIN');

      try {
        // Update brand count
        await pool.query(
          'UPDATE brands SET current_count = $1 WHERE id = $2',
          [newCount, brandId]
        );

        // Create stock entry
        const entryResult = await pool.query(
          `INSERT INTO stock_entries (brand_id, user_id, count, entry_date, type, notes)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING *`,
          [brandId, req.user.id, count, entryDate || new Date().toISOString().split('T')[0], type, notes || null]
        );

        await pool.query('COMMIT');

        res.status(201).json({
          entry: entryResult.rows[0],
          updatedCount: newCount,
          message: 'Stock entry created successfully'
        });
      } catch (error) {
        await pool.query('ROLLBACK');
        throw error;
      }
    } catch (error) {
      next(error);
    }
  }
);

// Get stock entries
router.get('/entries',
  authenticate,
  requirePermission('stock_check', 'view'),
  logActivity,
  [
    query('brandId').optional().isInt(),
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
    query('type').optional().isIn(['in', 'out', 'adjustment'])
  ],
  async (req, res, next) => {
    try {
      const { brandId, startDate, endDate, type } = req.query;
      let query = `
        SELECT se.*, b.name as brand_name, c.name as category_name, u.name as user_name
        FROM stock_entries se
        JOIN brands b ON se.brand_id = b.id
        JOIN stock_categories c ON b.category_id = c.id
        LEFT JOIN users u ON se.user_id = u.id
        WHERE 1=1
      `;
      const params = [];
      let paramCount = 1;

      if (brandId) {
        query += ` AND se.brand_id = $${paramCount++}`;
        params.push(brandId);
      }

      if (startDate) {
        query += ` AND se.entry_date >= $${paramCount++}`;
        params.push(startDate);
      }

      if (endDate) {
        query += ` AND se.entry_date <= $${paramCount++}`;
        params.push(endDate);
      }

      if (type) {
        query += ` AND se.type = $${paramCount++}`;
        params.push(type);
      }

      query += ' ORDER BY se.entry_date DESC, se.created_at DESC';

      const result = await pool.query(query, params);
      res.json({ entries: result.rows });
    } catch (error) {
      next(error);
    }
  }
);

// Create or update brand
router.post('/brands',
  authenticate,
  requirePermission('stock_check', 'create'),
  logActivity,
  [
    body('categoryId').isInt().withMessage('Category ID is required'),
    body('name').trim().isLength({ min: 1 }).withMessage('Brand name is required'),
    body('current_count').optional().isInt({ min: 0 }),
    body('size').optional().trim(),
    body('ob').optional().isInt({ min: 0 }),
    body('invoice_price').optional().isFloat({ min: 0 }),
    body('mrp_price').optional().isFloat({ min: 0 }),
    body('selling_price').optional().isFloat({ min: 0 })
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { 
        categoryId, 
        name, 
        current_count = 0,
        size = '750ml',
        ob = 0,
        invoice_price = 0,
        mrp_price = 0,
        selling_price = 0
      } = req.body;

      // Check if category exists
      const categoryResult = await pool.query('SELECT id FROM stock_categories WHERE id = $1', [categoryId]);
      if (categoryResult.rows.length === 0) {
        return res.status(404).json({ error: 'Category not found' });
      }

      // Check if brand already exists in this category
      const existing = await pool.query(
        'SELECT id FROM brands WHERE category_id = $1 AND name = $2',
        [categoryId, name]
      );

      if (existing.rows.length > 0) {
        return res.status(400).json({ error: 'Brand already exists in this category' });
      }

      const result = await pool.query(
        `INSERT INTO brands (category_id, name, current_count, size, ob, invoice_price, mrp_price, selling_price)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [categoryId, name, current_count, size, ob, invoice_price, mrp_price, selling_price]
      );

      res.status(201).json({ brand: result.rows[0], message: 'Brand created successfully' });
    } catch (error) {
      next(error);
    }
  }
);

// Update brand
router.put('/brands/:id',
  authenticate,
  requirePermission('stock_check', 'edit'),
  logActivity,
  [
    body('name').optional().trim().isLength({ min: 1 }),
    body('current_count').optional().isInt({ min: 0 }),
    body('size').optional().trim(),
    body('ob').optional().isInt({ min: 0 }),
    body('invoice_price').optional().isFloat({ min: 0 }),
    body('mrp_price').optional().isFloat({ min: 0 }),
    body('selling_price').optional().isFloat({ min: 0 })
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { id } = req.params;
      const { name, current_count, size, ob, invoice_price, mrp_price, selling_price } = req.body;

      const updates = [];
      const values = [];
      let paramCount = 1;

      if (name !== undefined) {
        updates.push(`name = $${paramCount++}`);
        values.push(name);
      }

      if (current_count !== undefined) {
        updates.push(`current_count = $${paramCount++}`);
        values.push(current_count);
      }

      if (size !== undefined) {
        updates.push(`size = $${paramCount++}`);
        values.push(size);
      }

      if (ob !== undefined) {
        updates.push(`ob = $${paramCount++}`);
        values.push(ob);
      }

      if (invoice_price !== undefined) {
        updates.push(`invoice_price = $${paramCount++}`);
        values.push(invoice_price);
      }

      if (mrp_price !== undefined) {
        updates.push(`mrp_price = $${paramCount++}`);
        values.push(mrp_price);
      }

      if (selling_price !== undefined) {
        updates.push(`selling_price = $${paramCount++}`);
        values.push(selling_price);
      }

      if (updates.length === 0) {
        return res.status(400).json({ error: 'No fields to update' });
      }

      values.push(id);

      const result = await pool.query(
        `UPDATE brands SET ${updates.join(', ')} WHERE id = $${paramCount}
         RETURNING *`,
        values
      );

      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'Brand not found' });
      }

      res.json({ brand: result.rows[0], message: 'Brand updated successfully' });
    } catch (error) {
      next(error);
    }
  }
);

// Delete brand
router.delete('/brands/:id', authenticate, requirePermission('stock_check', 'delete'), logActivity, async (req, res, next) => {
  try {
    const { id } = req.params;

    const result = await pool.query('DELETE FROM brands WHERE id = $1 RETURNING id', [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Brand not found' });
    }

    res.json({ message: 'Brand deleted successfully' });
  } catch (error) {
    next(error);
  }
});

// Category table mapping
const CATEGORY_TABLE_MAP = {
  'Whisky': 'whisky_brands',
  'Brandy': 'brandy_brands',
  'Rum': 'rum_brands',
  'Vodka': 'vodka_brands',
  'Gin': 'gin_brands',
  'Wine': 'wine_brands',
  'Beer': 'beer_brands',
  'RTD (Ready To Drink)': 'rtd_brands',
  'Liqueur': 'liqueur_brands',
  'Champagne / Sparkling Wine': 'champagne_brands',
  'Cider': 'cider_brands',
  'Tequila': 'tequila_brands',
  'Breezer / Cooler': 'breezer_brands',
  'Port Wine': 'port_wine_brands'
};

// Helper function to get table name from category name
const getCategoryTableName = (categoryName) => {
  return CATEGORY_TABLE_MAP[categoryName] || null;
};

// Get all brands from all category tables (for Add Brand modal)
router.get('/all-brands', 
  authenticate, 
  requirePermission('stock_check', 'view'),
  async (req, res, next) => {
    try {
      const brandsByCategory = {};
      
      // Fetch brands from each category table
      for (const [categoryName, tableName] of Object.entries(CATEGORY_TABLE_MAP)) {
        try {
          const result = await pool.query(
            `SELECT id, name, created_at FROM ${tableName} ORDER BY name`
          );
          
          if (result.rows.length > 0) {
            brandsByCategory[categoryName] = result.rows;
          }
        } catch (error) {
          // If table doesn't exist yet, skip it (migration may not have run)
          if (error.code === '42P01') {
            console.warn(`Table ${tableName} does not exist yet. Run migration first.`);
            continue;
          }
          console.error(`Error fetching brands from ${tableName}:`, error);
          // Continue with other tables even if one fails
        }
      }
      
      res.json({ brandsByCategory });
    } catch (error) {
      next(error);
    }
  }
);

// Add selected brands to stock register
router.post('/add-brands-to-register',
  authenticate,
  requirePermission('stock_check', 'create'),
  [
    body('selectedBrands').isArray().withMessage('Selected brands array is required'),
    body('selectedBrands.*.categoryName').trim().isLength({ min: 1 }).withMessage('Category name is required'),
    body('selectedBrands.*.brandId').isInt().withMessage('Brand ID is required')
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { selectedBrands } = req.body;
      const addedBrands = [];
      const errorsList = [];

      await pool.query('BEGIN');

      try {
        for (const item of selectedBrands) {
          const { categoryName, brandId } = item;
          const tableName = getCategoryTableName(categoryName);
          
          if (!tableName) {
            errorsList.push({ categoryName, brandId, error: 'Invalid category' });
            continue;
          }

          // Check if brand exists in category table
          let brandResult;
          try {
            brandResult = await pool.query(
              `SELECT name FROM ${tableName} WHERE id = $1`,
              [brandId]
            );
          } catch (error) {
            if (error.code === '42P01') {
              errorsList.push({ categoryName, brandId, error: 'Category table does not exist' });
              continue;
            }
            throw error;
          }

          if (brandResult.rows.length === 0) {
            errorsList.push({ categoryName, brandId, error: 'Brand not found' });
            continue;
          }

          const brandName = brandResult.rows[0].name;

          // Find or create category in stock_categories
          let categoryResult = await pool.query(
            'SELECT id FROM stock_categories WHERE name = $1',
            [categoryName]
          );

          let categoryId;
          if (categoryResult.rows.length === 0) {
            // Create category if it doesn't exist
            const newCategory = await pool.query(
              'INSERT INTO stock_categories (name) VALUES ($1) RETURNING id',
              [categoryName]
            );
            categoryId = newCategory.rows[0].id;
          } else {
            categoryId = categoryResult.rows[0].id;
          }

          // Check if brand already exists in stock register (brands table)
          const existingBrand = await pool.query(
            'SELECT id FROM brands WHERE category_id = $1 AND name = $2',
            [categoryId, brandName]
          );

          if (existingBrand.rows.length === 0) {
            // Add brand to stock register
            const result = await pool.query(
              'INSERT INTO brands (category_id, name, current_count) VALUES ($1, $2, $3) RETURNING *',
              [categoryId, brandName, 0]
            );
            addedBrands.push(result.rows[0]);
          } else {
            errorsList.push({ categoryName, brandName, error: 'Brand already in stock register' });
          }
        }

        await pool.query('COMMIT');

        res.status(201).json({
          message: `${addedBrands.length} brand(s) added to stock register`,
          addedBrands,
          errors: errorsList.length > 0 ? errorsList : undefined
        });
      } catch (error) {
        await pool.query('ROLLBACK');
        throw error;
      }
    } catch (error) {
      next(error);
    }
  }
);

// ==================== Stock Check Records Routes ====================

// Get all stock check records
router.get('/check-records',
  authenticate,
  requirePermission('stock_check', 'view'),
  logActivity,
  async (req, res, next) => {
    try {
      const userRoles = Array.isArray(req.user.roles) ? req.user.roles : [];
      const userIsAdmin = userRoles.some(r => r.toLowerCase() === 'admin');
      
      let query = `SELECT id, user_id, check_date, total_categories, total_bottles, status, created_at
                   FROM stock_check_records`;
      const params = [];
      
      // Non-admin users can only see their own records
      if (!userIsAdmin) {
        query += ` WHERE user_id = $1`;
        params.push(req.user.id);
      }
      
      query += ` ORDER BY check_date DESC, created_at DESC`;
      
      const result = await pool.query(query, params);
      res.json({ records: result.rows });
    } catch (error) {
      next(error);
    }
  }
);

// Get single stock check record
router.get('/check-records/:id',
  authenticate,
  requirePermission('stock_check', 'view'),
  logActivity,
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const result = await pool.query(
        `SELECT id, user_id, check_date, stock_data, total_categories, total_bottles, status, created_at
         FROM stock_check_records
         WHERE id = $1`,
        [id]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'Stock check record not found' });
      }

      // Check permission - non-admin users can only view their own records
      const record = result.rows[0];
      const userRoles = Array.isArray(req.user.roles) ? req.user.roles : [];
      const userIsAdmin = userRoles.some(r => r.toLowerCase() === 'admin');
      
      if (!userIsAdmin && record.user_id !== req.user.id) {
        return res.status(403).json({ error: 'Access denied' });
      }

      res.json({ record: result.rows[0] });
    } catch (error) {
      next(error);
    }
  }
);

// Create stock check record
router.post('/check-records',
  authenticate,
  requirePermission('stock_check', 'create'),
  logActivity,
  [
    body('check_date').optional().isISO8601(),
    body('stock_data').isObject().withMessage('Stock data is required'),
    body('total_categories').optional().isInt({ min: 0 }),
    body('total_bottles').optional().isInt({ min: 0 }),
    body('status').optional().trim()
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const {
        check_date,
        stock_data,
        total_categories = 0,
        total_bottles = 0,
        status = 'Completed'
      } = req.body;

      const result = await pool.query(
        `INSERT INTO stock_check_records (user_id, check_date, stock_data, total_categories, total_bottles, status)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [
          req.user.id,
          check_date || new Date().toISOString().split('T')[0],
          JSON.stringify(stock_data),
          total_categories,
          total_bottles,
          status
        ]
      );

      res.status(201).json({ record: result.rows[0], message: 'Stock check record created successfully' });
    } catch (error) {
      next(error);
    }
  }
);

// Update stock check record
router.put('/check-records/:id',
  authenticate,
  requirePermission('stock_check', 'edit'),
  logActivity,
  [
    body('check_date').optional().isISO8601(),
    body('stock_data').optional().isObject(),
    body('total_categories').optional().isInt({ min: 0 }),
    body('total_bottles').optional().isInt({ min: 0 }),
    body('status').optional().trim()
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { id } = req.params;
      const { check_date, stock_data, total_categories, total_bottles, status } = req.body;

      // Check if record exists and verify permission
      const existingResult = await pool.query(
        'SELECT user_id FROM stock_check_records WHERE id = $1',
        [id]
      );

      if (existingResult.rows.length === 0) {
        return res.status(404).json({ error: 'Stock check record not found' });
      }

      // Check permission - non-admin users can only update their own records
      const record = existingResult.rows[0];
      const userRoles = Array.isArray(req.user.roles) ? req.user.roles : [];
      const userIsAdmin = userRoles.some(r => r.toLowerCase() === 'admin');
      
      if (!userIsAdmin && record.user_id !== req.user.id) {
        return res.status(403).json({ error: 'Access denied' });
      }

      const updates = [];
      const values = [];
      let paramCount = 1;

      if (check_date !== undefined) {
        updates.push(`check_date = $${paramCount++}`);
        values.push(check_date);
      }

      if (stock_data !== undefined) {
        updates.push(`stock_data = $${paramCount++}`);
        values.push(JSON.stringify(stock_data));
      }

      if (total_categories !== undefined) {
        updates.push(`total_categories = $${paramCount++}`);
        values.push(total_categories);
      }

      if (total_bottles !== undefined) {
        updates.push(`total_bottles = $${paramCount++}`);
        values.push(total_bottles);
      }

      if (status !== undefined) {
        updates.push(`status = $${paramCount++}`);
        values.push(status);
      }

      if (updates.length === 0) {
        return res.status(400).json({ error: 'No fields to update' });
      }

      updates.push(`updated_at = CURRENT_TIMESTAMP`);
      values.push(id);

      const result = await pool.query(
        `UPDATE stock_check_records SET ${updates.join(', ')} WHERE id = $${paramCount}
         RETURNING *`,
        values
      );

      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'Stock check record not found' });
      }

      res.json({ record: result.rows[0], message: 'Stock check record updated successfully' });
    } catch (error) {
      next(error);
    }
  }
);

// Delete stock check record
router.delete('/check-records/:id',
  authenticate,
  requirePermission('stock_check', 'delete'),
  logActivity,
  async (req, res, next) => {
    try {
      const { id } = req.params;

      // Check if record exists and verify permission
      const existingResult = await pool.query(
        'SELECT user_id FROM stock_check_records WHERE id = $1',
        [id]
      );

      if (existingResult.rows.length === 0) {
        return res.status(404).json({ error: 'Stock check record not found' });
      }

      // Check permission - non-admin users can only delete their own records
      const record = existingResult.rows[0];
      const userRoles = Array.isArray(req.user.roles) ? req.user.roles : [];
      const userIsAdmin = userRoles.some(r => r.toLowerCase() === 'admin');
      
      if (!userIsAdmin && record.user_id !== req.user.id) {
        return res.status(403).json({ error: 'Access denied' });
      }

      const result = await pool.query(
        'DELETE FROM stock_check_records WHERE id = $1 RETURNING id',
        [id]
      );

      res.json({ message: 'Stock check record deleted successfully' });
    } catch (error) {
      next(error);
    }
  }
);

module.exports = router;

