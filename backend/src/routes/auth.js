const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { body, validationResult } = require('express-validator');
const { pool } = require('../database/connection');
const redisClient = require('../database/redis');
const { safeSetEx, safeDel } = require('../database/redis');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

// Security: JWT_SECRET must be set in production
const isProduction = process.env.NODE_ENV === 'production';
const JWT_SECRET = process.env.JWT_SECRET;

if (isProduction && !JWT_SECRET) {
  console.error('❌ CRITICAL SECURITY ERROR: JWT_SECRET is not set in production environment!');
  console.error('❌ Server cannot start without a secure JWT_SECRET.');
  process.exit(1);
}

if (!JWT_SECRET) {
  console.warn('⚠️  WARNING: JWT_SECRET is not set. Using fallback for development only.');
  console.warn('⚠️  This fallback should NEVER be used in production!');
}

const JWT_SECRET_FINAL = JWT_SECRET || 'your_jwt_secret_change_in_production';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

// Helper function to get permissions for a role from database
async function getRolePermissions(roleName) {
  try {
    // Get role ID
    const roleResult = await pool.query(
      'SELECT id FROM roles WHERE name = $1',
      [roleName]
    );

    if (roleResult.rows.length === 0) {
      return { permissionsByModule: {}, permissionsList: [] };
    }

    const roleId = roleResult.rows[0].id;

    // Get all permissions for this role grouped by module
    const permissionsResult = await pool.query(
      `SELECT p.name, p.module
       FROM permissions p
       INNER JOIN role_permissions rp ON p.id = rp.permission_id
       WHERE rp.role_id = $1
       ORDER BY p.module, p.name`,
      [roleId]
    );

    // Group permissions by module
    const permissionsByModule = {};
    const permissionsList = [];

    permissionsResult.rows.forEach(perm => {
      if (!permissionsByModule[perm.module]) {
        permissionsByModule[perm.module] = [];
      }
      permissionsByModule[perm.module].push(perm.name);
      permissionsList.push(`${perm.module}:${perm.name}`);
    });

    return { permissionsByModule, permissionsList };
  } catch (error) {
    console.error('Error fetching role permissions:', error);
    return { permissionsByModule: {}, permissionsList: [] };
  }
}

// Helper function to get user-specific permissions from user_role_permissions table
async function getUserSpecificPermissions(userId, roleName) {
  try {
    const normalizedRole = roleName.toLowerCase();
    
    // Only manager and staff have user-specific permissions
    if (normalizedRole !== 'manager' && normalizedRole !== 'staff') {
      return { permissionsByModule: {}, permissionsList: [] };
    }

    // Get user-specific permissions for this role
    const userPermissionsResult = await pool.query(
      `SELECT module, permissions 
       FROM user_role_permissions 
       WHERE user_id = $1 AND role = $2`,
      [userId, normalizedRole]
    );

    // Group permissions by module
    const permissionsByModule = {};
    const permissionsList = [];

    userPermissionsResult.rows.forEach(row => {
      const module = row.module;
      const permissions = Array.isArray(row.permissions) ? row.permissions : [];
      
      // Store permissions even if empty (empty means no permissions for this module)
      // If we have a row for this module, we'll use it (either with permissions or empty)
      permissionsByModule[module] = permissions;
      permissions.forEach(perm => {
        permissionsList.push(`${module}:${perm}`);
      });
    });

    return { permissionsByModule, permissionsList };
  } catch (error) {
    console.error('Error fetching user-specific permissions:', error);
    return { permissionsByModule: {}, permissionsList: [] };
  }
}

