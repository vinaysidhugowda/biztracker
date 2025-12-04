require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');

const { pool } = require('./database/connection');
const redisClient = require('./database/redis');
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
  contentSecurityPolicy: false, // Disable CSP to prevent HTTPS upgrade issues
  upgradeInsecureRequests: false, // Don't upgrade HTTP to HTTPS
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
const RATE_LIMIT_MAX = parseInt(process.env.RATE_LIMIT_MAX || '100', 10);
const enableRateLimit = process.env.ENABLE_RATE_LIMIT !== 'false' && isProduction;

if (enableRateLimit) {
  const limiter = rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    max: RATE_LIMIT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    // Allow unlimited auth attempts from same IP so local testing isn't blocked
    skip: (req) => req.path.startsWith('/api/auth/login')
  });
  app.use('/api/', limiter);
}

// Body parsing middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Logging
if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
}

// Health check
app.get('/health', async (req, res) => {
  try {
    // Check database connection
    await pool.query('SELECT 1');
    // Check Redis connection
    await redisClient.ping();
    res.status(200).json({ 
      status: 'ok', 
      database: 'connected',
      redis: 'connected'
    });
  } catch (error) {
    res.status(500).json({ 
      status: 'error', 
      message: error.message 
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
  console.error('[ERROR HANDLER]', err.stack || err);
  const statusCode = err.status || err.statusCode || 500;
  const message = err.message || 'Internal Server Error';
  
  res.status(statusCode).json({
    error: message,
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack, details: err })
  });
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

// Start server
async function startServer() {
  try {
    // Test database connection
    await pool.query('SELECT NOW()');

    // Test Redis connection (non-blocking - app can run without Redis)
    try {
      await redisClient.ping();
    } catch (redisError) {
      console.warn('⚠ Redis connection failed, continuing without Redis:', redisError.message);
      console.warn('⚠ Some features may be limited');
    }

    app.listen(PORT, () => {
      if (process.env.NODE_ENV !== 'production') {
        console.log(`Server running on port ${PORT}`);
      }
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

startServer();

// Graceful shutdown
async function gracefulShutdown(signal) {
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

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

