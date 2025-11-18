const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { body, validationResult } = require('express-validator');
const { pool } = require('../database/connection');
const redisClient = require('../database/redis');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || 'your_jwt_secret_change_in_production';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

// Login
router.post('/login',
  [
    body('phone').trim().isLength({ min: 10, max: 20 }).withMessage('Invalid phone number'),
    body('password').trim().isLength({ min: 1 }).withMessage('Password is required')
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { phone, password } = req.body;

      // Find user by phone
      const userResult = await pool.query(
        'SELECT id, name, phone, shop_name, roles, admin_password_hash, manager_password_hash, staff_password_hash, is_active FROM users WHERE phone = $1',
        [phone]
      );

      if (userResult.rows.length === 0) {
        return res.status(401).json({ error: 'Invalid phone number or password' });
      }

      const user = userResult.rows[0];

      if (!user.is_active) {
        return res.status(401).json({ error: 'Account is inactive' });
      }

      // Check password against admin, manager, or staff password
      const userRoles = Array.isArray(user.roles) ? user.roles : [];
      const isAdminLogin = userRoles.some(r => r.toLowerCase() === 'admin') && 
                           user.admin_password_hash && 
                           await bcrypt.compare(password, user.admin_password_hash);

      const isManagerLogin = userRoles.some(r => r.toLowerCase() === 'manager') && 
                             user.manager_password_hash && 
                             await bcrypt.compare(password, user.manager_password_hash);

      const isStaffLogin = userRoles.some(r => r.toLowerCase() === 'staff') && 
                           user.staff_password_hash && 
                           await bcrypt.compare(password, user.staff_password_hash);

      if (!isAdminLogin && !isManagerLogin && !isStaffLogin) {
        return res.status(401).json({ error: 'Invalid phone number or password' });
      }

      // Generate JWT token
      const token = jwt.sign(
        { userId: user.id, phone: user.phone, isAdmin: isAdminLogin, isManager: isManagerLogin },
        JWT_SECRET,
        { expiresIn: JWT_EXPIRES_IN }
      );

      // Store session in Redis
      await redisClient.setEx(`session:${user.id}`, 7 * 24 * 60 * 60, token);

      // Log activity
      await pool.query(
        'INSERT INTO activity_logs (user_id, action, module, details, ip_address, user_agent) VALUES ($1, $2, $3, $4, $5, $6)',
        [
          user.id,
          'LOGIN',
          'auth',
          JSON.stringify({ phone, loginType: isManagerLogin ? 'manager' : 'staff' }),
          req.ip || req.connection.remoteAddress,
          req.get('user-agent')
        ]
      );

      res.json({
        message: 'Login successful',
        token,
        user: {
          id: user.id,
          name: user.name,
          phone: user.phone,
          shop_name: user.shop_name,
          roles: user.roles,
          isAdmin: isAdminLogin,
          isManager: isManagerLogin
        }
      });
    } catch (error) {
      next(error);
    }
  }
);

// Logout
router.post('/logout', authenticate, async (req, res, next) => {
  try {
    const token = req.headers.authorization?.split(' ')[1] || req.cookies?.token;
    
    if (token) {
      // Blacklist token in Redis
      const decoded = jwt.decode(token);
      if (decoded && decoded.exp) {
        const ttl = decoded.exp - Math.floor(Date.now() / 1000);
        if (ttl > 0) {
          await redisClient.setEx(`blacklist:${token}`, ttl, '1');
        }
      }
      
      // Remove session
      await redisClient.del(`session:${req.user.id}`);
    }

    // Log activity
    await pool.query(
      'INSERT INTO activity_logs (user_id, action, module, details, ip_address, user_agent) VALUES ($1, $2, $3, $4, $5, $6)',
      [
        req.user.id,
        'LOGOUT',
        'auth',
        JSON.stringify({}),
        req.ip || req.connection.remoteAddress,
        req.get('user-agent')
      ]
    );

    res.json({ message: 'Logout successful' });
  } catch (error) {
    next(error);
  }
});

// Get current user
router.get('/me', authenticate, async (req, res, next) => {
  try {
    const userRoles = Array.isArray(req.user.roles) ? req.user.roles : [];
    const isAdmin = userRoles.some(r => r.toLowerCase() === 'admin');
    const isManager = userRoles.some(r => r.toLowerCase() === 'manager');
    
    res.json({
      user: {
        id: req.user.id,
        name: req.user.name,
        phone: req.user.phone,
        shop_name: req.user.shop_name,
        roles: req.user.roles,
        isAdmin,
        isManager
      }
    });
  } catch (error) {
    next(error);
  }
});

// Refresh token
router.post('/refresh', authenticate, async (req, res, next) => {
  try {
    const newToken = jwt.sign(
      { userId: req.user.id, phone: req.user.phone },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );

    await redisClient.setEx(`session:${req.user.id}`, 7 * 24 * 60 * 60, newToken);

    res.json({ token: newToken });
  } catch (error) {
    next(error);
  }
});

module.exports = router;

