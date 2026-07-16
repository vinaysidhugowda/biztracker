const express = require('express');
const { body, validationResult } = require('express-validator');
const { pool } = require('../database/connection');
const { authenticate, requireAdmin, logActivity } = require('../middleware/auth');

const router = express.Router();

// The 3 UI-editable modules this endpoint set manages. Roles can also carry
// `reports`/`user_management` permissions (granted only via the DB seed) -
// every query/validator below must stay scoped to this list so an edit here
// never touches those out-of-scope grants.
const MANAGED_MODULES = ['daily_business', 'stock_check', 'liter_statement'];

// Get all roles with their permissions
router.get('/', authenticate, requireAdmin(), async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT r.id, r.name, r.description, p.module, p.name AS permission_name
       FROM roles r
       LEFT JOIN role_permissions rp ON rp.role_id = r.id
       LEFT JOIN permissions p ON p.id = rp.permission_id
       ORDER BY r.name, p.module, p.name`
    );

    const rolesById = new Map();
    result.rows.forEach(row => {
      if (!rolesById.has(row.id)) {
        rolesById.set(row.id, {
          id: row.id,
          name: row.name,
          description: row.description,
          permissions: {}
        });
      }
      if (row.module && row.permission_name) {
        const role = rolesById.get(row.id);
        if (!role.permissions[row.module]) {
          role.permissions[row.module] = [];
        }
        role.permissions[row.module].push(row.permission_name);
      }
    });

    res.json({ roles: Array.from(rolesById.values()) });
  } catch (error) {
    next(error);
  }
});

// Get permissions for a specific role
router.get('/:roleId/permissions', authenticate, requireAdmin(), async (req, res, next) => {
  try {
    const { roleId } = req.params;

    // Get role info
    const roleResult = await pool.query(
      'SELECT id, name, description FROM roles WHERE id = $1',
      [roleId]
    );

    if (roleResult.rows.length === 0) {
      return res.status(404).json({ error: 'Role not found' });
    }

    const role = roleResult.rows[0];

    // Get all available permissions grouped by module
    const allPermissionsResult = await pool.query(
      `SELECT id, name, module, description
       FROM permissions
       WHERE module = ANY($1::text[])
       ORDER BY module, name`,
      [MANAGED_MODULES]
    );

    // Get role's current permissions
    const rolePermissionsResult = await pool.query(
      `SELECT permission_id
       FROM role_permissions
       WHERE role_id = $1`,
      [roleId]
    );

    const rolePermissionIds = rolePermissionsResult.rows.map(r => r.permission_id);

    // Group permissions by module and mark which are assigned
    const permissionsByModule = Object.fromEntries(MANAGED_MODULES.map(m => [m, []]));

    allPermissionsResult.rows.forEach(perm => {
      permissionsByModule[perm.module].push({
        id: perm.id,
        name: perm.name,
        description: perm.description,
        checked: rolePermissionIds.includes(perm.id)
      });
    });

    res.json({
      role: {
        id: role.id,
        name: role.name,
        description: role.description
      },
      permissions: permissionsByModule
    });
  } catch (error) {
    next(error);
  }
});

// Update permissions for a role (Manager or Staff only)
router.put('/:roleId/permissions',
  authenticate,
  requireAdmin(),
  logActivity,
  [
    body('permissions').isObject().withMessage('Permissions object is required'),
    ...MANAGED_MODULES.map(module => body(`permissions.${module}`).optional().isArray())
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        console.error('Validation errors:', errors.array());
        return res.status(400).json({ errors: errors.array() });
      }

      const { roleId } = req.params;
      const { permissions } = req.body;


      // Validate permissions object structure
      if (!permissions || typeof permissions !== 'object') {
        console.error(`[UPDATE PERMISSIONS] Invalid permissions object:`, permissions);
        return res.status(400).json({ error: 'Permissions object is required and must be an object' });
      }

      // Verify role exists and is Manager or Staff (Admin permissions cannot be changed)
      const roleResult = await pool.query(
        'SELECT id, name FROM roles WHERE id = $1',
        [roleId]
      );

      if (roleResult.rows.length === 0) {
        console.error(`[UPDATE PERMISSIONS] Role not found: ${roleId}`);
        return res.status(404).json({ error: 'Role not found' });
      }

      const role = roleResult.rows[0];

      // Prevent updating Admin role permissions
      if (role.name.toLowerCase() === 'admin') {
        console.error(`[UPDATE PERMISSIONS] Attempted to modify Admin role permissions`);
        return res.status(403).json({ error: 'Cannot modify Admin role permissions' });
      }

      // Flatten permissions array from all modules
      const permissionNames = [];
      Object.keys(permissions).forEach(module => {
        if (Array.isArray(permissions[module])) {
          // Validate each permission name is a string
          permissions[module].forEach(perm => {
            if (typeof perm === 'string' && perm.trim().length > 0) {
              permissionNames.push(perm.trim());
            }
          });
        }
      });

      // Allow empty permissions (role with no permissions is valid)

      // Get permission IDs for the provided permission names
      const permissionIdsResult = await pool.query(
        `SELECT id, name, module
         FROM permissions
         WHERE name = ANY($1::text[])
         AND module = ANY($2::text[])`,
        [permissionNames, MANAGED_MODULES]
      );

      const permissionIds = permissionIdsResult.rows.map(p => p.id);

      // Check if all requested permissions were found
      if (permissionNames.length > 0 && permissionIds.length !== permissionNames.length) {
        const foundNames = permissionIdsResult.rows.map(p => p.name);
        const missingNames = permissionNames.filter(name => !foundNames.includes(name));
        if (missingNames.length > 0) {
          console.warn(`[UPDATE PERMISSIONS] Some permissions not found:`, missingNames);
          return res.status(400).json({ 
            error: `Invalid permission names: ${missingNames.join(', ')}. These permissions do not exist.` 
          });
        }
      }

      // Get a client from the pool to maintain transaction on same connection
      const client = await pool.connect();

      try {
        await client.query('BEGIN');

        // Remove this role's existing permissions for the modules this
        // endpoint manages only - must NOT touch reports/user_management
        // grants, which aren't part of this payload and would otherwise be
        // silently wiped on every edit.
        const deleteResult = await client.query(
          `DELETE FROM role_permissions
           WHERE role_id = $1
           AND permission_id IN (
             SELECT id FROM permissions WHERE module = ANY($2::text[])
           )`,
          [roleId, MANAGED_MODULES]
        );

        // Add new permissions
        if (permissionIds.length > 0) {
          // Use parameterized query to avoid SQL injection
          const placeholders = permissionIds.map((_, index) => 
            `($1, $${index + 2})`
          ).join(', ');
          const params = [roleId, ...permissionIds];
          
          
          const insertResult = await client.query(
            `INSERT INTO role_permissions (role_id, permission_id)
             VALUES ${placeholders}`,
            params
          );
          
          // Verify insert by checking count
          const verifyResult = await client.query(
            'SELECT COUNT(*) as count FROM role_permissions WHERE role_id = $1',
            [roleId]
          );
        } else {
        }

        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        console.error(`[UPDATE PERMISSIONS] Transaction error, rolling back:`, error);
        throw error;
      } finally {
        // Always release the client back to the pool
        client.release();
      }

      // Query updated permissions using a fresh connection to ensure we get committed data
      const updatedPermissionsResult = await pool.query(
        `SELECT p.name, p.module
         FROM permissions p
         INNER JOIN role_permissions rp ON p.id = rp.permission_id
         WHERE rp.role_id = $1
         ORDER BY p.module, p.name`,
        [roleId]
      );

      const permissionsByModule = {
        daily_business: [],
        stock_check: [],
        liter_statement: []
      };

      updatedPermissionsResult.rows.forEach(perm => {
        permissionsByModule[perm.module].push(perm.name);
      });


      res.json({
        message: 'Permissions updated successfully',
        role: {
          id: role.id,
          name: role.name
        },
        permissions: permissionsByModule
      });
    } catch (error) {
      console.error(`[UPDATE PERMISSIONS] Error updating permissions:`, error);
      next(error);
    }
  }
);

module.exports = router;

