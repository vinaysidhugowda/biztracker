-- Create database if not exists
-- Note: This runs automatically when postgres container starts

-- Users Table
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    phone VARCHAR(20) UNIQUE NOT NULL,
    shop_name VARCHAR(255),
    shop_code VARCHAR(50),
    roles TEXT[] DEFAULT '{}',
    admin_password_hash VARCHAR(255),
    manager_password_hash VARCHAR(255),
    staff_password_hash VARCHAR(255),
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Roles Table
CREATE TABLE IF NOT EXISTS roles (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) UNIQUE NOT NULL,
    description TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Permissions Table
CREATE TABLE IF NOT EXISTS permissions (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    module VARCHAR(100) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT permissions_module_name_key UNIQUE (module, name)
);

-- Role Permissions Junction Table
CREATE TABLE IF NOT EXISTS role_permissions (
    role_id INTEGER REFERENCES roles(id) ON DELETE CASCADE,
    permission_id INTEGER REFERENCES permissions(id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, permission_id)
);

-- User Role Permissions Table (for individual user permissions)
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


-- Daily Business Table
CREATE TABLE IF NOT EXISTS daily_business (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    business_date DATE NOT NULL,
    opening_balance DECIMAL(15,2) DEFAULT 0,
    cash DECIMAL(15,2) DEFAULT 0,
    gpay DECIMAL(15,2) DEFAULT 0,
    debit_card DECIMAL(15,2) DEFAULT 0,
    credit_card DECIMAL(15,2) DEFAULT 0,
    excise_person DECIMAL(15,2) DEFAULT 0,
    police_person DECIMAL(15,2) DEFAULT 0,
    food DECIMAL(15,2) DEFAULT 0,
    salary_payment DECIMAL(15,2) DEFAULT 0,
    other_expenses DECIMAL(15,2) DEFAULT 0,
    other_expenses_details JSONB DEFAULT '[]',
    total_income DECIMAL(15,2) DEFAULT 0,
    total_expenses DECIMAL(15,2) DEFAULT 0,
    net_profit DECIMAL(15,2) DEFAULT 0,
    closing_balance DECIMAL(15,2) DEFAULT 0,
    cash_received DECIMAL(15,2) DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, business_date)
);

-- Stock Categories Table
CREATE TABLE IF NOT EXISTS stock_categories (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) UNIQUE NOT NULL,
    description TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- User Brands Table (User-Owned)
CREATE TABLE IF NOT EXISTS user_brands (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    category_id INTEGER REFERENCES stock_categories(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, category_id, name)
);
CREATE INDEX IF NOT EXISTS idx_brands_category ON user_brands(category_id);

-- Brand Variants Table
CREATE TABLE IF NOT EXISTS brand_variants (
    id SERIAL PRIMARY KEY,
    brand_id INTEGER REFERENCES user_brands(id) ON DELETE CASCADE,
    size VARCHAR(50) NOT NULL,
    package_type VARCHAR(50) NOT NULL,
    default_ob INTEGER DEFAULT 0,
    current_count INTEGER DEFAULT 0,
    invoice_price DECIMAL(15,2) DEFAULT 0,
    mrp_price DECIMAL(15,2) DEFAULT 0,
    selling_price DECIMAL(15,2) DEFAULT 0,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(brand_id, size, package_type)
);

