-- Migration: Add shop_code to users table and create user_role_permissions table
-- Run this migration to add new features for user role-based permissions

-- Add shop_code column to users table
ALTER TABLE users 
ADD COLUMN IF NOT EXISTS shop_code VARCHAR(50);

-- Create user_role_permissions table to store individual user permissions
CREATE TABLE IF NOT EXISTS user_role_permissions (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    role VARCHAR(50) NOT NULL CHECK (role IN ('manager', 'staff')),
    module VARCHAR(100) NOT NULL,
    permissions TEXT[] NOT NULL DEFAULT '{}',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, role, module)
);

-- Create index for faster queries
CREATE INDEX IF NOT EXISTS idx_user_role_permissions_user ON user_role_permissions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_role_permissions_role ON user_role_permissions(role);

-- Apply default permissions to existing users
-- Manager role: all permissions (create, update, view, delete) for all 3 modules
-- Staff role: create and view permissions for all 3 modules
DO $$
DECLARE
    user_record RECORD;
    modules TEXT[] := ARRAY['daily_business', 'stock_check', 'liter_statement'];
    module_name TEXT;
BEGIN
    FOR user_record IN SELECT id, roles FROM users WHERE roles IS NOT NULL AND array_length(roles, 1) > 0
    LOOP
        -- Process each role for the user
        IF 'manager' = ANY(user_record.roles) OR 'Manager' = ANY(user_record.roles) THEN
            -- Manager gets all permissions
            FOREACH module_name IN ARRAY modules
            LOOP
                INSERT INTO user_role_permissions (user_id, role, module, permissions)
                VALUES (user_record.id, 'manager', module_name, ARRAY['create', 'edit', 'view', 'delete'])
                ON CONFLICT (user_id, role, module) DO UPDATE
                SET permissions = ARRAY['create', 'edit', 'view', 'delete'],
                    updated_at = CURRENT_TIMESTAMP;
            END LOOP;
        END IF;
        
        IF 'staff' = ANY(user_record.roles) OR 'Staff' = ANY(user_record.roles) THEN
            -- Staff gets create and view permissions
            FOREACH module_name IN ARRAY modules
            LOOP
                INSERT INTO user_role_permissions (user_id, role, module, permissions)
                VALUES (user_record.id, 'staff', module_name, ARRAY['create', 'view'])
                ON CONFLICT (user_id, role, module) DO UPDATE
                SET permissions = ARRAY['create', 'view'],
                    updated_at = CURRENT_TIMESTAMP;
            END LOOP;
        END IF;
    END LOOP;
END $$;

