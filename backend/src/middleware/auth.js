const jwt = require('jsonwebtoken');
const redisClient = require('../database/redis');
const { pool } = require('../database/connection');

const JWT_SECRET = process.env.JWT_SECRET || 'your_jwt_secret_change_in_production';

// Verify JWT token
const authenticate = async (req, res, next) => {
  try {
    const token = req.headers.authorization?.split(' ')[1] || req.cookies?.token;

    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    // Check if token is blacklisted (logged out)
    const isBlacklisted = await redisClient.get(`blacklist:${token}`);
    if (isBlacklisted) {
      return res.status(401).json({ error: 'Token invalid' });
    }

    // Verify token
    const decoded = jwt.verify(token, JWT_SECRET);
    
    // Get user from database
    const userResult = await pool.query(
      'SELECT id, name, phone, shop_name, roles, is_active FROM users WHERE id = $1',
      [decoded.userId]
    );

    if (userResult.rows.length === 0 || !userResult.rows[0].is_active) {
      return res.status(401).json({ error: 'User not found or inactive' });
    }

    req.user = userResult.rows[0];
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
  if (!user || !user.roles) return false;
  const userRoles = Array.isArray(user.roles) ? user.roles : [];
  return userRoles.some(role => role.toLowerCase() === 'admin');
};

// Check permission for specific module
const requirePermission = (module, permission) => {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      // Get user roles
      const userRolesResult = await pool.query(
        `SELECT r.id, r.name FROM roles r
         INNER JOIN user_roles ur ON r.id = ur.role_id
         WHERE ur.user_id = $1`,
        [req.user.id]
      );

      const roleIds = userRolesResult.rows.map(r => r.id);

      if (roleIds.length === 0) {
        // Check direct roles array (backward compatibility)
        const userRoles = Array.isArray(req.user.roles) ? req.user.roles : [];
        const hasAdminRole = userRoles.some(r => r.toLowerCase() === 'admin');
        const hasManagerRole = userRoles.some(r => r.toLowerCase() === 'manager');
        if (hasAdminRole || hasManagerRole) {
          return next(); // Admins and Managers have all permissions
        }
        return res.status(403).json({ error: 'No permissions found' });
      }

      // Check if any role has the required permission
      const permissionResult = await pool.query(
        `SELECT COUNT(*) FROM role_permissions rp
         INNER JOIN permissions p ON rp.permission_id = p.id
         WHERE rp.role_id = ANY($1::int[]) AND p.module = $2 AND p.name = $3`,
        [roleIds, module, permission]
      );

      if (parseInt(permissionResult.rows[0].count) > 0) {
        return next();
      }

      // Admins and Managers have all permissions
      const isAdmin = roleIds.some(rid => 
        userRolesResult.rows.find(r => r.id === rid)?.name === 'Admin'
      );
      const isManager = roleIds.some(rid => 
        userRolesResult.rows.find(r => r.id === rid)?.name === 'Manager'
      );
      if (isAdmin || isManager) {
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
  isAdmin
};

