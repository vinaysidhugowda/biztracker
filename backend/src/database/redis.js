const redis = require('redis');
require('dotenv').config();

let isRedisConnected = false;
const redisClient = redis.createClient({
  url: process.env.REDIS_URL || 'redis://localhost:6379',
  socket: {
    reconnectStrategy: (retries) => {
      if (retries > 10) {
        console.warn('⚠️  Redis: Too many reconnection attempts, continuing without Redis');
        return false; // Stop reconnecting
      }
      return Math.min(retries * 100, 3000);
    },
    connectTimeout: 5000
  }
});

redisClient.on('error', (err) => {
  console.error('⚠️  Redis Client Error:', err.message);
  isRedisConnected = false;
});

redisClient.on('connect', () => {
  isRedisConnected = true;
});

redisClient.on('ready', () => {
  isRedisConnected = true;
  console.log('✅ Redis connected successfully');
});

redisClient.on('reconnecting', () => {
  isRedisConnected = false;
});

redisClient.on('end', () => {
  isRedisConnected = false;
});

// Connect with better error handling
redisClient.connect().catch((err) => {
  console.warn('⚠️  Failed to connect to Redis:', err.message);
  console.warn('⚠️  Application will continue without Redis (some features may be limited)');
  isRedisConnected = false;
  // Don't exit process - let the app continue without Redis
});

// Helper function to check if Redis is available
const isRedisAvailable = () => {
  return isRedisConnected && redisClient.isOpen;
};

// Safe Redis wrapper functions that handle errors gracefully
const safeRedisOperation = async (operation, fallback = null) => {
  try {
    if (!isRedisAvailable()) {
      return fallback;
    }
    return await operation();
  } catch (error) {
    console.warn('⚠️  Redis operation failed (non-fatal):', error.message);
    isRedisConnected = false;
    return fallback;
  }
};

// Safe wrappers for common Redis operations
const safeGet = async (key) => {
  return safeRedisOperation(async () => await redisClient.get(key), null);
};

const safeSetEx = async (key, seconds, value) => {
  return safeRedisOperation(async () => await redisClient.setEx(key, seconds, value), false);
};

const safeDel = async (key) => {
  return safeRedisOperation(async () => await redisClient.del(key), 0);
};

const safePing = async () => {
  return safeRedisOperation(async () => {
    const result = await redisClient.ping();
    isRedisConnected = true;
    return result;
  }, false);
};

module.exports = redisClient;
module.exports.isRedisAvailable = isRedisAvailable;
module.exports.safeGet = safeGet;
module.exports.safeSetEx = safeSetEx;
module.exports.safeDel = safeDel;
module.exports.safePing = safePing;

