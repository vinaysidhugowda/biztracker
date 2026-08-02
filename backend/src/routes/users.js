const express = require('express');
const bcrypt = require('bcryptjs');
const { body, validationResult } = require('express-validator');
const { pool } = require('../database/connection');
const { authenticate, requireAdmin, requirePermission, logActivity, isAdmin } = require('../middleware/auth');
const { SUPER_ADMIN_PHONE } = require('../config/env');

const router = express.Router();

// Get all users (admin only)
router.get('/', authenticate, requireAdmin(), logActivity, async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT id, name, phone, shop_name, shop_code, roles, shop_settings, is_active, created_at 
       FROM users 
       ORDER BY created_at DESC`
    );
    
    // Optimize: Fetch all permissions in one query instead of N+1 queries
    if (result.rows.length === 0) {
      return res.json({ users: [] });
    }
    
    const userIds = result.rows.map(u => u.id);
    const permissionsResult = await pool.query(
      `SELECT user_id, role, module, permissions 
       FROM user_role_permissions 
       WHERE user_id = ANY($1::int[])`,
      [userIds]
    );
    
    // Group permissions by user_id
    const permissionsByUser = {};
    permissionsResult.rows.forEach(row => {
      if (!permissionsByUser[row.user_id]) {
        permissionsByUser[row.user_id] = {};
      }
      if (!permissionsByUser[row.user_id][row.role]) {
        permissionsByUser[row.user_id][row.role] = {};
      }
      permissionsByUser[row.user_id][row.role][row.module] = row.permissions;
    });
    
    // Map users with their permissions
    const usersWithPermissions = result.rows.map(user => ({
      ...user,
      permissions: permissionsByUser[user.id] || {}
    }));
    
    res.json({ users: usersWithPermissions });
  } catch (error) {
    next(error);
  }
});

// Get user by ID (admin only)
router.get('/:id', authenticate, requireAdmin(), logActivity, async (req, res, next) => {
  try {
    const result = await pool.query(
      'SELECT id, name, phone, shop_name, shop_code, roles, shop_settings, is_active, created_at FROM users WHERE id = $1',
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const user = result.rows[0];
    
    // Get permissions for the user
    const permissionsResult = await pool.query(
      `SELECT role, module, permissions 
       FROM user_role_permissions 
       WHERE user_id = $1`,
      [user.id]
    );
    
    const permissions = {};
    permissionsResult.rows.forEach(row => {
      if (!permissions[row.role]) {
        permissions[row.role] = {};
      }
      permissions[row.role][row.module] = row.permissions;
    });
    
    user.permissions = permissions;

    res.json({ user });
  } catch (error) {
    next(error);
  }
});

// Get user by ID with password hash status (admin only) - for view modal
router.get('/:id/view', authenticate, requireAdmin(), logActivity, async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT id, name, phone, shop_name, shop_code, roles, shop_settings, is_active, created_at, updated_at,
              admin_password_hash, manager_password_hash, staff_password_hash
       FROM users WHERE id = $1`,
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const user = result.rows[0];
    
    // Get permissions for the user
    const permissionsResult = await pool.query(
      `SELECT role, module, permissions 
       FROM user_role_permissions 
       WHERE user_id = $1`,
      [user.id]
    );
    
    const permissions = {};
    permissionsResult.rows.forEach(row => {
      if (!permissions[row.role]) {
        permissions[row.role] = {};
      }
      permissions[row.role][row.module] = row.permissions;
    });
    
    user.permissions = permissions;
    
    // Add password status (whether password is set, but cannot show actual password as it's hashed)
    user.passwordStatus = {
      admin: !!user.admin_password_hash,
      manager: !!user.manager_password_hash,
      staff: !!user.staff_password_hash
    };
    
    // Remove actual hashes from response for security
    delete user.admin_password_hash;
    delete user.manager_password_hash;
    delete user.staff_password_hash;

    res.json({ user });
  } catch (error) {
    next(error);
  }
});