// Helper function to merge role permissions with user-specific permissions
// User-specific permissions override role permissions
// If user_role_permissions has an entry for a module, use ONLY those permissions (even if empty)
// If user_role_permissions doesn't have an entry, use role permissions
function mergePermissions(rolePermissions, userPermissions) {
  // Start with role permissions as default
  const mergedPermissionsByModule = { ...rolePermissions.permissionsByModule };
  
  // Build permissions list from role permissions
  const mergedPermissionsList = [...rolePermissions.permissionsList];

  // Override with user-specific permissions if they exist
  // If user_role_permissions has ANY entry for a module (even empty array), use ONLY that
  Object.keys(userPermissions.permissionsByModule).forEach(module => {
    const userPerms = userPermissions.permissionsByModule[module];
    
    // User-specific permissions completely override role permissions for this module
    mergedPermissionsByModule[module] = userPerms || [];
    
    // Update permissionsList - remove old role permissions for this module
    const modulePrefix = `${module}:`;
    const filteredList = mergedPermissionsList.filter(p => !p.startsWith(modulePrefix));
    
    // Add user-specific permissions for this module
    if (userPerms && userPerms.length > 0) {
      userPerms.forEach(perm => {
        filteredList.push(`${module}:${perm}`);
      });
    }
    
    // Update the list
    mergedPermissionsList.length = 0;
    mergedPermissionsList.push(...filteredList);
  });

  return {
    permissionsByModule: mergedPermissionsByModule,
    permissionsList: mergedPermissionsList
  };
}

// Login
router.post('/login',
  [
    body('phone').trim().isLength({ min: 10, max: 20 }).withMessage('Invalid phone number'),
    body('password').trim().isLength({ min: 1 }).withMessage('Password is required'),
    body('selected_role').trim().isIn(['Admin', 'Manager', 'Staff']).withMessage('Selected role must be Admin, Manager, or Staff')
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { phone, password, selected_role } = req.body;

      // Super Admin Security Check: Restrict Admin role to specific phone number
      const SUPER_ADMIN_PHONE = '9845557639';
      if (selected_role === 'Admin' && phone !== SUPER_ADMIN_PHONE) {
        return res.status(403).json({ error: 'Unauthorized Admin Access' });
      }

      // Find user by phone (single query)
      const userResult = await pool.query(
        'SELECT id, name, phone, shop_name, roles, admin_password_hash, manager_password_hash, staff_password_hash, is_active FROM users WHERE phone = $1',
        [phone]
      );

      if (userResult.rows.length === 0) {
        return res.status(401).json({ error: 'Invalid phone number or password' });
      }

      const user = userResult.rows[0];

      if (!user.is_active) {
        return res.status(401).json({ error: 'Account is inactive' });
      }

      // Dynamic password check based on selected_role
      let passwordMatch = false;
      let passwordHash = null;
      let currentRole = null;

      if (selected_role === 'Admin') {
        passwordHash = user.admin_password_hash;
        currentRole = 'Admin';
      } else if (selected_role === 'Manager') {
        passwordHash = user.manager_password_hash;
        currentRole = 'Manager';
      } else if (selected_role === 'Staff') {
        passwordHash = user.staff_password_hash;
        currentRole = 'Staff';
      }

      if (!passwordHash) {
        return res.status(401).json({ error: `No ${selected_role} password found for this user` });
      }

      // Check password against the dynamically selected hash
      passwordMatch = await bcrypt.compare(password, passwordHash);

      if (!passwordMatch) {
        return res.status(401).json({ error: 'Invalid phone number or password' });
      }

      // Get role-specific permissions from database
      const rolePermissions = await getRolePermissions(currentRole);
      
      // Get user-specific permissions from user_role_permissions table
      const userPermissions = await getUserSpecificPermissions(user.id, currentRole);
      
      // Merge permissions: user-specific permissions override role permissions
      const { permissionsByModule, permissionsList } = mergePermissions(rolePermissions, userPermissions);
      
      const userRoles = Array.isArray(user.roles) ? user.roles : [];
      const isAdmin = currentRole === 'Admin';
      const isManager = currentRole === 'Manager';
      const isStaff = currentRole === 'Staff';

      // Generate JWT token with role and permissions
      const tokenPayload = {
        userId: user.id,
        phone: user.phone,
        currentRole: currentRole,
        permissions: permissionsList,
        permissionsByModule: permissionsByModule,
        isAdmin: isAdmin,
        isManager: isManager,
        isStaff: isStaff
      };

      const token = jwt.sign(tokenPayload, JWT_SECRET_FINAL, { expiresIn: JWT_EXPIRES_IN });

      // Store session in Redis (optional - app works without Redis)
      await safeSetEx(`session:${user.id}`, 7 * 24 * 60 * 60, token);

      // Log activity
      await pool.query(
        'INSERT INTO activity_logs (user_id, action, module, details, ip_address, user_agent) VALUES ($1, $2, $3, $4, $5, $6)',
        [
          user.id,
          'LOGIN',
          'auth',
          JSON.stringify({ phone, loginType: currentRole.toLowerCase() }),
          req.ip || req.connection.remoteAddress,
          req.get('user-agent')
        ]
      );

      res.json({
        message: 'Login successful',
        token,
        user: {
          id: user.id,
          name: user.name,
          phone: user.phone,
          shop_name: user.shop_name,
          roles: user.roles,
          currentRole: currentRole,
          permissions: permissionsList,
          permissionsByModule: permissionsByModule,
          isAdmin: isAdmin,
          isManager: isManager,
          isStaff: isStaff
        }
      });
    } catch (error) {
      next(error);
    }
  }
);