-- Stock Entries Table (references brand_variants.id)
CREATE TABLE IF NOT EXISTS stock_entries (
    id SERIAL PRIMARY KEY,
    brand_id INTEGER REFERENCES brand_variants(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    count INTEGER NOT NULL,
    entry_date DATE NOT NULL,
    type VARCHAR(20) NOT NULL CHECK (type IN ('in', 'out', 'adjustment')),
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Liter Statements Table
CREATE TABLE IF NOT EXISTS liter_statements (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    month INTEGER NOT NULL CHECK (month >= 1 AND month <= 12),
    year INTEGER NOT NULL,
    range VARCHAR(50),
    shop_name VARCHAR(255),
    code VARCHAR(50),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, month, year)
);

-- Statement Items Table
CREATE TABLE IF NOT EXISTS statement_items (
    id SERIAL PRIMARY KEY,
    statement_id INTEGER REFERENCES liter_statements(id) ON DELETE CASCADE,
    category VARCHAR(50) NOT NULL,
    opening DECIMAL(15,2) DEFAULT 0,
    purchase DECIMAL(15,2) DEFAULT 0,
    sales DECIMAL(15,2) DEFAULT 0,
    closing DECIMAL(15,2) DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Permit Invoice Details Table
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

-- Activity Logs Table
CREATE TABLE IF NOT EXISTS activity_logs (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(100) NOT NULL,
    module VARCHAR(100) NOT NULL,
    details JSONB,
    ip_address VARCHAR(45),
    user_agent TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create Indexes
CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone);
CREATE INDEX IF NOT EXISTS idx_users_active ON users(is_active);
CREATE INDEX IF NOT EXISTS idx_daily_business_user_date ON daily_business(user_id, business_date);
CREATE INDEX IF NOT EXISTS idx_stock_entries_user_date ON stock_entries(user_id, entry_date);
CREATE INDEX IF NOT EXISTS idx_liter_statements_user_month_year ON liter_statements(user_id, month, year);
CREATE INDEX IF NOT EXISTS idx_activity_logs_user_date ON activity_logs(user_id, created_at);
-- CONCURRENTLY avoids locking these frequently-joined tables while the index
-- builds on an existing populated database; safe here because migrate.js
-- runs each statement in this file via its own separate pool.query() call
-- rather than one wrapping transaction.
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_statement_items_statement_id ON statement_items(statement_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_permit_invoice_details_statement_id ON permit_invoice_details(statement_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_stock_entries_brand_id ON stock_entries(brand_id);

-- Insert Default Roles
INSERT INTO roles (name, description) VALUES
    ('Admin', 'System administrator with full access including user management'),
    ('Manager', 'Full system access with all permissions'),
    ('Staff', 'Limited access for viewing and basic operations')
ON CONFLICT (name) DO NOTHING;

-- Insert Default Permissions
INSERT INTO permissions (name, description, module) VALUES
    ('view', 'View records', 'daily_business'),
    ('create', 'Create new records', 'daily_business'),
    ('edit', 'Edit existing records', 'daily_business'),
    ('delete', 'Delete records', 'daily_business'),
    ('view', 'View stock', 'stock_check'),
    ('create', 'Create stock entries', 'stock_check'),
    ('edit', 'Edit stock entries', 'stock_check'),
    ('delete', 'Delete stock entries', 'stock_check'),
    ('import', 'Import brands', 'stock_check'),
    ('view', 'View statements', 'liter_statement'),
    ('create', 'Create statements', 'liter_statement'),
    ('edit', 'Edit statements', 'liter_statement'),
    ('delete', 'Delete statements', 'liter_statement'),
    ('permit_invoice_details', 'Permit Invoice Details', 'liter_statement'),
    ('view', 'View users', 'user_management'),
    ('create', 'Create users', 'user_management'),
    ('edit', 'Edit users', 'user_management'),
    ('delete', 'Delete users', 'user_management'),
    ('view', 'View reports', 'reports'),
    ('export', 'Export reports', 'reports')
ON CONFLICT (module, name) DO NOTHING;

-- Grant Admin all permissions
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r, permissions p
WHERE r.name = 'Admin'
ON CONFLICT DO NOTHING;

-- Grant Manager all permissions
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r, permissions p
WHERE r.name = 'Manager'
ON CONFLICT DO NOTHING;

-- Grant Staff view permissions only
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r, permissions p
WHERE r.name = 'Staff' AND p.name = 'view'
ON CONFLICT DO NOTHING;

-- Insert Default User
-- Note: Password hash should be created using bcrypt with salt rounds 10
-- Default password is '123456' for manager role
-- To create the default user, run the seed script: npm run seed
-- Or manually insert after hashing password with bcrypt
-- The seed script will create the default user with proper password hashing

-- Stock Check Records Table
CREATE TABLE IF NOT EXISTS stock_check_records (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    check_date DATE NOT NULL DEFAULT CURRENT_DATE,
    stock_data JSONB NOT NULL, -- Stores complete stock data with all categories and brands
    total_categories INTEGER DEFAULT 0,
    total_bottles INTEGER DEFAULT 0,
    status VARCHAR(50) DEFAULT 'Completed',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create index on check_date for faster queries
CREATE INDEX IF NOT EXISTS idx_stock_check_records_date ON stock_check_records(check_date DESC);
CREATE INDEX IF NOT EXISTS idx_stock_check_records_user ON stock_check_records(user_id);

DO $$
BEGIN
    ALTER TABLE stock_check_records
        ADD CONSTRAINT stock_check_records_user_date_key UNIQUE (user_id, check_date);
EXCEPTION
    WHEN duplicate_table THEN NULL;
    WHEN duplicate_object THEN NULL;
END$$;

-- Persist user-level stock brand selections (references brand_variants)
CREATE TABLE IF NOT EXISTS user_stock_brand_preferences (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    category_id INTEGER REFERENCES stock_categories(id) ON DELETE CASCADE,
    brand_id INTEGER REFERENCES brand_variants(id) ON DELETE CASCADE,
    sort_order INTEGER DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, brand_id),
    UNIQUE(user_id, category_id, brand_id)
);

CREATE INDEX IF NOT EXISTS idx_user_stock_prefs_user ON user_stock_brand_preferences(user_id);
CREATE INDEX IF NOT EXISTS idx_user_stock_prefs_cat ON user_stock_brand_preferences(user_id, category_id);

-- Insert Default Stock Categories (Only 11 categories)
INSERT INTO stock_categories (name, description) VALUES
    ('BRANDY', 'Brandy brands'),
    ('WHISKY', 'Whisky brands'),
    ('RUM', 'Rum brands'),
    ('GIN', 'Gin brands'),
    ('VODKA', 'Vodka brands'),
    ('LIQUEUR', 'Liqueur brands'),
    ('RTD', 'Ready to drink beverages'),
    ('TEQUILA', 'Tequila brands'),
    ('WINE', 'Wine brands'),
    ('BEER', 'Beer brands'),
    ('NON-ALCOHOL', 'Non-alcoholic beverages')
ON CONFLICT (name) DO NOTHING;

-- Alter tables to add is_active column if they do not exist
ALTER TABLE user_brands ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;
ALTER TABLE brand_variants ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;

