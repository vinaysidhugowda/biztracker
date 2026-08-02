-- Migration: Create permit_invoice_details table and register permission
-- Date: 2026-07-19

-- Create Permit Invoice Details Table
CREATE TABLE IF NOT EXISTS permit_invoice_details (
    id SERIAL PRIMARY KEY,
    statement_id INTEGER REFERENCES liter_statements(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    invoice_no VARCHAR(100) NOT NULL,
    source VARCHAR(255),
    iml DECIMAL(15,3) DEFAULT 0,
    beer DECIMAL(15,3) DEFAULT 0,
    wine DECIMAL(15,3) DEFAULT 0,
    lab DECIMAL(15,3) DEFAULT 0,
    total DECIMAL(15,3) DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Index for performance on foreign key lookup
CREATE INDEX IF NOT EXISTS idx_permit_invoice_details_statement ON permit_invoice_details(statement_id);

-- Register permission under the 'liter_statement' module
INSERT INTO permissions (name, description, module)
VALUES ('permit_invoice_details', 'Permit Invoice Details', 'liter_statement')
ON CONFLICT (module, name) DO NOTHING;

-- Grant Admin role permission (though handled dynamically, insert into role_permissions junction table for completeness)
DO $$
DECLARE
    admin_role_id INTEGER;
    manager_role_id INTEGER;
    permission_id INTEGER;
BEGIN
    SELECT id INTO admin_role_id FROM roles WHERE name = 'Admin';
    SELECT id INTO manager_role_id FROM roles WHERE name = 'Manager';
    SELECT id INTO permission_id FROM permissions WHERE name = 'permit_invoice_details' AND module = 'liter_statement';

    IF permission_id IS NOT NULL THEN
        -- Grant to Admin role
        IF admin_role_id IS NOT NULL THEN
            INSERT INTO role_permissions (role_id, permission_id)
            VALUES (admin_role_id, permission_id)
            ON CONFLICT DO NOTHING;
        END IF;

        -- Grant to Manager role
        IF manager_role_id IS NOT NULL THEN
            INSERT INTO role_permissions (role_id, permission_id)
            VALUES (manager_role_id, permission_id)
            ON CONFLICT DO NOTHING;
        END IF;
    END IF;
END $$;
