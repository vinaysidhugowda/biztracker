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
  const capDigits = (num) => (num > 9999999 ? 9999999 : num);
  const openingBalance = capDigits(sanitizeNumber(
    brandPayload.openingBalance ?? brandPayload.opening_balance ?? brandPayload.ob ?? 0,
    0,
    0
  ));
  const purchase = capDigits(sanitizeNumber(
    brandPayload.purchase ?? brandPayload.receipt ?? 0,
    0,
    0
  ));
  const sales = capDigits(sanitizeNumber(
    brandPayload.sales ?? 0,
    0,
    0
  ));
  const total = openingBalance + purchase;
  const closingBalance = Math.max(0, total - sales);

  return {
    brandId: brandPayload.brandId ?? brandPayload.brand_id ?? brandPayload.id ?? null,
    categoryId: brandPayload.categoryId ?? brandPayload.category_id ?? categoryContext.categoryId ?? null,
    name: brandPayload.name || '',
    size: brandPayload.size || '750ml',
    package_type: brandPayload.package_type ?? brandPayload.packageType ?? categoryContext.package_type ?? categoryContext.packageType ?? null,
    openingBalance,
    purchase,
    total,
    sales,
    closingBalance,
    invoicePrice: capDigits(sanitizeNumber(
      brandPayload.invoicePrice ?? brandPayload.invoice_price ?? categoryContext.invoicePrice ?? 0
    )),
    mrpPrice: capDigits(sanitizeNumber(
      brandPayload.mrpPrice ?? brandPayload.mrp_price ?? categoryContext.mrpPrice ?? 0
    )),
    sellingPrice: capDigits(sanitizeNumber(
      brandPayload.sellingPrice ?? brandPayload.selling_price ?? categoryContext.sellingPrice ?? 0
    ))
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

const { safeGet, safeSetEx } = require('../database/redis');

// Get all categories
router.get('/categories',
  authenticate,
  requirePermission('stock_check', 'view'),
  logActivity,
  async (req, res, next) => {
    try {
      const cacheKey = 'stock_categories_list';
      const cached = await safeGet(cacheKey);
      if (cached) {
        return res.json({ categories: JSON.parse(cached) });
      }
      const result = await pool.query('SELECT * FROM stock_categories ORDER BY name');
      await safeSetEx(cacheKey, 3600, JSON.stringify(result.rows)); // Cache for 1 hour
      res.json({ categories: result.rows });
    } catch (error) {
      next(error);
    }
  }
);

// Get brands by category (with all fields)
router.get('/categories/:categoryId/brands', authenticate, requirePermission('stock_check', 'view'), logActivity, async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT bv.id, ub.name, bv.current_count, bv.size, bv.package_type, bv.default_ob AS ob, bv.invoice_price, bv.mrp_price, bv.selling_price 
       FROM brand_variants bv
       JOIN user_brands ub ON bv.brand_id = ub.id
       WHERE ub.category_id = $1 AND ub.user_id = $2 AND ub.is_active = true AND bv.is_active = true
       ORDER BY ub.name, bv.size`,
      [req.params.categoryId, req.user.id]
    );
    const brands = result.rows.map(row => {
      let displayName = row.name;
      if (row.package_type && !displayName.toUpperCase().endsWith(`- ${row.package_type.toUpperCase()}`)) {
        displayName = `${displayName} - ${row.package_type}`;
      }
      return {
        ...row,
        name: displayName
      };
    });
    res.json({ brands });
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
      SELECT bv.id, ub.name, bv.size, bv.package_type, bv.default_ob AS ob, bv.invoice_price, bv.mrp_price, bv.selling_price 
      FROM brand_variants bv
      JOIN user_brands ub ON bv.brand_id = ub.id
      WHERE ub.category_id = $1 AND ub.user_id = $2 AND ub.is_active = true AND bv.is_active = true
    `;
    const params = [categoryId, req.user.id];
    let paramCount = 3;
    
    // Exclude brands that are already in the current stock check
    if (excludeIds && excludeIds.length > 0) {
      const excludeArray = excludeIds.split(',').map(id => parseInt(id.trim())).filter(id => !isNaN(id));
      if (excludeArray.length > 0) {
        query += ` AND bv.id NOT IN (${excludeArray.map((_, i) => `$${i + paramCount}`).join(',')})`;
        params.push(...excludeArray);
        paramCount += excludeArray.length;
      }
    }
    
    query += ' ORDER BY ub.name, bv.size';
    
    const result = await pool.query(query, params);
    const brands = result.rows.map(row => {
      let displayName = row.name;
      if (row.package_type && !displayName.toUpperCase().endsWith(`- ${row.package_type.toUpperCase()}`)) {
        displayName = `${displayName} - ${row.package_type}`;
      }
      return {
        ...row,
        name: displayName
      };
    });
    res.json({ brands });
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
                ub.name, bv.size, bv.default_ob AS ob, bv.invoice_price, bv.mrp_price, bv.selling_price
         FROM user_stock_brand_preferences usp
         JOIN stock_categories c ON usp.category_id = c.id
         JOIN brand_variants bv ON usp.brand_id = bv.id
         JOIN user_brands ub ON bv.brand_id = ub.id
         WHERE usp.user_id = $1 AND ub.is_active = true AND bv.is_active = true
         ORDER BY c.name, usp.sort_order, ub.name`,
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
          `SELECT bv.id 
           FROM brand_variants bv
           JOIN user_brands ub ON bv.brand_id = ub.id
           WHERE ub.category_id = $1 AND ub.user_id = $2 AND bv.id = ANY($3::int[])`,
          [categoryId, req.user.id, brandIds]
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

      // Check if user has any preferences
      const hasPrefsResult = await pool.query(
        'SELECT 1 FROM user_stock_brand_preferences WHERE user_id = $1 LIMIT 1',
        [req.user.id]
      );
      const hasPrefs = hasPrefsResult.rows.length > 0;

      let prefsQuery = '';
      if (hasPrefs) {
        prefsQuery = `
          SELECT ub.category_id, bv.id AS brand_id,
                 c.name AS category_name,
                 ub.name, bv.size, bv.default_ob AS ob, bv.package_type,
                 bv.invoice_price, bv.mrp_price, bv.selling_price
          FROM user_stock_brand_preferences usp
          JOIN brand_variants bv ON usp.brand_id = bv.id
          JOIN user_brands ub ON bv.brand_id = ub.id
          JOIN stock_categories c ON ub.category_id = c.id
          WHERE usp.user_id = $1 AND ub.is_active = true AND bv.is_active = true
          ORDER BY ub.category_id, usp.sort_order, ub.name, bv.size
        `;
      } else {
        prefsQuery = `
          SELECT ub.category_id, bv.id AS brand_id,
                 c.name AS category_name,
                 ub.name, bv.size, bv.default_ob AS ob, bv.package_type,
                 bv.invoice_price, bv.mrp_price, bv.selling_price
          FROM brand_variants bv
          JOIN user_brands ub ON bv.brand_id = ub.id
          JOIN stock_categories c ON ub.category_id = c.id
          WHERE ub.user_id = $1 AND ub.is_active = true AND bv.is_active = true
          ORDER BY ub.category_id, ub.name, bv.size
        `;
      }

      const prefsResult = await pool.query(prefsQuery, [req.user.id]);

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

          let displayName = pref.name;
          if (pref.package_type && !displayName.toUpperCase().endsWith(`- ${pref.package_type.toUpperCase()}`)) {
            displayName = `${displayName} - ${pref.package_type}`;
          }

          const baseBrand = normalizeBrandEntry({
            brandId: pref.brand_id,
            name: displayName,
            size: pref.size,
            package_type: pref.package_type,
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
      SELECT bv.id, ub.name, bv.current_count, ub.category_id, c.name as category_name,
             bv.size, bv.default_ob as ob, bv.package_type, bv.invoice_price, bv.mrp_price, bv.selling_price
      FROM brand_variants bv
      JOIN user_brands ub ON bv.brand_id = ub.id
      JOIN stock_categories c ON ub.category_id = c.id
      WHERE ub.user_id = $1 AND ub.is_active = true AND bv.is_active = true
    `;
    const params = [req.user.id];
    let paramCount = 2;

    if (categoryId) {
      query += ` AND ub.category_id = $${paramCount++}`;
      params.push(categoryId);
    }

    if (search) {
      query += ` AND (ub.name ILIKE $${paramCount} OR c.name ILIKE $${paramCount})`;
      params.push(`%${search}%`);
      paramCount++;
    }

    query += ' ORDER BY c.name, ub.name, bv.size';

    const result = await pool.query(query, params);
    const brands = result.rows.map(row => {
      let displayName = row.name;
      if (row.package_type && !displayName.toUpperCase().endsWith(`- ${row.package_type.toUpperCase()}`)) {
        displayName = `${displayName} - ${row.package_type}`;
      }
      return {
        ...row,
        name: displayName
      };
    });
    res.json({ brands });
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

      // Check if variant exists and is owned by the user
      const brandResult = await pool.query(
        `SELECT bv.id, bv.current_count 
         FROM brand_variants bv
         JOIN user_brands ub ON bv.brand_id = ub.id
         WHERE bv.id = $1 AND ub.user_id = $2`,
        [brandId, req.user.id]
      );
      if (brandResult.rows.length === 0) {
        return res.status(404).json({ error: 'Brand variant not found or access denied' });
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
          'UPDATE brand_variants SET current_count = $1 WHERE id = $2',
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
        SELECT se.*, ub.name as brand_name, c.name as category_name, u.name as user_name, bv.size, bv.package_type
        FROM stock_entries se
        JOIN brand_variants bv ON se.brand_id = bv.id
        JOIN user_brands ub ON bv.brand_id = ub.id
        JOIN stock_categories c ON ub.category_id = c.id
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

    const result = await pool.query('UPDATE brands SET is_active = false WHERE id = $1 RETURNING id', [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Brand not found' });
    }

    res.json({ message: 'Brand deleted successfully' });
  } catch (error) {
    next(error);
  }
});

// ==================== Custom Brands & Variants Routes (User-Owned) ====================

// Get all custom brands and variants for the authenticated user
router.get('/custom-brands',
  authenticate,
  requirePermission('stock_check', 'view'),
  async (req, res, next) => {
    try {
      const result = await pool.query(
        `SELECT ub.id AS brand_id, ub.category_id, ub.name AS brand_name,
                bv.id AS variant_id, bv.size, bv.package_type, bv.default_ob, bv.current_count,
                bv.invoice_price, bv.mrp_price, bv.selling_price
         FROM user_brands ub
         LEFT JOIN brand_variants bv ON ub.id = bv.brand_id AND bv.is_active = true
         WHERE ub.user_id = $1 AND ub.is_active = true
         ORDER BY ub.category_id, ub.name, bv.size`,
        [req.user.id]
      );

      // Group variants under brands
      const brandsMap = {};
      result.rows.forEach(row => {
        if (!brandsMap[row.brand_id]) {
          brandsMap[row.brand_id] = {
            id: row.brand_id,
            category_id: row.category_id,
            name: row.brand_name,
            variants: []
          };
        }
        if (row.variant_id) {
          brandsMap[row.brand_id].variants.push({
            id: row.variant_id,
            size: row.size,
            package_type: row.package_type,
            default_ob: row.default_ob,
            current_count: row.current_count,
            invoice_price: parseFloat(row.invoice_price) || 0,
            mrp_price: parseFloat(row.mrp_price) || 0,
            selling_price: parseFloat(row.selling_price) || 0
          });
        }
      });

      res.json({ brands: Object.values(brandsMap) });
    } catch (error) {
      next(error);
    }
  }
);

// Create custom brand and/or variant(s)
router.post('/custom-brands',
  authenticate,
  requirePermission('stock_check', 'create'),
  [
    body('categoryId').isInt().withMessage('Category ID is required'),
    body('name').trim().isLength({ min: 1 }).withMessage('Brand name is required'),
    body('sizes').isArray({ min: 1 }).withMessage('Sizes must be a non-empty array'),
    body('packageType').trim().isIn(['BTL', 'TPACK', 'CAN']).withMessage('Invalid package type')
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { categoryId, name, sizes, packageType } = req.body;
      const userId = req.user.id;

      const client = await pool.connect();
      try {
        await client.query('BEGIN');

        // Check if category exists
        const categoryResult = await client.query('SELECT id FROM stock_categories WHERE id = $1', [categoryId]);
        if (categoryResult.rows.length === 0) {
          await client.query('ROLLBACK');
          return res.status(404).json({ error: 'Category not found' });
        }

        // Find or create brand
        let brandId;
        const brandCheck = await client.query(
          'SELECT id FROM user_brands WHERE user_id = $1 AND category_id = $2 AND UPPER(name) = UPPER($3)',
          [userId, categoryId, name]
        );

        if (brandCheck.rows.length > 0) {
          brandId = brandCheck.rows[0].id;
        } else {
          const brandInsert = await client.query(
            'INSERT INTO user_brands (user_id, category_id, name) VALUES ($1, $2, $3) RETURNING id',
            [userId, categoryId, name]
          );
          brandId = brandInsert.rows[0].id;
        }

        const createdVariants = [];
        const skippedVariants = [];

        for (const size of sizes) {
          const trimmedSize = size.trim();
          if (!trimmedSize) continue;

          // Check if variant already exists
          const variantCheck = await client.query(
            'SELECT id FROM brand_variants WHERE brand_id = $1 AND size = $2 AND package_type = $3',
            [brandId, trimmedSize, packageType]
          );

          if (variantCheck.rows.length > 0) {
            skippedVariants.push(trimmedSize);
            continue;
          }

          // Create new variant
          const variantInsert = await client.query(
            `INSERT INTO brand_variants (brand_id, size, package_type, default_ob, current_count, invoice_price, mrp_price, selling_price)
             VALUES ($1, $2, $3, 0, 0, 0, 0, 0)
             RETURNING *`,
            [brandId, trimmedSize, packageType]
          );

          const createdVariant = variantInsert.rows[0];
          let displayName = name;
          if (packageType && !displayName.toUpperCase().endsWith(`- ${packageType.toUpperCase()}`)) {
            displayName = `${displayName} - ${packageType}`;
          }

          createdVariants.push({
            id: createdVariant.id,
            brandId: createdVariant.id,
            categoryId,
            name: displayName,
            size: createdVariant.size,
            package_type: createdVariant.package_type,
            ob: createdVariant.default_ob,
            invoice_price: parseFloat(createdVariant.invoice_price) || 0,
            mrp_price: parseFloat(createdVariant.mrp_price) || 0,
            selling_price: parseFloat(createdVariant.selling_price) || 0
          });
        }

        if (createdVariants.length === 0 && skippedVariants.length > 0) {
          await client.query('ROLLBACK');
          return res.status(400).json({ error: 'All specified sizes/variants already exist for this brand' });
        }

        await client.query('COMMIT');

        let message = `Successfully created ${createdVariants.length} variant(s).`;
        if (skippedVariants.length > 0) {
          message += ` Skipped duplicate size(s): ${skippedVariants.join(', ')}.`;
        }

        res.status(201).json({
          variants: createdVariants,
          message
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

// Update custom brand variant details
router.put('/custom-brands/:id',
  authenticate,
  enforceStaffRestrictions,
  requirePermission('stock_check', 'edit'),
  [
    body('size').optional().trim().isLength({ min: 1 }),
    body('packageType').optional().trim().isIn(['BTL', 'TPACK', 'CAN']),
    body('sellingPrice').optional().isFloat({ min: 0 }),
    body('invoicePrice').optional().isFloat({ min: 0 }),
    body('mrpPrice').optional().isFloat({ min: 0 }),
    body('defaultOb').optional().isInt({ min: 0 })
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { id } = req.params;
      const { size, packageType, sellingPrice, invoicePrice, mrpPrice, defaultOb } = req.body;
      const userId = req.user.id;

      // Verify ownership of the brand variant through user_brands
      const ownershipCheck = await pool.query(
        `SELECT bv.id FROM brand_variants bv
         JOIN user_brands ub ON bv.brand_id = ub.id
         WHERE bv.id = $1 AND ub.user_id = $2`,
        [id, userId]
      );

      if (ownershipCheck.rows.length === 0) {
        return res.status(403).json({ error: 'Access denied or brand variant not found' });
      }

      const updates = [];
      const values = [];
      let paramCount = 1;

      if (size !== undefined) {
        updates.push(`size = $${paramCount++}`);
        values.push(size);
      }
      if (packageType !== undefined) {
        updates.push(`package_type = $${paramCount++}`);
        values.push(packageType);
      }
      if (sellingPrice !== undefined) {
        updates.push(`selling_price = $${paramCount++}`);
        values.push(sellingPrice);
      }
      if (invoicePrice !== undefined) {
        updates.push(`invoice_price = $${paramCount++}`);
        values.push(invoicePrice);
      }
      if (mrpPrice !== undefined) {
        updates.push(`mrp_price = $${paramCount++}`);
        values.push(mrpPrice);
      }
      if (defaultOb !== undefined) {
        updates.push(`default_ob = $${paramCount++}`);
        values.push(defaultOb);
      }

      if (updates.length === 0) {
        return res.status(400).json({ error: 'No fields to update' });
      }

      values.push(id);

      const result = await pool.query(
        `UPDATE brand_variants SET ${updates.join(', ')}, updated_at = CURRENT_TIMESTAMP
         WHERE id = $${paramCount} RETURNING *`,
        values
      );

      res.json({ variant: result.rows[0], message: 'Brand variant updated successfully' });
    } catch (error) {
      next(error);
    }
  }
);

// Delete custom brand variant (soft delete)
router.delete('/custom-brands/:id',
  authenticate,
  enforceStaffRestrictions,
  requirePermission('stock_check', 'delete'),
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const userId = req.user.id;

      // Verify ownership through user_brands
      const ownershipCheck = await pool.query(
        `SELECT bv.id, bv.brand_id FROM brand_variants bv
         JOIN user_brands ub ON bv.brand_id = ub.id
         WHERE bv.id = $1 AND ub.user_id = $2`,
        [id, userId]
      );

      if (ownershipCheck.rows.length === 0) {
        return res.status(403).json({ error: 'Access denied or brand variant not found' });
      }

      const { brand_id } = ownershipCheck.rows[0];

      // Start transaction
      const client = await pool.connect();
      try {
        await client.query('BEGIN');

        // Soft delete variant
        await client.query('UPDATE brand_variants SET is_active = false, updated_at = CURRENT_TIMESTAMP WHERE id = $1', [id]);

        // Check if any other ACTIVE variants exist for this brand
        const otherVariants = await client.query(
          'SELECT id FROM brand_variants WHERE brand_id = $1 AND is_active = true',
          [brand_id]
        );

        // If no other active variants exist, soft delete the brand as well
        if (otherVariants.rows.length === 0) {
          await client.query('UPDATE user_brands SET is_active = false, updated_at = CURRENT_TIMESTAMP WHERE id = $1', [brand_id]);
        }

        await client.query('COMMIT');
        res.json({ message: 'Brand variant deleted successfully' });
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

// Bulk import/upload brands and variants
router.post('/brands/import',
  authenticate,
  requirePermission('stock_check', 'import'),
  [
    body('brands').isArray().withMessage('brands must be an array'),
    body('brands.*.name').trim().isLength({ min: 1 }).withMessage('Brand name is required'),
    body('brands.*.category').trim().isLength({ min: 1 }).withMessage('Category is required')
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { brands } = req.body;
      const userId = req.user.id;

      // Fetch all stock categories for mapping
      const categoryResult = await pool.query('SELECT id, name FROM stock_categories');
      const categoryMap = {}; // name (uppercase) -> id
      categoryResult.rows.forEach(cat => {
        categoryMap[cat.name.toUpperCase()] = cat.id;
      });

      const client = await pool.connect();
      try {
        await client.query('BEGIN');

        let importedCount = 0;

        for (const brandData of brands) {
          const catName = brandData.category.trim().toUpperCase();
          const categoryId = categoryMap[catName];

          if (!categoryId) {
            await client.query('ROLLBACK');
            return res.status(400).json({ error: `Category '${brandData.category}' is not a valid category. Valid options are: ${Object.keys(categoryMap).join(', ')}` });
          }

          const name = brandData.name.trim();
          const size = (brandData.size || '750ml').trim();
          const packageType = (brandData.packageType || brandData.package_type || 'BTL').trim().toUpperCase();
          const defaultOb = parseInt(brandData.defaultOb || brandData.default_ob || brandData.ob || '0', 10) || 0;
          const invoicePrice = parseFloat(brandData.invoicePrice || brandData.invoice_price || '0') || 0;
          const mrpPrice = parseFloat(brandData.mrpPrice || brandData.mrp_price || '0') || 0;
          const sellingPrice = parseFloat(brandData.sellingPrice || brandData.selling_price || '0') || 0;

          if (name.length === 0 || size.length === 0) continue;

          // Find or create user_brands entry
          let brandId;
          const brandCheck = await client.query(
            `INSERT INTO user_brands (user_id, category_id, name, is_active)
             VALUES ($1, $2, $3, true)
             ON CONFLICT (user_id, category_id, name)
             DO UPDATE SET is_active = true, updated_at = CURRENT_TIMESTAMP
             RETURNING id`,
            [userId, categoryId, name]
          );
          brandId = brandCheck.rows[0].id;

          // Find or create brand_variants entry
          const variantCheck = await client.query(
            `INSERT INTO brand_variants (brand_id, size, package_type, default_ob, current_count, invoice_price, mrp_price, selling_price, is_active)
             VALUES ($1, $2, $3, $4, 0, $5, $6, $7, true)
             ON CONFLICT (brand_id, size, package_type)
             DO UPDATE SET 
               default_ob = EXCLUDED.default_ob,
               invoice_price = EXCLUDED.invoice_price,
               mrp_price = EXCLUDED.mrp_price,
               selling_price = EXCLUDED.selling_price,
               is_active = true,
               updated_at = CURRENT_TIMESTAMP
             RETURNING id`,
            [brandId, size, packageType, defaultOb, invoicePrice, mrpPrice, sellingPrice]
          );
          const variantId = variantCheck.rows[0].id;

          // Automatically add to user_stock_brand_preferences
          await client.query(
            `INSERT INTO user_stock_brand_preferences (user_id, category_id, brand_id, sort_order)
             VALUES ($1, $2, $3, 0)
             ON CONFLICT (user_id, brand_id)
             DO UPDATE SET category_id = EXCLUDED.category_id, updated_at = CURRENT_TIMESTAMP`,
            [userId, categoryId, variantId]
          );

          importedCount++;
        }

        await client.query('COMMIT');
        res.json({ message: `Successfully imported ${importedCount} brand(s)` });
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
      const { startDate, endDate, limit } = req.query;
      const userIsAdmin = isAdmin(req.user);
      
      let query = `SELECT id, user_id, check_date, stock_data, total_categories, total_bottles, status, created_at
                   FROM stock_check_records
                   WHERE 1=1`;
      const params = [];
      let paramCount = 1;
      
      // Apply data isolation for Manager and Staff
      if (req.dataIsolation && req.dataIsolation.enforced) {
        query += ` AND user_id = $${paramCount++}`;
        params.push(req.dataIsolation.userId);
      } else if (!userIsAdmin) {
        // Non-admin users can only see their own records
        query += ` AND user_id = $${paramCount++}`;
        params.push(req.user.id);
      }

      if (startDate) {
        query += ` AND check_date >= $${paramCount++}`;
        params.push(startDate);
      }

      if (endDate) {
        query += ` AND check_date <= $${paramCount++}`;
        params.push(endDate);
      }
      
      const queryLimit = limit ? Math.min(parseInt(limit) || 2000, 2000) : 2000;
      query += ` ORDER BY check_date DESC, created_at DESC LIMIT ${queryLimit}`;
      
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

// ---------------- Draft Management Routes ----------------

// Get active draft for the current user and check date
router.get('/drafts',
  authenticate,
  requirePermission('stock_check', 'view'),
  logActivity,
  async (req, res, next) => {
    try {
      const { date } = req.query;
      let query = 'SELECT * FROM stock_check_drafts WHERE user_id = $1 AND status = $2';
      const params = [req.user.id, 'Draft'];
      
      if (date) {
        query += ' AND check_date = $3';
        params.push(date);
      }
      query += ' LIMIT 1';

      const result = await pool.query(query, params);
      if (result.rows.length === 0) {
        return res.json({ draft: null });
      }
      res.json({ draft: result.rows[0] });
    } catch (error) {
      next(error);
    }
  }
);

// Upsert stock check draft
router.post('/drafts',
  authenticate,
  requirePermission('stock_check', 'create'),
  logActivity,
  [
    body('check_date').isISO8601().withMessage('Stock check date is required'),
    body('stock_data').isObject().withMessage('Stock data is required'),
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { check_date, stock_data } = req.body;
      const { normalizedData } = prepareStockPayload(stock_data);

      const result = await pool.query(
        `INSERT INTO stock_check_drafts (user_id, check_date, stock_data, status, version)
         VALUES ($1, $2, $3, 'Draft', 1)
         ON CONFLICT (user_id, check_date) WHERE status = 'Draft'
         DO UPDATE SET 
            stock_data = EXCLUDED.stock_data,
            version = stock_check_drafts.version + 1,
            updated_at = CURRENT_TIMESTAMP
         RETURNING *`,
        [req.user.id, check_date, JSON.stringify(normalizedData)]
      );

      res.status(200).json({ draft: result.rows[0], message: 'Draft saved successfully' });
    } catch (error) {
      next(error);
    }
  }
);

// Delete stock check draft
router.delete('/drafts/:id',
  authenticate,
  requirePermission('stock_check', 'delete'),
  logActivity,
  async (req, res, next) => {
    try {
      const { id } = req.params;

      const existingResult = await pool.query(
        'SELECT user_id FROM stock_check_drafts WHERE id = $1',
        [id]
      );

      if (existingResult.rows.length === 0) {
        return res.status(404).json({ error: 'Draft not found' });
      }

      // Check permission - Staff can only delete own draft, Manager/Admin can delete any
      const record = existingResult.rows[0];
      const isStaff = req.user.role === 'staff' || (req.user.roles && req.user.roles.includes('Staff'));
      if (isStaff && record.user_id !== req.user.id) {
         return res.status(403).json({ error: 'Access denied' });
      }

      await pool.query('DELETE FROM stock_check_drafts WHERE id = $1', [id]);
      res.json({ message: 'Draft deleted successfully' });
    } catch (error) {
      next(error);
    }
  }
);

// ---------------- Final Record Routes ----------------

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

      if (status !== 'Draft' && totalCategories === 0) {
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

      // Automatically convert/delete the active draft for this date and user
      await pool.query(
        `DELETE FROM stock_check_drafts WHERE user_id = $1 AND check_date = $2 AND status = 'Draft'`,
        [req.user.id, check_date]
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
        if (status !== 'Draft' && normalizedPayload.totalCategories === 0) {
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

