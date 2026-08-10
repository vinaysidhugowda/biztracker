require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');

const { pool } = require('./database/connection');
const redisClient = require('./database/redis');
const { migrateDrafts } = require('./database/migrateDrafts');
const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const rolesRoutes = require('./routes/roles');
const dailyBusinessRoutes = require('./routes/dailyBusiness');
const stockRoutes = require('./routes/stock');
const literStatementRoutes = require('./routes/literStatement');
const reportsRoutes = require('./routes/reports');
const activityRoutes = require('./routes/activity');

const app = express();
const PORT = process.env.PORT || 5000;

// Security middleware - configure for HTTP/HTTPS
const isProduction = process.env.NODE_ENV === 'production';
const isHTTPS = process.env.HTTPS === 'true' || process.env.PROTOCOL === 'https';

app.use(helmet({
  crossOriginOpenerPolicy: isHTTPS ? { policy: "same-origin" } : false,
  crossOriginEmbedderPolicy: isHTTPS ? { policy: "require-corp" } : false,
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      // React (CRA) build has no inline scripts; keep script-src locked to self
      scriptSrc: ["'self'"],
      // Tailwind/inline style attributes and the Google Fonts stylesheet need these
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://cdnjs.cloudflare.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com', 'https://cdnjs.cloudflare.com'],
      imgSrc: ["'self'", 'data:'],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
    },
    // Don't force HTTP->HTTPS redirects; the app may be served over plain HTTP behind a proxy
    upgradeInsecureRequests: null,
  },
}));

// CORS configuration - restrict to specific domain in production
const productionOrigin = 'https://biztracker.duckdns.org';
const developmentOrigins = ['http://localhost:3000', 'http://localhost:5000', 'http://43.205.232.202:5000'];

// Allow custom origins from env, but override in production
const customOrigins = process.env.CORS_ORIGIN 
  ? process.env.CORS_ORIGIN.split(',').map(origin => origin.trim())
  : [];

const allowedOrigins = isProduction 
  ? [productionOrigin, ...customOrigins.filter(origin => origin === productionOrigin || origin.startsWith('https://biztracker.duckdns.org'))]
  : [...developmentOrigins, ...customOrigins];

app.use(cors({
  origin: function (origin, callback) {
    // Allow requests with no origin (like mobile apps or curl requests)
    if (!origin) {
      return callback(null, true);
    }
    
    // In production, strictly enforce allowed origins
    if (isProduction) {
      if (allowedOrigins.includes(origin) || origin === productionOrigin) {
        callback(null, true);
      } else {
        console.warn(`⚠️  CORS blocked request from origin: ${origin}`);
        callback(new Error('Not allowed by CORS'));
      }
    } else {
      // In development, allow configured origins
      if (allowedOrigins.includes(origin) || origin.startsWith('http://localhost') || origin.startsWith('http://127.0.0.1')) {
        callback(null, true);
      } else {
        callback(null, true); // More permissive in development
      }
    }
  },
  credentials: true
}));

// Rate limiting - keep strict limits in production, skip for local dev
const RATE_LIMIT_WINDOW_MS = parseInt(process.env.RATE_LIMIT_WINDOW_MS || `${15 * 60 * 1000}`, 10);
const RATE_LIMIT_MAX = parseInt(process.env.RATE_LIMIT_MAX || '5000', 10);
const enableRateLimit = process.env.ENABLE_RATE_LIMIT !== 'false' && isProduction;

if (enableRateLimit) {
  const limiter = rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    max: RATE_LIMIT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    // Login has its own, always-on brute-force limiter below
    skip: (req) => req.path.startsWith('/api/auth/login')
  });
  app.use('/api/', limiter);
}

// Dedicated login brute-force limiter. Unlike the general API limiter above,
// this is always active (even outside production) because credential
// stuffing/brute force protection shouldn't depend on NODE_ENV.
const LOGIN_RATE_LIMIT_MAX = parseInt(process.env.LOGIN_RATE_LIMIT_MAX || '20', 10);
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: LOGIN_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please try again later.' }
});
app.use('/api/auth/login', loginLimiter);

// Body parsing middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Logging
if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
}

