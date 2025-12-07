const jwt = require('jsonwebtoken');
const redisClient = require('../database/redis');
const { safeGet } = require('../database/redis');
const { pool } = require('../database/connection');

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

// Verify JWT token
const authenticate = async (req, res, next) => {
  try {
    const token = req.headers.authorization?.split(' ')[1] || req.cookies?.token;

    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    // Check if token is blacklisted (logged out) - Redis is optional
    const isBlacklisted = await safeGet(`blacklist:${token}`);
    if (isBlacklisted) {
      return res.status(401).json({ error: 'Token invalid' });
    }

    // Verify token
    const decoded = jwt.verify(token, JWT_SECRET_FINAL);
    
    // Get user from database
    const userResult = await pool.query(
      'SELECT id, name, phone, shop_name, roles, is_active FROM users WHERE id = $1',
      [decoded.userId]
    );

    if (userResult.rows.length === 0 || !userResult.rows[0].is_active) {
      return res.status(401).json({ error: 'User not found or inactive' });
    }

    // Attach user info from database along with role info from token
    req.user = {
      ...userResult.rows[0],
      currentRole: decoded.currentRole || null,
      permissions: decoded.permissions || [],
      permissionsByModule: decoded.permissionsByModule || {},
      isAdmin: decoded.isAdmin || false,
      isManager: decoded.isManager || false,
      isStaff: decoded.isStaff || false
    };
    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({ error: 'Invalid token' });
    }
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Token expired' });
    }
    next(error);
  }
};

// Check if user has specific role
const requireRole = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const userRoles = Array.isArray(req.user.roles) ? req.user.roles : [];
    const hasRole = roles.some(role => userRoles.includes(role.toLowerCase()));

    if (!hasRole) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }

    next();
  };
};

// Check if user is admin
const requireAdmin = () => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const userRoles = Array.isArray(req.user.roles) ? req.user.roles : [];
    const isAdmin = userRoles.some(role => role.toLowerCase() === 'admin');

    if (!isAdmin) {
      return res.status(403).json({ error: 'Admin access required' });
    }

    next();
  };
};

// Helper function to check if user is admin
const isAdmin = (user) => {
  if (!user) return false;
  // Check from currentRole first (from token), then fallback to roles array
  if (user.currentRole === 'Admin' || user.isAdmin) return true;
  const userRoles = Array.isArray(user.roles) ? user.roles : [];
  return userRoles.some(role => role.toLowerCase() === 'admin');
};

// Middleware to enforce Staff restrictions (block PUT/DELETE methods unless user has specific permissions)
const enforceStaffRestrictions = async (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  // Check if user is Staff
  const isStaff = req.user.currentRole === 'Staff' || req.user.isStaff || 
                  (Array.isArray(req.user.roles) && req.user.roles.some(r => r.toLowerCase() === 'staff'));

  if (isStaff) {
    // Block PUT and DELETE methods for Staff UNLESS they have specific permissions
    if (req.method === 'PUT' || req.method === 'PATCH' || req.method === 'DELETE') {
      // Check if user has specific permissions for this operation
      // Determine module from route path or baseUrl
      let module = null;
      const fullPath = req.originalUrl || req.url || req.path || '';
      const baseUrl = req.baseUrl || '';
      const combinedPath = (baseUrl + fullPath).toLowerCase();
      
      if (combinedPath.includes('daily-business') || combinedPath.includes('daily_business')) {
        module = 'daily_business';
      } else if (combinedPath.includes('/api/stock') || combinedPath.includes('stock-check') || combinedPath.includes('stock_check')) {
        module = 'stock_check';
      } else if (combinedPath.includes('liter-statement') || combinedPath.includes('liter_statement') || combinedPath.includes('liter-statements')) {
        module = 'liter_statement';
      }

      if (module) {
        // Check if user has permission from token
        if (req.user.permissionsByModule && req.user.permissionsByModule[module]) {
          const requiredPermission = req.method === 'DELETE' ? 'delete' : 'edit';
          if (req.user.permissionsByModule[module].includes(requiredPermission)) {
            // User has permission, allow the operation
            return next();
          }
        }

        // Check user_role_permissions from database
        try {
          const userPermissionResult = await pool.query(
            `SELECT permissions 
             FROM user_role_permissions 
             WHERE user_id = $1 AND role = 'staff' AND module = $2`,
            [req.user.id, module]
          );

          if (userPermissionResult.rows.length > 0) {
            const userPermissions = userPermissionResult.rows[0].permissions || [];
            const requiredPermission = req.method === 'DELETE' ? 'delete' : 'edit';
            if (Array.isArray(userPermissions) && userPermissions.includes(requiredPermission)) {
              // Update req.user with fresh permissions
              if (!req.user.permissionsByModule) {
                req.user.permissionsByModule = {};
              }
              if (!req.user.permissionsByModule[module]) {
                req.user.permissionsByModule[module] = [];
              }
              if (!req.user.permissionsByModule[module].includes(requiredPermission)) {
                req.user.permissionsByModule[module].push(requiredPermission);
              }
              // User has permission, allow the operation
              return next();
            }
          }
        } catch (error) {
          console.error('Error checking user permissions:', error);
        }
      }

      // No permission found, block the operation
      return res.status(403).json({ 
        error: 'Access denied: Staff role can only create and view records. Edit and delete operations require specific permissions.' 
      });
    }
  }

  next();
};

