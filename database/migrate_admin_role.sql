-- Migration script to add admin role support
-- Run this script to update existing databases

-- Add admin_password_hash column to users table
ALTER TABLE users 
ADD COLUMN IF NOT EXISTS admin_password_hash VARCHAR(255);

-- Insert Admin role if it doesn't exist
INSERT INTO roles (name, description) VALUES
    ('Admin', 'System administrator with full access including user management')
ON CONFLICT (name) DO NOTHING;

-- Grant Admin all permissions
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r, permissions p
WHERE r.name = 'Admin'
ON CONFLICT DO NOTHING;