// Create user (admin only)
router.post('/',
  authenticate,
  requireAdmin(),
  logActivity,
  [
    body('name').trim().isLength({ min: 1 }).withMessage('Name is required'),
    body('phone').trim().isLength({ min: 10, max: 20 }).withMessage('Invalid phone number'),
    body('shop_name').optional().trim(),
    body('shop_code').optional().trim(),
    body('roles').isArray().withMessage('Roles must be an array'),
    body('managerPassword').optional().trim(),
    body('staffPassword').optional().trim(),
    body('permissions').optional().isObject().withMessage('Permissions must be an object'),
    body('shop_settings').optional().isObject().withMessage('Shop settings must be an object')
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { name, phone, shop_name, shop_code, roles, adminPassword, managerPassword, staffPassword, permissions, shop_settings } = req.body;

      // Validate at least one role
      if (!roles || roles.length === 0) {
        return res.status(400).json({ error: 'At least one role is required' });
      }

      // Validate that only manager or staff roles can be assigned (admin cannot create other admins via API)
      const normalizedRoles = roles.map(r => r.toLowerCase());
      if (normalizedRoles.includes('admin')) {
        return res.status(400).json({ error: 'Cannot create admin users via API. Admin users must be created directly in the database.' });
      }

      // Validate passwords based on roles
      let adminPasswordHash = null;
      let managerPasswordHash = null;
      let staffPasswordHash = null;

      if (normalizedRoles.includes('admin')) {
        if (!adminPassword || adminPassword.trim().length < 6) {
          return res.status(400).json({ error: 'Admin password is required (min 6 characters)' });
        }
        adminPasswordHash = await bcrypt.hash(adminPassword.trim(), 10);
      }

      if (normalizedRoles.includes('manager')) {
        if (!managerPassword || managerPassword.trim().length < 6) {
          return res.status(400).json({ error: 'Manager password is required (min 6 characters)' });
        }
        managerPasswordHash = await bcrypt.hash(managerPassword.trim(), 10);
      }

      if (normalizedRoles.includes('staff')) {
        if (!staffPassword || staffPassword.trim().length < 6) {
          return res.status(400).json({ error: 'Staff password is required (min 6 characters)' });
        }
        staffPasswordHash = await bcrypt.hash(staffPassword.trim(), 10);
      }

      // Validate phone number format (numeric only, 10-20 digits)
      const phoneRegex = /^[0-9]{10,20}$/;
      if (!phoneRegex.test(phone.trim())) {
        return res.status(400).json({ error: 'Phone number must contain only digits and be between 10-20 characters' });
      }

      // Check if phone already exists
      const existingUser = await pool.query('SELECT id FROM users WHERE phone = $1', [phone.trim()]);
      if (existingUser.rows.length > 0) {
        return res.status(400).json({ error: 'Phone number already exists' });
      }

      // Insert user
      const result = await pool.query(
        `INSERT INTO users (name, phone, shop_name, shop_code, roles, admin_password_hash, manager_password_hash, staff_password_hash, shop_settings)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id, name, phone, shop_name, shop_code, roles, shop_settings, is_active, created_at`,
        [name, phone, shop_name || null, shop_code || null, roles, adminPasswordHash, managerPasswordHash, staffPasswordHash, shop_settings ? JSON.stringify(shop_settings) : null]
      );

      const newUser = result.rows[0];

      // Determine permitInvoiceDetails flag from shop_settings
      const permitInvoiceDetails = shop_settings && shop_settings.permitInvoiceDetails === true;

      // Save permissions if provided
      if (permissions && typeof permissions === 'object') {
        const modules = ['daily_business', 'stock_check', 'liter_statement'];
        
        for (const role of normalizedRoles) {
          if (role === 'manager' || role === 'staff') {
            const rolePermissions = permissions[role] || {};
            
            for (const module of modules) {
              // Check if permissions are explicitly provided for this module
              const modulePermissions = rolePermissions[module];
              
              // If permissions are explicitly provided (even if empty array), use them
              // Otherwise, use defaults
              let finalPermissions;
              if (modulePermissions !== undefined && Array.isArray(modulePermissions)) {
                finalPermissions = [...modulePermissions];
              } else {
                // Use defaults if not provided
                if (role === 'manager') {
                  if (module === 'stock_check') {
                    finalPermissions = ['create', 'edit', 'view', 'delete', 'import'];
                  } else if (module === 'liter_statement') {
                    finalPermissions = ['create', 'edit', 'view', 'delete'];
                  } else {
                    finalPermissions = ['create', 'edit', 'view', 'delete'];
                  }
                } else if (role === 'staff') {
                  finalPermissions = ['create', 'view'];
                } else {
                  finalPermissions = [];
                }
              }

              // Apply permitInvoiceDetails from shop_settings (overrides permissions object)
              if (module === 'liter_statement') {
                finalPermissions = finalPermissions.filter(p => p !== 'permit_invoice_details');
                if (permitInvoiceDetails) {
                  finalPermissions.push('permit_invoice_details');
                }
              }
              
              await pool.query(
                `INSERT INTO user_role_permissions (user_id, role, module, permissions)
                 VALUES ($1, $2, $3, $4)
                 ON CONFLICT (user_id, role, module) DO UPDATE
                 SET permissions = $4, updated_at = CURRENT_TIMESTAMP`,
                [newUser.id, role, module, finalPermissions]
              );
            }
          }
        }
      } else {
        // Apply default permissions if not provided
        for (const role of normalizedRoles) {
          if (role === 'manager' || role === 'staff') {
            const modules = ['daily_business', 'stock_check', 'liter_statement'];
            for (const module of modules) {
              let defaultPermissions;
              if (role === 'manager') {
                if (module === 'stock_check') {
                  defaultPermissions = ['create', 'edit', 'view', 'delete', 'import'];
                } else if (module === 'liter_statement') {
                  defaultPermissions = ['create', 'edit', 'view', 'delete'];
                } else {
                  defaultPermissions = ['create', 'edit', 'view', 'delete'];
                }
              } else if (role === 'staff') {
                defaultPermissions = ['create', 'view'];
              } else {
                defaultPermissions = [];
              }

              // Apply permitInvoiceDetails from shop_settings
              if (module === 'liter_statement' && permitInvoiceDetails) {
                defaultPermissions.push('permit_invoice_details');
              }
              
              await pool.query(
                `INSERT INTO user_role_permissions (user_id, role, module, permissions)
                 VALUES ($1, $2, $3, $4)
                 ON CONFLICT (user_id, role, module) DO UPDATE
                 SET permissions = $4, updated_at = CURRENT_TIMESTAMP`,
                [newUser.id, role, module, defaultPermissions]
              );
            }
          }
        }
      }

      // Fetch user with permissions
      const permissionsResult = await pool.query(
        `SELECT role, module, permissions 
         FROM user_role_permissions 
         WHERE user_id = $1`,
        [newUser.id]
      );
      
      const userPermissions = {};
      permissionsResult.rows.forEach(row => {
        if (!userPermissions[row.role]) {
          userPermissions[row.role] = {};
        }
        userPermissions[row.role][row.module] = row.permissions;
      });
      
      newUser.permissions = userPermissions;

      res.status(201).json({ user: newUser, message: 'User created successfully' });
    } catch (error) {
      next(error);
    }
  }
);

