const express = require('express');
const { body, validationResult, query, param } = require('express-validator');
const { pool } = require('../database/connection');
const { authenticate, requirePermission, logActivity, isAdmin, enforceStaffRestrictions, enforceDataIsolation } = require('../middleware/auth');

const router = express.Router();

const sanitizeNumber = (value, defaultValue = 0, precision = 2) => {
  if (value === null || value === undefined || value === '') {
    return defaultValue;
  }
  const num = typeof value === 'number' ? value : parseFloat(value);
  if (Number.isNaN(num)) {
    return defaultValue;
  }
  if (precision === 0) {
    return Math.max(0, Math.trunc(num));
  }
  return Math.max(0, parseFloat(num.toFixed(precision)));
};

const buildBrandKey = (brand = {}) => {
  if (brand.brandId || brand.brand_id || brand.id) {
    return `id:${brand.brandId || brand.brand_id || brand.id}`;
  }
  const category = brand.categoryName || brand.category || '';
  const name = brand.name || '';
  const size = brand.size || '';
  return `${category}::${name}::${size}`;
};

const normalizeBrandEntry = (brandPayload = {}, categoryContext = {}) => {
  const openingBalance = sanitizeNumber(
    brandPayload.openingBalance ?? brandPayload.opening_balance ?? brandPayload.ob ?? 0,
    0,
    0
  );
  const purchase = sanitizeNumber(
    brandPayload.purchase ?? brandPayload.receipt ?? 0,
    0,
    0
  );
  const sales = sanitizeNumber(
    brandPayload.sales ?? 0,
    0,
    0
  );
  const total = openingBalance + purchase;
  const closingBalance = Math.max(0, total - sales);

  return {
    brandId: brandPayload.brandId ?? brandPayload.brand_id ?? brandPayload.id ?? null,
    categoryId: brandPayload.categoryId ?? brandPayload.category_id ?? categoryContext.categoryId ?? null,
    name: brandPayload.name || '',
    size: brandPayload.size || '750ml',
    openingBalance,
    purchase,
    total,
    sales,
    closingBalance,
    invoicePrice: sanitizeNumber(
      brandPayload.invoicePrice ?? brandPayload.invoice_price ?? categoryContext.invoicePrice ?? 0
    ),
    mrpPrice: sanitizeNumber(
      brandPayload.mrpPrice ?? brandPayload.mrp_price ?? categoryContext.mrpPrice ?? 0
    ),
    sellingPrice: sanitizeNumber(
      brandPayload.sellingPrice ?? brandPayload.selling_price ?? categoryContext.sellingPrice ?? 0
    )
  };
};

const prepareStockPayload = (stockData = {}) => {
  if (!stockData || typeof stockData !== 'object') {
    throw new Error('Invalid stock data payload');
  }

  const normalizedData = {};
  let totalCategories = 0;
  let totalBottles = 0;

  Object.keys(stockData).forEach(categoryName => {
    const brands = Array.isArray(stockData[categoryName]) ? stockData[categoryName] : [];
    const normalizedBrands = brands
      .map(brand => normalizeBrandEntry(brand))
      .filter(brand => brand.name && brand.name.trim().length > 0);

    if (normalizedBrands.length > 0) {
      normalizedData[categoryName] = normalizedBrands;
      totalCategories += 1;
      totalBottles += normalizedBrands.reduce((sum, brand) => sum + (brand.closingBalance || 0), 0);
    }
  });

  return {
    normalizedData,
    totalCategories,
    totalBottles
  };
};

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

// Get user brand preferences grouped by category
router.get('/brand-preferences',
  authenticate,
  requirePermission('stock_check', 'view'),
  logActivity,
  async (req, res, next) => {
    try {
      const categoriesResult = await pool.query(
        'SELECT id, name FROM stock_categories ORDER BY name'
      );

      const prefsResult = await pool.query(
        `SELECT usp.category_id, usp.brand_id, usp.sort_order,
                c.name AS category_name,
                b.name, b.size, b.ob, b.invoice_price, b.mrp_price, b.selling_price
         FROM user_stock_brand_preferences usp
         JOIN stock_categories c ON usp.category_id = c.id
         JOIN brands b ON usp.brand_id = b.id
         WHERE usp.user_id = $1
         ORDER BY c.name, usp.sort_order, b.name`,
        [req.user.id]
      );

      const selections = {};
      prefsResult.rows.forEach(row => {
        if (!selections[row.category_id]) {
          selections[row.category_id] = {
            categoryId: row.category_id,
            categoryName: row.category_name,
            brands: []
          };
        }
        selections[row.category_id].brands.push({
          id: row.brand_id,
          name: row.name,
          size: row.size,
          ob: row.ob,
          invoice_price: Number(row.invoice_price || 0),
          mrp_price: Number(row.mrp_price || 0),
          selling_price: Number(row.selling_price || 0),
          sort_order: row.sort_order
        });
      });

      const missingCategoryIds = categoriesResult.rows
        .filter(cat => !selections[cat.id] || selections[cat.id].brands.length === 0)
        .map(cat => cat.id);

      res.json({
        categories: categoriesResult.rows,
        selections,
        missingCategoryIds
      });
    } catch (error) {
      next(error);
    }
  }
);