// Middleware to enforce data isolation for Manager and Staff
// This ensures they only see their own data in GET requests
const enforceDataIsolation = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  // Admin bypasses data isolation
  const userIsAdmin = isAdmin(req.user);
  if (userIsAdmin) {
    return next();
  }

  // For Manager and Staff, add user_id filter for GET requests
  if (req.method === 'GET') {
    const currentRole = req.user.currentRole;
    const isManager = currentRole === 'Manager' || req.user.isManager ||
                      (Array.isArray(req.user.roles) && req.user.roles.some(r => r.toLowerCase() === 'manager'));
    const userIsStaff = currentRole === 'Staff' || req.user.isStaff ||
                        (Array.isArray(req.user.roles) && req.user.roles.some(r => r.toLowerCase() === 'staff'));

    // Apply data isolation for Manager and Staff
    if (isManager || userIsStaff) {
      // Store user_id for use in route handlers
      req.dataIsolation = {
        userId: req.user.id,
        enforced: true
      };
    }
  }

  next();
};

// Check permission for specific module
const requirePermission = (module, permission) => {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      // Admin always has all permissions
      if (req.user.isAdmin || req.user.currentRole === 'Admin') {
        return next();
      }

      // Check permissions from token first (faster)
      if (req.user.permissionsByModule && req.user.permissionsByModule[module]) {
        if (req.user.permissionsByModule[module].includes(permission)) {
          return next();
        }
      }

      // Fallback: Check permissions from database
      // First check user_role_permissions (user-specific), then role_permissions
      const currentRole = req.user.currentRole;
      if (!currentRole) {
        return res.status(403).json({ error: 'No role assigned' });
      }

      const normalizedRole = currentRole.toLowerCase();
      const userId = req.user.id;

      // For Manager and Staff, check user_role_permissions first
      if (normalizedRole === 'manager' || normalizedRole === 'staff') {
        const userPermissionResult = await pool.query(
          `SELECT permissions 
           FROM user_role_permissions 
           WHERE user_id = $1 AND role = $2 AND module = $3`,
          [userId, normalizedRole, module]
        );

        if (userPermissionResult.rows.length > 0) {
          const userPermissions = userPermissionResult.rows[0].permissions || [];
          if (Array.isArray(userPermissions) && userPermissions.includes(permission)) {
            // Update req.user with fresh permissions for next request
            if (!req.user.permissionsByModule) {
              req.user.permissionsByModule = {};
            }
            if (!req.user.permissionsByModule[module]) {
              req.user.permissionsByModule[module] = [];
            }
            if (!req.user.permissionsByModule[module].includes(permission)) {
              req.user.permissionsByModule[module].push(permission);
            }
            return next();
          }
          // If user_role_permissions exists but doesn't have this permission, deny access
          return res.status(403).json({ error: 'Insufficient permissions' });
        }
      }

      // Fallback to role_permissions if no user-specific permissions found
      // Get role ID
      const roleResult = await pool.query(
        'SELECT id FROM roles WHERE name = $1',
        [currentRole]
      );

      if (roleResult.rows.length === 0) {
        return res.status(403).json({ error: 'Role not found' });
      }

      const roleId = roleResult.rows[0].id;

      // Check if role has the required permission
      const permissionResult = await pool.query(
        `SELECT COUNT(*) FROM role_permissions rp
         INNER JOIN permissions p ON rp.permission_id = p.id
         WHERE rp.role_id = $1 AND p.module = $2 AND p.name = $3`,
        [roleId, module, permission]
      );

      if (parseInt(permissionResult.rows[0].count) > 0) {
        // Update req.user with fresh permissions for next request
        if (!req.user.permissionsByModule) {
          req.user.permissionsByModule = {};
        }
        if (!req.user.permissionsByModule[module]) {
          req.user.permissionsByModule[module] = [];
        }
        if (!req.user.permissionsByModule[module].includes(permission)) {
          req.user.permissionsByModule[module].push(permission);
        }
        return next();
      }

      return res.status(403).json({ error: 'Insufficient permissions' });
    } catch (error) {
      next(error);
    }
  };
};