// Health check - Redis is optional
app.get('/health', async (req, res) => {
  try {
    // Check database connection (required) with timeout
    await Promise.race([
      pool.query('SELECT 1'),
      new Promise((_, reject) => 
        setTimeout(() => reject(new Error('Database connection timeout')), 5000)
      )
    ]);
    
    // Get pool statistics
    const poolStats = {
      total: pool.totalCount || 0,
      idle: pool.idleCount || 0,
      waiting: pool.waitingCount || 0
    };
    
    // Check Redis connection (optional)
    let redisStatus = 'disconnected';
    try {
      if (redisClient.isOpen) {
        await Promise.race([
          redisClient.ping(),
          new Promise((_, reject) => 
            setTimeout(() => reject(new Error('Redis timeout')), 2000)
          )
        ]);
        redisStatus = 'connected';
      }
    } catch (redisError) {
      redisStatus = 'disconnected';
      // Redis failure is not critical - app can continue without it
    }
    
    res.status(200).json({ 
      status: 'ok', 
      database: 'connected',
      redis: redisStatus,
      pool: poolStats,
      uptime: process.uptime(),
      memory: {
        used: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
        total: Math.round(process.memoryUsage().heapTotal / 1024 / 1024)
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    // Database connection failure is critical
    console.error('⚠️  Health check failed:', error.message);
    res.status(503).json({ 
      status: 'error', 
      database: 'disconnected',
      message: error.message,
      uptime: process.uptime(),
      timestamp: new Date().toISOString()
    });
  }
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/roles', rolesRoutes);
app.use('/api/daily-business', dailyBusinessRoutes);
app.use('/api/stock', stockRoutes);
app.use('/api/liter-statements', literStatementRoutes);
app.use('/api/reports', reportsRoutes);
app.use('/api/activity', activityRoutes);

// Error handling middleware (must be before static file serving)
app.use((err, req, res, next) => {
  // Log error with context
  console.error('[ERROR HANDLER]', {
    message: err.message,
    stack: err.stack,
    code: err.code,
    path: req.path,
    method: req.method,
    timestamp: new Date().toISOString()
  });
  
  const statusCode = err.status || err.statusCode || 500;
  const message = err.message || 'Internal Server Error';
  
  // Don't expose internal errors in production
  const errorResponse = {
    error: process.env.NODE_ENV === 'production' && statusCode === 500 
      ? 'Internal Server Error' 
      : message
  };
  
  // Add stack trace and details only in development
  if (process.env.NODE_ENV === 'development') {
    errorResponse.stack = err.stack;
    errorResponse.details = err;
  }
  
  res.status(statusCode).json(errorResponse);
  
  // Don't crash - error is handled
});

// Serve static files from React app
const path = require('path');
const buildPath = path.join(__dirname, '../../frontend/build');

// Check if build directory exists
const fs = require('fs');
if (fs.existsSync(buildPath)) {
  app.use(express.static(buildPath, {
    maxAge: '1d', // Cache static assets for 1 day
    etag: true,
    lastModified: true
  }));
} else {
  console.warn('⚠ Frontend build directory not found:', buildPath);
  console.warn('⚠ Please run "npm run build" in the frontend directory');
}

// Serve React app for all non-API routes (must be last)
app.get('*', (req, res, next) => {
  // Skip API routes
  if (req.path.startsWith('/api')) {
    return next();
  }
  
  // Check if build exists before trying to serve
  if (fs.existsSync(buildPath)) {
    res.sendFile(path.join(buildPath, 'index.html'));
  } else {
    res.status(503).json({ 
      error: 'Frontend not built. Please run "npm run build" in the frontend directory.' 
    });
  }
});

// 404 handler for API routes only
app.use('/api/*', (req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// Start server with retry logic for database connection
async function startServer() {
  const MAX_RETRIES = 5;
  const RETRY_DELAY = 3000; // 3 seconds
  
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      // Test database connection with timeout
      await Promise.race([
        pool.query('SELECT NOW()'),
        new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Database connection timeout')), 10000)
        )
      ]);
      
      console.log('✅ Database connection established');

      // Ensure the stock check drafts table/indexes exist (idempotent)
      await migrateDrafts();

      // Ensure the 'import' permission for 'stock_check' module exists in the permissions table
      await pool.query(`
        INSERT INTO permissions (name, description, module)
        VALUES ('import', 'Import brands', 'stock_check')
        ON CONFLICT (module, name) DO NOTHING
      `);
      
      // Grant this permission to Admin and Manager roles by default
      await pool.query(`
        INSERT INTO role_permissions (role_id, permission_id)
        SELECT r.id, p.id
        FROM roles r, permissions p
        WHERE (r.name = 'Admin' OR r.name = 'Manager') AND p.name = 'import' AND p.module = 'stock_check'
        ON CONFLICT DO NOTHING
      `);

      // Test Redis connection (non-blocking - app can run without Redis)
      try {
        if (redisClient.isOpen) {
          await redisClient.ping();
          console.log('✅ Redis connection established');
        } else {
          console.warn('⚠️  Redis not connected, continuing without Redis');
        }
      } catch (redisError) {
        console.warn('⚠️  Redis connection failed, continuing without Redis:', redisError.message);
        console.warn('⚠️  Some features may be limited');
      }

      // Start HTTP server with keep-alive and timeout settings
      const server = app.listen(PORT, () => {
        console.log(`✅ Server running on port ${PORT}`);
        if (process.env.NODE_ENV === 'production') {
          console.log('✅ Production mode enabled');
        }
      });
      
      // Configure HTTP server for better connection handling
      server.keepAliveTimeout = 65000; // 65 seconds (longer than default)
      server.headersTimeout = 66000; // 66 seconds (must be > keepAliveTimeout)
      server.maxConnections = 1000; // Maximum concurrent connections
      
      // Handle server errors gracefully
      server.on('error', (error) => {
        console.error('⚠️  Server error:', error);
        // Don't exit - let the server try to recover
        if (error.code === 'EADDRINUSE') {
          console.error('❌ Port is already in use');
          process.exit(1);
        }
      });
      
      // Monitor connection events
      server.on('connection', (socket) => {
        // Set socket timeout to prevent hanging connections
        socket.setTimeout(120000); // 2 minutes
        socket.on('timeout', () => {
          console.warn('⚠️  Socket timeout - closing connection');
          socket.destroy();
        });
      });
      
      // Store server reference for graceful shutdown
      global.server = server;
      
      return; // Success - exit retry loop
    } catch (error) {
      console.error(`❌ Attempt ${attempt}/${MAX_RETRIES} failed:`, error.message);
      
      if (attempt < MAX_RETRIES) {
        console.log(`⏳ Retrying in ${RETRY_DELAY / 1000} seconds...`);
        await new Promise(resolve => setTimeout(resolve, RETRY_DELAY));
      } else {
        console.error('❌ Failed to start server after all retries');
        console.error('❌ Please check:');
        console.error('   1. Database is running and accessible');
        console.error('   2. Database credentials are correct');
        console.error('   3. Database exists and is initialized');
        process.exit(1);
      }
    }
  }
}

// Handle unhandled promise rejections - CRITICAL: Prevent server crashes
process.on('unhandledRejection', (reason, promise) => {
  console.error('⚠️  Unhandled Rejection at:', promise);
  console.error('⚠️  Reason:', reason);
  
  // Log stack trace if available
  if (reason && reason.stack) {
    console.error('⚠️  Stack:', reason.stack);
  }
  
  // Don't exit - log and continue to keep server running
  // Only exit for critical database connection errors
  if (reason && (reason.code === 'ECONNREFUSED' || reason.code === 'ENOTFOUND')) {
    console.error('⚠️  Database connection error - will retry on next request');
  }
});

// Handle uncaught exceptions - CRITICAL: Prevent server crashes
process.on('uncaughtException', (error) => {
  console.error('❌ Uncaught Exception:', error);
  console.error('❌ Stack:', error.stack);
  
  // Only exit for critical errors that cannot be recovered
  if (error.code === 'EADDRINUSE') {
    console.error('❌ Port is already in use. Please stop the existing server or use a different port.');
    process.exit(1);
  }
  
  // For other errors, log and continue - don't crash the server
  console.error('⚠️  Server will continue running despite error');
});

startServer();

// Graceful shutdown
async function gracefulShutdown(signal) {
  console.log(`\n🛑 Received ${signal} - Starting graceful shutdown...`);
  
  // Close HTTP server first (stop accepting new connections)
  if (global.server) {
    return new Promise((resolve) => {
      global.server.close(() => {
        console.log('✅ HTTP server closed');
        resolve();
      });
      
      // Force close after 10 seconds
      setTimeout(() => {
        console.log('⚠️  Forcing server close after timeout');
        resolve();
      }, 10000);
    }).then(async () => {
      // Close database connections
      try {
        await pool.end();
        console.log('✅ Database connections closed');
      } catch (error) {
        console.error('⚠️  Error closing database connection:', error);
      }
      
      // Close Redis connection
      try {
        if (redisClient.isOpen) {
          await redisClient.quit();
          console.log('✅ Redis connection closed');
        }
      } catch (error) {
        console.error('⚠️  Error closing Redis connection:', error);
      }
      
      console.log('✅ Graceful shutdown complete');
      process.exit(0);
    });
  } else {
    // If server not started yet, just close connections
    try {
      await pool.end();
    } catch (error) {
      console.error('Error closing database connection:', error);
    }
    
    try {
      if (redisClient.isOpen) {
        await redisClient.quit();
      }
    } catch (error) {
      console.error('Error closing Redis connection:', error);
    }
    
    process.exit(0);
  }
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

