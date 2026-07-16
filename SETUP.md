# BizTracker Setup Guide

## Prerequisites

- Node.js 20+ installed
- Docker and Docker Compose installed (recommended)
- PostgreSQL 16+ (if not using Docker)
- Redis 7+ (if not using Docker)

## Quick Start with Docker

1. **Clone or navigate to the project directory**

2. **Set up environment variables:**
   ```bash
   cp backend/.env.example backend/.env
   cp frontend/.env.example frontend/.env
   ```

3. **Update backend/.env with your configuration:**
   ```env
   NODE_ENV=development
   PORT=5000
   DB_HOST=postgres
   DB_PORT=5432
   DB_NAME=biztracker
   DB_USER=postgres
   DB_PASSWORD=postgres
   REDIS_URL=redis://redis:6379
   JWT_SECRET=your_jwt_secret_change_in_production
   JWT_EXPIRES_IN=7d
   CORS_ORIGIN=http://localhost:3000
   ```

4. **Update frontend/.env:**
   ```env
   REACT_APP_API_URL=http://localhost:5000/api
   REACT_APP_APP_NAME=BizTracker
   ```

5. **Start all services:**
   ```bash
   docker-compose up -d
   ```

6. **Run database migrations:**
   ```bash
   docker-compose exec backend npm run migrate
   ```

7. **Seed default user:**
   ```bash
   docker-compose exec backend npm run seed
   ```

8. **Access the application:**
   - Frontend: http://localhost:3000
   - Backend API: http://localhost:5000/api
   - Health Check: http://localhost:5000/health

## Local Development (Without Docker)

### Backend Setup

1. **Install dependencies:**
   ```bash
   cd backend
   npm install
   ```

2. **Set up PostgreSQL database:**
   - Create database: `CREATE DATABASE biztracker;`
   - Update `.env` with your database credentials

3. **Set up Redis:**
   - Install and start Redis server
   - Update `.env` with your Redis URL

4. **Run migrations:**
   ```bash
   npm run migrate
   ```

5. **Seed default user:**
   ```bash
   npm run seed
   ```

6. **Start the backend:**
   ```bash
   npm run dev
   ```

### Frontend Setup

1. **Install dependencies:**
   ```bash
   cd frontend
   npm install
   ```

2. **Start the frontend:**
   ```bash
   npm start
   ```

## Default Login Credentials

- **Phone**: 7892217824
- **Password**: 123456 (Manager role)

## Database Schema

The database schema is automatically created when you run migrations. It includes:

- Users table with role-based authentication
- Daily Business records
- Stock Categories and Brands
- Liter Statements
- Activity Logs
- Roles and Permissions

## API Endpoints

### Authentication
- `POST /api/auth/login` - User login
- `POST /api/auth/logout` - User logout
- `GET /api/auth/me` - Get current user

### Users
- `GET /api/users` - Get all users (requires permission)
- `POST /api/users` - Create user (requires permission)
- `PUT /api/users/:id` - Update user (requires permission)
- `DELETE /api/users/:id` - Delete user (requires permission)

### Daily Business
- `GET /api/daily-business` - Get records
- `POST /api/daily-business` - Create record
- `PUT /api/daily-business/:id` - Update record
- `DELETE /api/daily-business/:id` - Delete record

### Stock Check
- `GET /api/stock/categories` - Get all categories
- `GET /api/stock/brands` - Get all brands
- `POST /api/stock/check` - Create stock entry
- `GET /api/stock/entries` - Get stock entries

### Liter Statements
- `GET /api/liter-statements` - Get statements
- `POST /api/liter-statements` - Create statement
- `PUT /api/liter-statements/:id` - Update statement

### Reports
- `GET /api/reports/summary` - Business analytics KPIs + revenue/expense/profit trend
- `GET /api/reports/financial` - Income vs expenses table + category breakdown
- `GET /api/reports/stock` - Stock inventory, movement, low-stock flags + latest liter statement
- `GET /api/reports/monthly` - Monthly summary with month-over-month growth

## Troubleshooting

### Database Connection Issues
- Ensure PostgreSQL is running
- Check database credentials in `.env`
- Verify database exists

### Redis Connection Issues
- Ensure Redis is running
- Check Redis URL in `.env`
- Try: `redis-cli ping` to test connection

### Frontend Not Connecting to Backend
- Check `REACT_APP_API_URL` in frontend `.env`
- Verify backend is running on the correct port
- Check CORS settings in backend

### Permission Errors
- Default user has manager role
- Check user roles in database
- Verify JWT token is being sent with requests

## Production Deployment

For production deployment:

1. Update environment variables with production values
2. Use strong JWT secret
3. Enable HTTPS
4. Configure proper CORS origins
5. Set up database backups
6. Configure Redis persistence
7. Set up monitoring and logging

## Support

For issues or questions, please refer to the project documentation or create an issue in the repository.

