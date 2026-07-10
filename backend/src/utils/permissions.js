const { pool } = require('../database/connection');

// Get permissions for a role from the role_permissions table
async function getRolePermissions(roleName) {
  try {
    const roleResult = await pool.query(
      'SELECT id FROM roles WHERE name = $1',
      [roleName]
    );

    if (roleResult.rows.length === 0) {
      return { permissionsByModule: {}, permissionsList: [] };
    }

    const roleId = roleResult.rows[0].id;

    const permissionsResult = await pool.query(
      `SELECT p.name, p.module
       FROM permissions p
       INNER JOIN role_permissions rp ON p.id = rp.permission_id
       WHERE rp.role_id = $1
       ORDER BY p.module, p.name`,
      [roleId]
    );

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

// Get user-specific permission overrides from user_role_permissions
async function getUserSpecificPermissions(userId, roleName) {
  try {
    const normalizedRole = roleName.toLowerCase();

    // Only manager and staff have user-specific permission overrides
    if (normalizedRole !== 'manager' && normalizedRole !== 'staff') {
      return { permissionsByModule: {}, permissionsList: [] };
    }

    const userPermissionsResult = await pool.query(
      `SELECT module, permissions
       FROM user_role_permissions
       WHERE user_id = $1 AND role = $2`,
      [userId, normalizedRole]
    );

    const permissionsByModule = {};
    const permissionsList = [];

    userPermissionsResult.rows.forEach(row => {
      const module = row.module;
      const permissions = Array.isArray(row.permissions) ? row.permissions : [];

      // Store permissions even if empty - an explicit empty override means "no access"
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

// Merge role permissions with user-specific overrides.
// If user_role_permissions has ANY entry for a module (even an empty array),
// that entry fully replaces the role's permissions for that module.
function mergePermissions(rolePermissions, userPermissions) {
  const mergedPermissionsByModule = { ...rolePermissions.permissionsByModule };
  let mergedPermissionsList = [...rolePermissions.permissionsList];

  Object.keys(userPermissions.permissionsByModule).forEach(module => {
    const userPerms = userPermissions.permissionsByModule[module] || [];
    mergedPermissionsByModule[module] = userPerms;

    const modulePrefix = `${module}:`;
    mergedPermissionsList = mergedPermissionsList.filter(p => !p.startsWith(modulePrefix));
    userPerms.forEach(perm => {
      mergedPermissionsList.push(`${module}:${perm}`);
    });
  });

  return {
    permissionsByModule: mergedPermissionsByModule,
    permissionsList: mergedPermissionsList
  };
}

// Convenience helper: role permissions + user overrides, merged, for one user/role
async function getMergedPermissionsForUser(userId, roleName) {
  const rolePermissions = await getRolePermissions(roleName);
  const userPermissions = await getUserSpecificPermissions(userId, roleName);
  return mergePermissions(rolePermissions, userPermissions);
}

// Authoritative permission check, always read fresh from the database so that
// permission changes made by an admin take effect immediately (not just after
// the affected user's JWT expires).
async function hasPermission(userId, roleName, module, permission) {
  if (!roleName) return false;
  if (roleName.toLowerCase() === 'admin') return true;

  const merged = await getMergedPermissionsForUser(userId, roleName);
  const modulePermissions = merged.permissionsByModule[module];
  return Array.isArray(modulePermissions) && modulePermissions.includes(permission);
}

module.exports = {
  getRolePermissions,
  getUserSpecificPermissions,
  mergePermissions,
  getMergedPermissionsForUser,
  hasPermission
};
