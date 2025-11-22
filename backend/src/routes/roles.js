const express = require('express');
const { body, validationResult } = require('express-validator');
const { pool } = require('../database/connection');
const { authenticate, requireAdmin, logActivity } = require('../middleware/auth');

const router = express.Router();

// Get all roles with their permissions
router.get('/', authenticate, requireAdmin(), async (req, res, next) => {
  try {
    // Get all roles
    const rolesResult = await pool.query(
      'SELECT id, name, description FROM roles ORDER BY name'
    );

    const roles = [];

    // For each role, get its permissions grouped by module
    for (const role of rolesResult.rows) {
      const permissionsResult = await pool.query(
        `SELECT p.name, p.module, p.description
         FROM permissions p
         INNER JOIN role_permissions rp ON p.id = rp.permission_id
         WHERE rp.role_id = $1
         ORDER BY p.module, p.name`,
        [role.id]
      );

      // Group permissions by module
      const permissionsByModule = {};
      permissionsResult.rows.forEach(perm => {
        if (!permissionsByModule[perm.module]) {
          permissionsByModule[perm.module] = [];
        }
        permissionsByModule[perm.module].push(perm.name);
      });

      roles.push({
        id: role.id,
        name: role.name,
        description: role.description,
        permissions: permissionsByModule
      });
    }

    res.json({ roles });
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
       WHERE module IN ('daily_business', 'stock_check', 'liter_statement')
       ORDER BY module, name`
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
    const permissionsByModule = {
      daily_business: [],
      stock_check: [],
      liter_statement: []
    };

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
    body('permissions.daily_business').optional().isArray(),
    body('permissions.stock_check').optional().isArray(),
    body('permissions.liter_statement').optional().isArray()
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

      console.log(`[UPDATE PERMISSIONS] Role ID: ${roleId}, Permissions received:`, JSON.stringify(permissions));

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
          permissionNames.push(...permissions[module]);
        }
      });

      console.log(`[UPDATE PERMISSIONS] Flattened permission names:`, permissionNames);

      if (permissionNames.length === 0) {
        console.log(`[UPDATE PERMISSIONS] No permissions provided, will remove all permissions for role ${roleId}`);
      }

      // Get permission IDs for the provided permission names
      const permissionIdsResult = await pool.query(
        `SELECT id, name, module
         FROM permissions
         WHERE name = ANY($1::text[])
         AND module IN ('daily_business', 'stock_check', 'liter_statement')`,
        [permissionNames]
      );

      const permissionIds = permissionIdsResult.rows.map(p => p.id);
      console.log(`[UPDATE PERMISSIONS] Found ${permissionIds.length} permission IDs:`, permissionIds);

      // Check if all requested permissions were found
      if (permissionNames.length > 0 && permissionIds.length !== permissionNames.length) {
        const foundNames = permissionIdsResult.rows.map(p => p.name);
        const missingNames = permissionNames.filter(name => !foundNames.includes(name));
        if (missingNames.length > 0) {
          console.warn(`[UPDATE PERMISSIONS] Some permissions not found:`, missingNames);
        }
      }

      // Get a client from the pool to maintain transaction on same connection
      const client = await pool.connect();

      try {
        await client.query('BEGIN');

        // Remove all existing permissions for this role
        const deleteResult = await client.query(
          'DELETE FROM role_permissions WHERE role_id = $1',
          [roleId]
        );
        console.log(`[UPDATE PERMISSIONS] Deleted ${deleteResult.rowCount} existing permissions`);

        // Add new permissions
        if (permissionIds.length > 0) {
          // Use parameterized query to avoid SQL injection
          const placeholders = permissionIds.map((_, index) => 
            `($1, $${index + 2})`
          ).join(', ');
          const params = [roleId, ...permissionIds];
          
          console.log(`[UPDATE PERMISSIONS] About to insert ${permissionIds.length} permissions with placeholders:`, placeholders.substring(0, 100));
          
          const insertResult = await client.query(
            `INSERT INTO role_permissions (role_id, permission_id)
             VALUES ${placeholders}`,
            params
          );
          console.log(`[UPDATE PERMISSIONS] Inserted ${insertResult.rowCount} new permissions`);
          
          // Verify insert by checking count
          const verifyResult = await client.query(
            'SELECT COUNT(*) as count FROM role_permissions WHERE role_id = $1',
            [roleId]
          );
          console.log(`[UPDATE PERMISSIONS] Verification: Total permissions for role ${roleId} after insert: ${verifyResult.rows[0].count}`);
        } else {
          console.log(`[UPDATE PERMISSIONS] No permissions to insert (all permissions removed)`);
        }

        await client.query('COMMIT');
        console.log(`[UPDATE PERMISSIONS] Transaction committed successfully`);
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

      console.log(`[UPDATE PERMISSIONS] Successfully updated permissions for role ${role.name}:`, permissionsByModule);
      console.log(`[UPDATE PERMISSIONS] Total permissions found: ${updatedPermissionsResult.rows.length}`);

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

