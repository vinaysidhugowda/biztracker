// Central place for security-sensitive configuration read from environment variables.
// Both middleware/auth.js and routes/auth.js must use the exact same values, so they
// are defined here once instead of being duplicated (and risking drift) in each file.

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
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

// Phone number allowed to log in with the Admin role. Configurable via env so it
// isn't a hardcoded secret baked into source; falls back to the historical value.
const SUPER_ADMIN_PHONE = process.env.SUPER_ADMIN_PHONE || '9845557639';

module.exports = {
  isProduction,
  JWT_SECRET_FINAL,
  JWT_EXPIRES_IN,
  SUPER_ADMIN_PHONE
};