// Update user brand preferences for a specific category
router.put('/brand-preferences/:categoryId',
  authenticate,
  requirePermission('stock_check', 'edit'),
  logActivity,
  [
    param('categoryId').isInt().withMessage('Category ID is required'),
    body('brandIds').isArray().withMessage('brandIds must be an array'),
    body('brandIds.*').isInt().withMessage('brandIds must contain only integers')
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const categoryId = parseInt(req.params.categoryId, 10);
      let brandIds = req.body.brandIds || [];

      // Ensure category exists
      const categoryResult = await pool.query(
        'SELECT id FROM stock_categories WHERE id = $1',
        [categoryId]
      );
      if (categoryResult.rows.length === 0) {
        return res.status(404).json({ error: 'Category not found' });
      }

      // Remove duplicates while preserving order
      const seen = new Set();
      brandIds = brandIds.filter(id => {
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      });

      if (brandIds.length > 0) {
        const brandsResult = await pool.query(
          'SELECT id FROM brands WHERE category_id = $1 AND id = ANY($2::int[])',
          [categoryId, brandIds]
        );

        if (brandsResult.rows.length !== brandIds.length) {
          return res.status(400).json({ error: 'One or more brands are invalid for this category' });
        }
      }

      const client = await pool.connect();
      try {
        await client.query('BEGIN');

        await client.query(
          'DELETE FROM user_stock_brand_preferences WHERE user_id = $1 AND category_id = $2',
          [req.user.id, categoryId]
        );

        if (brandIds.length > 0) {
          // Bulk insert instead of one round-trip per brand
          const valuesSql = brandIds
            .map((_, i) => `($1, $2, $${i * 2 + 3}, $${i * 2 + 4})`)
            .join(', ');
          const params = [req.user.id, categoryId];
          brandIds.forEach((brandId, i) => {
            params.push(brandId, i);
          });

          await client.query(
            `INSERT INTO user_stock_brand_preferences (user_id, category_id, brand_id, sort_order)
             VALUES ${valuesSql}
             ON CONFLICT (user_id, brand_id)
             DO UPDATE SET category_id = EXCLUDED.category_id, sort_order = EXCLUDED.sort_order, updated_at = CURRENT_TIMESTAMP`,
            params
          );
        }

        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }

      res.json({
        message: 'Brand preferences updated successfully',
        categoryId,
        total: brandIds.length
      });
    } catch (error) {
      next(error);
    }
  }
);

