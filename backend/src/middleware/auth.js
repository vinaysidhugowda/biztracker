const jwt = require('jsonwebtoken');
const { safeGet } = require('../database/redis');
const { pool } = require('../database/connection');
const { JWT_SECRET_FINAL } = require('../config/env');
const { getTokenFromRequest, redactSensitiveFields } = require('../utils/authToken');
const { hasPermission } = require('../utils/permissions');

// Verify JWT token
const authenticate = async (req, res, next) => {
  try {
    const token = getTokenFromRequest(req);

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
      'SELECT id, name, phone, shop_name, shop_code, roles, is_active FROM users WHERE id = $1',
      [decoded.userId]
    );

    if (userResult.rows.length === 0 || !userResult.rows[0].is_active) {
      return res.status(401).json({ error: 'User not found or inactive' });
    }

    // Attach user info from database along with role info from token.
    // Permission checks (requirePermission/enforceStaffRestrictions) always
    // re-verify against the database rather than trusting these embedded
    // values, so a demoted/edited user is restricted immediately rather than
    // waiting for their token to expire.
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

    if (!isAdmin(req.user)) {
      return res.status(403).json({ error: 'Admin access required' });
    }

    next();
  };
};

// Role-detection helpers used throughout this file and by routes/reports.js
// and routes/activity.js (which used to reimplement this check inline via
// `.includes('manager')` without normalizing case).
// Deliberately session-scoped: these check only the role the user selected at
// login (currentRole / the isX flags derived from it), never the account's
// full `roles` array. A user can hold multiple roles (e.g. both Manager and
// Staff, or even Admin) but must only get that role's privileges/restrictions
// while acting in the session they actually authenticated for - otherwise a
// Manager+Staff account would always be Staff-restricted regardless of which
// role they logged in as, and a Manager+Admin account would bypass every
// permission check even when logged in as Manager.
const isAdmin = (user) => {
  if (!user) return false;
  return user.currentRole === 'Admin' || user.isAdmin === true;
};

const isManager = (user) => {
  if (!user) return false;
  return user.currentRole === 'Manager' || user.isManager === true;
};

const isStaff = (user) => {
  if (!user) return false;
  return user.currentRole === 'Staff' || user.isStaff === true;
};

// Middleware to enforce Staff restrictions (block PUT/DELETE methods unless user has specific permissions)
const enforceStaffRestrictions = async (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  if (isStaff(req.user)) {
    // Block PUT and DELETE methods for Staff UNLESS they have specific permissions
    if (req.method === 'PUT' || req.method === 'PATCH' || req.method === 'DELETE') {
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
        try {
          const requiredPermission = req.method === 'DELETE' ? 'delete' : 'edit';
          const allowed = await hasPermission(req.user.id, 'staff', module, requiredPermission);
          if (allowed) {
            return next();
          }
        } catch (error) {
          console.error('Error checking staff permissions:', error);
        }
      }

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
  if (isAdmin(req.user)) {
    return next();
  }

  // For Manager and Staff, add user_id filter for GET requests
  if (req.method === 'GET' && (isManager(req.user) || isStaff(req.user))) {
    req.dataIsolation = {
      userId: req.user.id,
      enforced: true
    };
  }

  next();
};

// Check permission for specific module. Always verified against the database
// (via hasPermission) rather than trusting the JWT's embedded permissions, so
// that permission changes take effect on the user's very next request instead
// of waiting up to JWT_EXPIRES_IN for the stale token to expire.
const requirePermission = (module, permission) => {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      if (isAdmin(req.user)) {
        return next();
      }

      const currentRole = req.user.currentRole;
      if (!currentRole) {
        return res.status(403).json({ error: 'No role assigned' });
      }

      const allowed = await hasPermission(req.user.id, currentRole, module, permission);
      if (allowed) {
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
          ...(req.body && Object.keys(req.body).length > 0 ? { data: redactSensitiveFields(req.body) } : {})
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
  isManager,
  isStaff,
  enforceStaffRestrictions,
  enforceDataIsolation
};
