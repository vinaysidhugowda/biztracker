const { Pool } = require('pg');
require('dotenv').config();

// Determine if SSL should be enabled
// Enable SSL for production (AWS RDS) or when explicitly configured
const isProduction = process.env.NODE_ENV === 'production';
const dbHost = process.env.DB_HOST || 'localhost';
const enableSSL = process.env.DB_SSL === 'true' || (isProduction && dbHost !== 'localhost');

const DB_PASSWORD = process.env.DB_PASSWORD;
const KNOWN_WEAK_DB_PASSWORDS = new Set(['postgres']);

if (isProduction && (!DB_PASSWORD || KNOWN_WEAK_DB_PASSWORDS.has(DB_PASSWORD))) {
  console.error('❌ CRITICAL SECURITY ERROR: DB_PASSWORD is not set (or is the default "postgres") in production!');
  console.error('❌ Server cannot start without a secure DB_PASSWORD.');
  process.exit(1);
}

if (!DB_PASSWORD) {
  console.warn('⚠️  WARNING: DB_PASSWORD is not set. Using fallback "postgres" for development only.');
  console.warn('⚠️  This fallback should NEVER be used in production!');
}

const poolConfig = {
  host: dbHost,
  port: process.env.DB_PORT || 5432,
  database: process.env.DB_NAME || 'biztracker',
  user: process.env.DB_USER || 'postgres',
  password: DB_PASSWORD || 'postgres',
  max: parseInt(process.env.DB_POOL_MAX || '20', 10), // Max connections in pool
  min: parseInt(process.env.DB_POOL_MIN || '2', 10), // Min connections to keep
  idleTimeoutMillis: parseInt(process.env.DB_IDLE_TIMEOUT || '30000', 10), // 30 seconds
  connectionTimeoutMillis: parseInt(process.env.DB_CONNECTION_TIMEOUT || '10000', 10), // 10 seconds
  statement_timeout: parseInt(process.env.DB_STATEMENT_TIMEOUT || '30000', 10), // 30 seconds query timeout
  query_timeout: parseInt(process.env.DB_QUERY_TIMEOUT || '30000', 10), // 30 seconds query timeout
  keepAlive: true,
  keepAliveInitialDelayMillis: 10000,
  // Additional settings for better connection management
  allowExitOnIdle: false, // Don't exit when pool is idle
};

// Only add SSL configuration if needed (for AWS RDS in production)
if (enableSSL) {
  poolConfig.ssl = { rejectUnauthorized: false };
}

const pool = new Pool(poolConfig);

// Monitor pool statistics periodically - this matters most in production,
// so it deliberately runs in every environment (not gated behind NODE_ENV).
setInterval(() => {
  const poolStats = {
    totalCount: pool.totalCount,
    idleCount: pool.idleCount,
    waitingCount: pool.waitingCount
  };

  // Warn if pool is getting exhausted
  if (poolStats.totalCount >= pool.options.max * 0.8) {
    console.warn('⚠️  Database pool usage high:', poolStats);
  }
}, 60000); // Check every minute

// Handle pool errors gracefully without crashing
pool.on('error', (err, client) => {
  console.error('⚠️  Database pool error (non-fatal):', err.message);
  console.error('⚠️  Error code:', err.code);
  
  // Log stack trace for debugging
  if (err.stack) {
    console.error('⚠️  Stack:', err.stack);
  }
  
  // Don't exit - let the app continue and retry connections
  // The pool will automatically try to reconnect
  // Release the client back to pool if it's still connected
  if (client && !client._ending) {
    try {
      client.release();
    } catch (releaseError) {
      // Ignore release errors
    }
  }
});

// Handle connection errors gracefully
pool.on('connect', () => {
  // Connection established successfully
});

pool.on('acquire', () => {
  // Client acquired from pool
});

pool.on('remove', () => {
  // Client removed from pool
});

module.exports = { pool };