// Update user (admin only)
router.put('/:id',
  authenticate,
  requireAdmin(),
  logActivity,
  [
    body('name').optional().trim().isLength({ min: 1 }),
    body('phone').optional().trim().isLength({ min: 10, max: 20 }),
    body('shop_name').optional().trim(),
    body('shop_code').optional().trim(),
    body('roles').optional().isArray(),
    body('adminPassword').optional().trim(),
    body('managerPassword').optional().trim(),
    body('staffPassword').optional().trim(),
    body('is_active').optional().isBoolean(),
    body('permissions').optional().isObject().withMessage('Permissions must be an object'),
    body('shop_settings').optional().isObject().withMessage('Shop settings must be an object')
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { id } = req.params;
      const { name, phone, shop_name, shop_code, roles, adminPassword, managerPassword, staffPassword, is_active, permissions, shop_settings } = req.body;

      // Check if user exists
      const existingUser = await pool.query('SELECT * FROM users WHERE id = $1', [id]);
      if (existingUser.rows.length === 0) {
        return res.status(404).json({ error: 'User not found' });
      }

      const user = existingUser.rows[0];
      const updates = [];
      const values = [];
      let paramCount = 1;

      if (name !== undefined) {
        updates.push(`name = $${paramCount++}`);
        values.push(name);
      }
      if (phone !== undefined) {
        // Validate phone number format (numeric only, 10-20 digits)
        const phoneRegex = /^[0-9]{10,20}$/;
        if (!phoneRegex.test(phone.trim())) {
          return res.status(400).json({ error: 'Phone number must contain only digits and be between 10-20 characters' });
        }
        
        // Check if phone is already taken by another user
        const phoneCheck = await pool.query('SELECT id FROM users WHERE phone = $1 AND id != $2', [phone.trim(), id]);
        if (phoneCheck.rows.length > 0) {
          return res.status(400).json({ error: 'Phone number already exists' });
        }
        updates.push(`phone = $${paramCount++}`);
        values.push(phone.trim());
      }
      if (shop_name !== undefined) {
        updates.push(`shop_name = $${paramCount++}`);
        values.push(shop_name || null);
      }
      if (shop_code !== undefined) {
        updates.push(`shop_code = $${paramCount++}`);
        values.push(shop_code || null);
      }
      if (roles !== undefined) {
        // Validate that admin role cannot be assigned via API
        const normalizedRoles = roles.map(r => r.toLowerCase());
        if (normalizedRoles.includes('admin')) {
          return res.status(400).json({ error: 'Cannot assign admin role via API. Admin role must be assigned directly in the database.' });
        }
        
        // Validate at least one role
        if (!roles || roles.length === 0) {
          return res.status(400).json({ error: 'At least one role is required' });
        }
        
        updates.push(`roles = $${paramCount++}`);
        values.push(roles);
      }
      if (is_active !== undefined) {
        updates.push(`is_active = $${paramCount++}`);
        values.push(is_active);
      }
      if (shop_settings !== undefined) {
        updates.push(`shop_settings = $${paramCount++}`);
        values.push(shop_settings !== null ? JSON.stringify(shop_settings) : null);
      }

      // Handle password updates - only update if password is provided and not empty
      if (adminPassword !== undefined && adminPassword !== null && adminPassword !== '') {
        if (adminPassword.length < 6) {
          return res.status(400).json({ error: 'Admin password must be at least 6 characters' });
        }
        updates.push(`admin_password_hash = $${paramCount++}`);
        values.push(await bcrypt.hash(adminPassword, 10));
      }

      if (managerPassword !== undefined && managerPassword !== null && managerPassword !== '') {
        if (managerPassword.length < 6) {
          return res.status(400).json({ error: 'Manager password must be at least 6 characters' });
        }
        updates.push(`manager_password_hash = $${paramCount++}`);
        values.push(await bcrypt.hash(managerPassword, 10));
      }

      if (staffPassword !== undefined && staffPassword !== null && staffPassword !== '') {
        if (staffPassword.length < 6) {
          return res.status(400).json({ error: 'Staff password must be at least 6 characters' });
        }
        updates.push(`staff_password_hash = $${paramCount++}`);
        values.push(await bcrypt.hash(staffPassword, 10));
      }

      if (updates.length === 0) {
        return res.status(400).json({ error: 'No fields to update' });
      }

      updates.push(`updated_at = CURRENT_TIMESTAMP`);
      values.push(id);

      const result = await pool.query(
        `UPDATE users SET ${updates.join(', ')} WHERE id = $${paramCount}
         RETURNING id, name, phone, shop_name, shop_code, roles, shop_settings, is_active, created_at, updated_at`,
        values
      );

      const updatedUser = result.rows[0];

      // Update permissions if provided
      if (permissions && typeof permissions === 'object') {
        const modules = ['daily_business', 'stock_check', 'liter_statement'];
        
        // Get final roles after update (use updated roles if provided, otherwise use existing)
        const finalRoles = roles ? roles.map(r => r.toLowerCase()) : 
          (updatedUser.roles ? updatedUser.roles.map(r => r.toLowerCase()) : []);

        // Determine permitInvoiceDetails from the (possibly updated) shop_settings
        // If shop_settings was not sent in this request, fetch the current value from DB
        let resolvedShopSettings = shop_settings;
        if (resolvedShopSettings === undefined) {
          const ssResult = await pool.query('SELECT shop_settings FROM users WHERE id = $1', [id]);
          resolvedShopSettings = ssResult.rows[0]?.shop_settings || null;
        }
        const permitInvoiceDetailsUpdate = resolvedShopSettings && resolvedShopSettings.permitInvoiceDetails === true;
        
        // Process permissions for all roles in the permissions object
        const rolesToProcess = Object.keys(permissions).filter(r => r === 'manager' || r === 'staff');
        
        for (const role of rolesToProcess) {
          const rolePermissions = permissions[role] || {};
          
          for (const module of modules) {
            const modulePermissions = rolePermissions[module];
            
            // If permissions are explicitly provided (even if empty array), update them
            if (modulePermissions !== undefined && Array.isArray(modulePermissions)) {
              // If role is being removed from user, delete its permissions
              if (!finalRoles.includes(role)) {
                await pool.query(
                  `DELETE FROM user_role_permissions WHERE user_id = $1 AND role = $2 AND module = $3`,
                  [id, role, module]
                );
              } else {
                // Override permit_invoice_details based on shop_settings
                let finalPerms = [...modulePermissions];
                if (module === 'liter_statement') {
                  finalPerms = finalPerms.filter(p => p !== 'permit_invoice_details');
                  if (permitInvoiceDetailsUpdate) {
                    finalPerms.push('permit_invoice_details');
                  }
                }
                await pool.query(
                  `INSERT INTO user_role_permissions (user_id, role, module, permissions)
                   VALUES ($1, $2, $3, $4)
                   ON CONFLICT (user_id, role, module) DO UPDATE
                   SET permissions = $4, updated_at = CURRENT_TIMESTAMP`,
                  [id, role, module, finalPerms]
                );
              }
            }
          }
        }
        
        // Clean up permissions for roles that are no longer assigned to the user
        if (roles !== undefined) {
          const removedRoles = ['manager', 'staff'].filter(r => !finalRoles.includes(r));
          for (const removedRole of removedRoles) {
            await pool.query(
              `DELETE FROM user_role_permissions WHERE user_id = $1 AND role = $2`,
              [id, removedRole]
            );
          }
        }
      } else if (shop_settings !== undefined) {
        // shop_settings changed but no explicit permissions object — update permit_invoice_details
        // for all current roles based on the new shop_settings value
        const permitInvoiceDetailsUpdate = shop_settings && shop_settings.permitInvoiceDetails === true;
        const finalRoles = roles ? roles.map(r => r.toLowerCase()) :
          (updatedUser.roles ? updatedUser.roles.map(r => r.toLowerCase()) : []);
        for (const role of ['manager', 'staff']) {
          if (!finalRoles.includes(role)) continue;
          const permResult = await pool.query(
            `SELECT permissions FROM user_role_permissions WHERE user_id = $1 AND role = $2 AND module = 'liter_statement'`,
            [id, role]
          );
          if (permResult.rows.length > 0) {
            let perms = permResult.rows[0].permissions || [];
            perms = perms.filter(p => p !== 'permit_invoice_details');
            if (permitInvoiceDetailsUpdate) perms.push('permit_invoice_details');
            await pool.query(
              `UPDATE user_role_permissions SET permissions = $1, updated_at = CURRENT_TIMESTAMP
               WHERE user_id = $2 AND role = $3 AND module = 'liter_statement'`,
              [perms, id, role]
            );
          }
        }
      }

      // Fetch user with permissions
      const permissionsResult = await pool.query(
        `SELECT role, module, permissions 
         FROM user_role_permissions 
         WHERE user_id = $1`,
        [id]
      );
      
      const userPermissions = {};
      permissionsResult.rows.forEach(row => {
        if (!userPermissions[row.role]) {
          userPermissions[row.role] = {};
        }
        userPermissions[row.role][row.module] = row.permissions;
      });
      
      updatedUser.permissions = userPermissions;

      res.json({ user: updatedUser, message: 'User updated successfully' });
    } catch (error) {
      next(error);
    }
  }
);