// Activity logging middleware
const logActivity = async (req, res, next) => {
  const originalJson = res.json;
  res.json = function(data) {
    // Log after response is sent
    // Only log CREATE, UPDATE, DELETE operations (not GET requests)
    if (req.user && res.statusCode < 400 && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      
      // Map routes to meaningful action descriptions
      const actionMap = {
        // Daily Business
        'POST /api/daily-business': () => 'Created Daily Business Entry',
        'PUT /api/daily-business': (path) => `Updated Daily Business Entry`,
        'DELETE /api/daily-business': (path) => 'Deleted Daily Business Entry',
        
        // Stock Check
        'POST /api/stock/check': () => 'Added Stock Entry',
        'POST /api/stock/brands': () => 'Created New Brand',
        'PUT /api/stock/brands': (path) => 'Updated Brand',
        'DELETE /api/stock/brands': (path) => 'Deleted Brand',
        
        // Liter Statement
        'POST /api/liter-statement': () => 'Created Liter Statement',
        'PUT /api/liter-statement': (path) => 'Updated Liter Statement',
        'DELETE /api/liter-statement': (path) => 'Deleted Liter Statement',
      };

      // Determine module from path
      const pathSegments = req.path.split('/').filter(Boolean);
      let module = 'unknown';
      if (pathSegments.includes('daily-business')) {
        module = 'daily_business';
      } else if (pathSegments.includes('stock')) {
        module = 'stock_check';
      } else if (pathSegments.includes('liter-statement')) {
        module = 'liter_statement';
      }

      // Get meaningful action description
      const routeKey = `${req.method} ${req.path}`;
      const actionKey = `${req.method} ${req.path.split('/').slice(0, -1).join('/')}`;
      const getAction = actionMap[routeKey] || actionMap[actionKey];
      
      let action = `${req.method} ${req.path}`;
      if (getAction) {
        action = typeof getAction === 'function' ? getAction(req.path) : getAction;
      } else {
        // Fallback: create user-friendly action from method and module
        const actionType = req.method === 'POST' ? 'Created' : 
                          req.method === 'PUT' || req.method === 'PATCH' ? 'Updated' : 
                          req.method === 'DELETE' ? 'Deleted' : '';
        const moduleName = module === 'daily_business' ? 'Daily Business Entry' :
                          module === 'stock_check' ? 'Stock Entry' :
                          module === 'liter_statement' ? 'Liter Statement' : 'Entry';
        action = `${actionType} ${moduleName}`;
      }

      const activity = {
        user_id: req.user.id,
        action: action,
        module: module,
        details: {
          method: req.method,
          path: req.path,
          statusCode: res.statusCode,
          ...(req.body && Object.keys(req.body).length > 0 ? { data: req.body } : {})
        },
        ip_address: req.ip || req.connection.remoteAddress,
        user_agent: req.get('user-agent')
      };

      // Log asynchronously without blocking response
      pool.query(
        'INSERT INTO activity_logs (user_id, action, module, details, ip_address, user_agent) VALUES ($1, $2, $3, $4, $5, $6)',
        [activity.user_id, activity.action, activity.module, JSON.stringify(activity.details), activity.ip_address, activity.user_agent]
      ).catch(console.error);
    }
    return originalJson.call(this, data);
  };
  next();
};

module.exports = {
  authenticate,
  requireRole,
  requireAdmin,
  requirePermission,
  logActivity,
  isAdmin,
  enforceStaffRestrictions,
  enforceDataIsolation
};