// Provide pre-populated template for stock check (carry forward logic)
router.get('/check-template',
  authenticate,
  requirePermission('stock_check', 'view'),
  logActivity,
  [
    query('checkDate').optional().isISO8601().withMessage('checkDate must be a valid date')
  ],
  async (req, res, next) => {
    try {
      const targetDate = req.query.checkDate
        ? new Date(req.query.checkDate)
        : new Date();
      const checkDate = targetDate.toISOString().split('T')[0];

      const categoriesResult = await pool.query(
        'SELECT id, name FROM stock_categories ORDER BY name'
      );

      const prefsResult = await pool.query(
        `SELECT usp.category_id, usp.brand_id, usp.sort_order,
                c.name AS category_name,
                b.name, b.size, b.ob, b.invoice_price, b.mrp_price, b.selling_price
         FROM user_stock_brand_preferences usp
         JOIN stock_categories c ON usp.category_id = c.id
         JOIN brands b ON usp.brand_id = b.id
         WHERE usp.user_id = $1
         ORDER BY usp.category_id, usp.sort_order, b.name`,
        [req.user.id]
      );

      const preferenceMap = {};
      prefsResult.rows.forEach(row => {
        if (!preferenceMap[row.category_name]) {
          preferenceMap[row.category_name] = [];
        }
        preferenceMap[row.category_name].push(row);
      });

      const missingCategoryIds = categoriesResult.rows
        .filter(cat => !preferenceMap[cat.name] || preferenceMap[cat.name].length === 0)
        .map(cat => cat.id);

      // Fetch previous day's record for carry-forward
      const previousRecordResult = await pool.query(
        `SELECT check_date, stock_data
         FROM stock_check_records
         WHERE user_id = $1 AND check_date < $2
         ORDER BY check_date DESC
         LIMIT 1`,
        [req.user.id, checkDate]
      );

      const previousRecord = previousRecordResult.rows[0];
      const previousBrandMap = new Map();
      if (previousRecord && previousRecord.stock_data) {
        const stockData = typeof previousRecord.stock_data === 'string'
          ? JSON.parse(previousRecord.stock_data)
          : previousRecord.stock_data;
        Object.keys(stockData || {}).forEach(categoryName => {
          const brands = Array.isArray(stockData[categoryName]) ? stockData[categoryName] : [];
          brands.forEach(brand => {
            const key = buildBrandKey(brand);
            previousBrandMap.set(key, brand);
          });
        });
      }

      const stockData = {};
      Object.keys(preferenceMap).forEach(categoryName => {
        const entries = preferenceMap[categoryName];
        stockData[categoryName] = entries.map(pref => {
          const templateKey = `id:${pref.brand_id}`;
          const previousBrand = previousBrandMap.get(templateKey);
          const openingBalance = previousBrand
            ? sanitizeNumber(
                previousBrand.closingBalance ??
                previousBrand.closing_balance ??
                previousBrand.count ??
                previousBrand.total ??
                0,
                0,
                0
              )
            : sanitizeNumber(pref.ob || 0, 0, 0);

          const baseBrand = normalizeBrandEntry({
            brandId: pref.brand_id,
            name: pref.name,
            size: pref.size,
            openingBalance,
            purchase: 0,
            sales: 0,
            invoicePrice: previousBrand?.invoicePrice ?? previousBrand?.invoice_price ?? pref.invoice_price ?? 0,
            mrpPrice: previousBrand?.mrpPrice ?? previousBrand?.mrp_price ?? pref.mrp_price ?? 0,
            sellingPrice: previousBrand?.sellingPrice ?? previousBrand?.selling_price ?? pref.selling_price ?? 0
          }, { categoryId: pref.category_id });

          return baseBrand;
        });
      });

      res.json({
        checkDate,
        needsSetup: missingCategoryIds.length > 0,
        missingCategoryIds,
        stockData,
        previousRecordDate: previousRecord ? previousRecord.check_date : null
      });
    } catch (error) {
      next(error);
    }
  }
);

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

      // Start transaction on a single dedicated connection so the count
      // update and the entry insert either both commit or both roll back
      const client = await pool.connect();

      try {
        await client.query('BEGIN');

        // Update brand count
        await client.query(
          'UPDATE brands SET current_count = $1 WHERE id = $2',
          [newCount, brandId]
        );

        // Create stock entry
        const entryResult = await client.query(
          `INSERT INTO stock_entries (brand_id, user_id, count, entry_date, type, notes)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING *`,
          [brandId, req.user.id, count, entryDate || new Date().toISOString().split('T')[0], type, notes || null]
        );

        await client.query('COMMIT');

        res.status(201).json({
          entry: entryResult.rows[0],
          updatedCount: newCount,
          message: 'Stock entry created successfully'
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

// Get stock entries
router.get('/entries',
  authenticate,
  enforceDataIsolation,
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

      // Apply data isolation for Manager and Staff
      const userIsAdmin = isAdmin(req.user);
      if (req.dataIsolation && req.dataIsolation.enforced) {
        query += ` AND se.user_id = $${paramCount++}`;
        params.push(req.dataIsolation.userId);
      } else if (!userIsAdmin) {
        // Non-admin users can only see their own entries
        query += ` AND se.user_id = $${paramCount++}`;
        params.push(req.user.id);
      }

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

      query += ' ORDER BY se.entry_date DESC, se.created_at DESC LIMIT 2000';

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
  enforceStaffRestrictions,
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
router.delete('/brands/:id', authenticate, enforceStaffRestrictions, requirePermission('stock_check', 'delete'), logActivity, async (req, res, next) => {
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

      const client = await pool.connect();

      try {
        await client.query('BEGIN');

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
            brandResult = await client.query(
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
          let categoryResult = await client.query(
            'SELECT id FROM stock_categories WHERE name = $1',
            [categoryName]
          );

          let categoryId;
          if (categoryResult.rows.length === 0) {
            // Create category if it doesn't exist
            const newCategory = await client.query(
              'INSERT INTO stock_categories (name) VALUES ($1) RETURNING id',
              [categoryName]
            );
            categoryId = newCategory.rows[0].id;
          } else {
            categoryId = categoryResult.rows[0].id;
          }

          // Check if brand already exists in stock register (brands table)
          const existingBrand = await client.query(
            'SELECT id FROM brands WHERE category_id = $1 AND name = $2',
            [categoryId, brandName]
          );

          if (existingBrand.rows.length === 0) {
            // Add brand to stock register
            const result = await client.query(
              'INSERT INTO brands (category_id, name, current_count) VALUES ($1, $2, $3) RETURNING *',
              [categoryId, brandName, 0]
            );
            addedBrands.push(result.rows[0]);
          } else {
            errorsList.push({ categoryName, brandName, error: 'Brand already in stock register' });
          }
        }

        await client.query('COMMIT');

        res.status(201).json({
          message: `${addedBrands.length} brand(s) added to stock register`,
          addedBrands,
          errors: errorsList.length > 0 ? errorsList : undefined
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

// ==================== Stock Check Records Routes ====================

// Get all stock check records
router.get('/check-records',
  authenticate,
  enforceDataIsolation,
  requirePermission('stock_check', 'view'),
  logActivity,
  async (req, res, next) => {
    try {
      const userIsAdmin = isAdmin(req.user);
      
      let query = `SELECT id, user_id, check_date, stock_data, total_categories, total_bottles, status, created_at
                   FROM stock_check_records`;
      const params = [];
      
      // Apply data isolation for Manager and Staff
      if (req.dataIsolation && req.dataIsolation.enforced) {
        query += ` WHERE user_id = $1`;
        params.push(req.dataIsolation.userId);
      } else if (!userIsAdmin) {
        // Non-admin users can only see their own records
        query += ` WHERE user_id = $1`;
        params.push(req.user.id);
      }
      
      query += ` ORDER BY check_date DESC, created_at DESC LIMIT 2000`;
      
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
      const userIsAdmin = isAdmin(req.user);
      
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
    body('check_date').isISO8601().withMessage('Stock check date is required'),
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
        status = 'Completed'
      } = req.body;

      // Validate date is not in the future
      const checkDateObj = new Date(check_date);
      const today = new Date();
      today.setHours(23, 59, 59, 999);
      if (checkDateObj > today) {
        return res.status(400).json({ error: 'Stock check date cannot be in the future' });
      }

      const existingRecord = await pool.query(
        'SELECT id FROM stock_check_records WHERE user_id = $1 AND check_date = $2',
        [req.user.id, check_date]
      );

      if (existingRecord.rows.length > 0) {
        return res.status(400).json({ error: 'Stock check already exists for this date' });
      }

      const { normalizedData, totalCategories, totalBottles } = prepareStockPayload(stock_data);

      if (totalCategories === 0) {
        return res.status(400).json({ error: 'Please add at least one brand before saving the stock check' });
      }

      const result = await pool.query(
        `INSERT INTO stock_check_records (user_id, check_date, stock_data, total_categories, total_bottles, status)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [
          req.user.id,
          check_date,
          JSON.stringify(normalizedData),
          totalCategories,
          totalBottles,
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
  enforceStaffRestrictions,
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
      let normalizedPayload = null;

      if (stock_data !== undefined) {
        normalizedPayload = prepareStockPayload(stock_data);
        if (normalizedPayload.totalCategories === 0) {
          return res.status(400).json({ error: 'Please retain at least one brand when updating the stock check' });
        }
      }

      // Check if record exists and verify permission
      const existingResult = await pool.query(
        'SELECT user_id, check_date FROM stock_check_records WHERE id = $1',
        [id]
      );

      if (existingResult.rows.length === 0) {
        return res.status(404).json({ error: 'Stock check record not found' });
      }

      // Check permission - non-admin users can only update their own records
      const record = existingResult.rows[0];
      const userIsAdmin = isAdmin(req.user);
      
      if (!userIsAdmin && record.user_id !== req.user.id) {
        return res.status(403).json({ error: 'Access denied' });
      }

      // Validate date is not in the future if check_date is being updated
      if (check_date !== undefined) {
        const checkDateObj = new Date(check_date);
        const today = new Date();
        today.setHours(23, 59, 59, 999);
        if (checkDateObj > today) {
          return res.status(400).json({ error: 'Stock check date cannot be in the future' });
        }

        // Check for duplicate date if check_date is being updated
        if (check_date !== record.check_date) {
          const duplicateCheck = await pool.query(
            'SELECT id FROM stock_check_records WHERE user_id = $1 AND check_date = $2 AND id != $3',
            [req.user.id, check_date, id]
          );

          if (duplicateCheck.rows.length > 0) {
            return res.status(400).json({ error: 'Stock check already exists for this date' });
          }
        }
      }

      const updates = [];
      const values = [];
      let paramCount = 1;

      if (check_date !== undefined) {
        updates.push(`check_date = $${paramCount++}`);
        values.push(check_date);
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

      if (normalizedPayload) {
        updates.push(`stock_data = $${paramCount++}`);
        values.push(JSON.stringify(normalizedPayload.normalizedData));

        if (total_categories === undefined) {
          updates.push(`total_categories = $${paramCount++}`);
          values.push(normalizedPayload.totalCategories);
        }

        if (total_bottles === undefined) {
          updates.push(`total_bottles = $${paramCount++}`);
          values.push(normalizedPayload.totalBottles);
        }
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
  enforceStaffRestrictions,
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
      const userIsAdmin = isAdmin(req.user);
      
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