// Delete user (admin only)
router.delete('/:id', authenticate, requireAdmin(), logActivity, async (req, res, next) => {
  try {
    const { id } = req.params;

    // Prevent deleting yourself
    if (parseInt(id) === req.user.id) {
      return res.status(400).json({ error: 'Cannot delete your own account' });
    }

    // Get user details before deletion to check if they are admin
    const userResult = await pool.query(
      'SELECT id, phone, roles FROM users WHERE id = $1',
      [id]
    );

    if (userResult.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const userToDelete = userResult.rows[0];

    // STRICTLY PREVENT DELETING ADMIN USERS
    // Check if user has admin role
    const userRoles = Array.isArray(userToDelete.roles) ? userToDelete.roles : [];
    const isAdminUser = userRoles.some(role => role.toLowerCase() === 'admin');

    if (isAdminUser) {
      return res.status(403).json({ 
        error: 'Cannot delete admin users. Admin users are protected and cannot be deleted.' 
      });
    }

    // Additional protection: never allow deleting the super admin account
    if (userToDelete.phone === SUPER_ADMIN_PHONE) {
      return res.status(403).json({ 
        error: 'Cannot delete the super admin user. This account is protected.' 
      });
    }

    // Proceed with deletion only if user is not admin
    const result = await pool.query('DELETE FROM users WHERE id = $1 RETURNING id', [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json({ message: 'User deleted successfully' });
  } catch (error) {
    next(error);
  }
});

module.exports = router;

