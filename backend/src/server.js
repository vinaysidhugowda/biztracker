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
  contentSecurityPolicy: isProduction ? {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://cdnjs.cloudflare.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com", "https://cdnjs.cloudflare.com"],
      scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'"],
      imgSrc: ["'self'", "data:", "blob:"],
    },
  } : false,
}));
app.use(cors({
  origin: process.env.CORS_ORIGIN || 'http://localhost:3000',
  credentials: true
}));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100 // limit each IP to 100 requests per windowMs
});
app.use('/api/', limiter);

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

// Serve static files from React app (ADD THIS CODE)
const path = require('path');
app.use(express.static(path.join(__dirname, '../../frontend/build')));

// Serve React app for all non-API routes (ADD THIS CODE)
app.get('*', (req, res) => {
  if (!req.path.startsWith('/api')) {
    res.sendFile(path.join(__dirname, '../../frontend/build/index.html'));
  }
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('[ERROR HANDLER]', err.stack || err);
  const statusCode = err.status || err.statusCode || 500;
  const message = err.message || 'Internal Server Error';
  
  res.status(statusCode).json({
    error: message,
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack, details: err })
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// Start server
async function startServer() {
  try {
    // Test database connection
    await pool.query('SELECT NOW()');
    console.log('✓ Database connected');

    // Test Redis connection (non-blocking - app can run without Redis)
    try {
      await redisClient.ping();
      console.log('✓ Redis connected');
    } catch (redisError) {
      console.warn('⚠ Redis connection failed, continuing without Redis:', redisError.message);
      console.warn('⚠ Some features may be limited');
    }

    app.listen(PORT, () => {
      console.log(`✓ Server running on port ${PORT}`);
      console.log(`✓ Environment: ${process.env.NODE_ENV}`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

startServer();

// Graceful shutdown
async function gracefulShutdown(signal) {
  console.log(`${signal} received, shutting down gracefully...`);
  try {
    await pool.end();
    console.log('✓ Database connection closed');
  } catch (error) {
    console.error('Error closing database connection:', error);
  }
  
  try {
    if (redisClient.isOpen) {
      await redisClient.quit();
      console.log('✓ Redis connection closed');
    }
  } catch (error) {
    console.error('Error closing Redis connection:', error);
  }
  
  process.exit(0);
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