// Change password for the currently authenticated role
router.post('/change-password',
  authenticate,
  [
    body('currentPassword').trim().notEmpty().withMessage('Current password is required'),
    body('newPassword').trim().isLength({ min: 6 }).withMessage('New password must be at least 6 characters'),
    body('confirmPassword').trim().custom((value, { req }) => value === req.body.newPassword).withMessage('Confirm password must match new password')
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { currentPassword, newPassword } = req.body;
      const currentRole = req.user?.currentRole;

      if (!currentRole) {
        return res.status(400).json({ error: 'Current role information missing. Please log in again.' });
      }

      const roleColumnMap = {
        Admin: 'admin_password_hash',
        Manager: 'manager_password_hash',
        Staff: 'staff_password_hash'
      };

      const passwordColumn = roleColumnMap[currentRole];

      if (!passwordColumn) {
        return res.status(400).json({ error: 'Unsupported role for password change' });
      }

      // Validate column name to prevent SQL injection (whitelist check)
      const allowedColumns = ['admin_password_hash', 'manager_password_hash', 'staff_password_hash'];
      if (!allowedColumns.includes(passwordColumn)) {
        return res.status(400).json({ error: 'Invalid password column specified' });
      }

      let userResult;
      try {
        userResult = await pool.query(
          `SELECT ${passwordColumn} FROM users WHERE id = $1`,
          [req.user.id]
        );
      } catch (dbError) {
        // Handle database column errors
        if (dbError.message && dbError.message.includes('does not exist')) {
          console.error('Database schema error:', dbError.message);
          return res.status(500).json({ 
            error: 'Database configuration error. Please contact administrator.',
            details: 'Password column not found in database. Database may need to be migrated.'
          });
        }
        throw dbError; // Re-throw if it's a different error
      }

      if (userResult.rows.length === 0) {
        return res.status(404).json({ error: 'User not found' });
      }

      const storedHash = userResult.rows[0][passwordColumn];

      if (!storedHash) {
        return res.status(400).json({ error: `${currentRole} password not configured for this account` });
      }

      const isMatch = await bcrypt.compare(currentPassword, storedHash);
      if (!isMatch) {
        return res.status(401).json({ error: 'Current password is incorrect' });
      }

      if (currentPassword === newPassword) {
        return res.status(400).json({ error: 'New password must be different from current password' });
      }

      const newHash = await bcrypt.hash(newPassword, 10);

      try {
        await pool.query(
          `UPDATE users SET ${passwordColumn} = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
          [newHash, req.user.id]
        );
      } catch (dbError) {
        // Handle database column errors during update
        if (dbError.message && dbError.message.includes('does not exist')) {
          console.error('Database schema error during update:', dbError.message);
          return res.status(500).json({ 
            error: 'Database configuration error. Please contact administrator.',
            details: 'Password column not found in database. Database may need to be migrated.'
          });
        }
        throw dbError; // Re-throw if it's a different error
      }

      const token = req.headers.authorization?.split(' ')[1] || req.cookies?.token;
      if (token) {
        const decoded = jwt.decode(token);
        if (decoded?.exp) {
          const ttl = decoded.exp - Math.floor(Date.now() / 1000);
          if (ttl > 0) {
            await safeSetEx(`blacklist:${token}`, ttl, '1');
          }
        }
      }

      await safeDel(`session:${req.user.id}`);

      await pool.query(
        'INSERT INTO activity_logs (user_id, action, module, details, ip_address, user_agent) VALUES ($1, $2, $3, $4, $5, $6)',
        [
          req.user.id,
          'CHANGE_PASSWORD',
          'auth',
          JSON.stringify({ role: currentRole }),
          req.ip || req.connection?.remoteAddress,
          req.get('user-agent')
        ]
      );

      res.json({ message: 'Password updated successfully. Please log in again.' });
    } catch (error) {
      next(error);
    }
  }
);

// Logout
router.post('/logout', authenticate, async (req, res, next) => {
  try {
    const token = req.headers.authorization?.split(' ')[1] || req.cookies?.token;
    
    if (token) {
      // Blacklist token in Redis (optional)
      const decoded = jwt.decode(token);
      if (decoded && decoded.exp) {
        const ttl = decoded.exp - Math.floor(Date.now() / 1000);
        if (ttl > 0) {
          await safeSetEx(`blacklist:${token}`, ttl, '1');
        }
      }
      
      // Remove session (optional)
      await safeDel(`session:${req.user.id}`);
    }

    // Log activity
    await pool.query(
      'INSERT INTO activity_logs (user_id, action, module, details, ip_address, user_agent) VALUES ($1, $2, $3, $4, $5, $6)',
      [
        req.user.id,
        'LOGOUT',
        'auth',
        JSON.stringify({}),
        req.ip || req.connection.remoteAddress,
        req.get('user-agent')
      ]
    );

    res.json({ message: 'Logout successful' });
  } catch (error) {
    next(error);
  }
});

// Get current user
router.get('/me', authenticate, async (req, res, next) => {
  try {
    const userRoles = Array.isArray(req.user.roles) ? req.user.roles : [];
    const currentRole = req.user.currentRole || null;
    
    // Fetch fresh permissions from database based on currentRole
    let permissionsByModule = {};
    let permissionsList = [];
    
    if (currentRole) {
      // Get role permissions
      const rolePermissions = await getRolePermissions(currentRole);
      
      // Get user-specific permissions
      const userPermissions = await getUserSpecificPermissions(req.user.id, currentRole);
      
      // Merge: user-specific permissions override role permissions
      const merged = mergePermissions(rolePermissions, userPermissions);
      permissionsByModule = merged.permissionsByModule;
      permissionsList = merged.permissionsList;
    } else if (req.user.permissionsByModule) {
      // Fallback to token permissions if currentRole not available
      permissionsByModule = req.user.permissionsByModule;
      permissionsList = req.user.permissions || [];
    }
    
    const isAdmin = req.user.isAdmin || userRoles.some(r => r.toLowerCase() === 'admin');
    const isManager = req.user.isManager || userRoles.some(r => r.toLowerCase() === 'manager');
    const isStaff = req.user.isStaff || userRoles.some(r => r.toLowerCase() === 'staff');
    
    res.json({
      user: {
        id: req.user.id,
        name: req.user.name,
        phone: req.user.phone,
        shop_name: req.user.shop_name,
        roles: req.user.roles,
        currentRole: currentRole,
        permissions: permissionsList,
        permissionsByModule: permissionsByModule,
        isAdmin: isAdmin,
        isManager: isManager,
        isStaff: isStaff
      }
    });
  } catch (error) {
    next(error);
  }
});

// Refresh token
router.post('/refresh', authenticate, async (req, res, next) => {
  try {
    const newToken = jwt.sign(
      { userId: req.user.id, phone: req.user.phone },
      JWT_SECRET_FINAL,
      { expiresIn: JWT_EXPIRES_IN }
    );

    await safeSetEx(`session:${req.user.id}`, 7 * 24 * 60 * 60, newToken);

    res.json({ token: newToken });
  } catch (error) {
    next(error);
  }
});

module.exports = router;

