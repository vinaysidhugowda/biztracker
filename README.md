# BizTracker - Business Management System

A comprehensive business management system built with React.js, Node.js, PostgreSQL, and Redis.

## Tech Stack

- **Frontend**: React.js with Tailwind CSS
- **Backend**: Node.js with Express.js
- **Database**: PostgreSQL
- **Caching**: Redis
- **Containerization**: Docker & Docker Compose

## Features

1. User Authentication (Phone + Password, Role-based: Manager/Staff)
2. Dashboard with Calendar and Activity History
3. Daily Business Management (Income/Expense tracking)
4. Stock Check System (Multiple product categories)
5. Monthly Liter Statement (Alcohol inventory management)
6. User Management (CRUD operations)
7. Role-based Permissions System
8. Reports Generation

## Project Structure

```
biztracker/
├── frontend/                 # React application
├── backend/                  # Node.js/Express API
├── database/                 # SQL scripts & migrations
└── docker-compose.yml        # Docker Compose configuration
```

## Getting Started

### Prerequisites

- Docker and Docker Compose
- Node.js 18+ (for local development)
- PostgreSQL 14+ (for local development)
- Redis 7+ (for local development)

### Local Development with Docker

1. Clone the repository
2. Copy environment files:
   ```bash
   cp backend/.env.example backend/.env
   cp frontend/.env.example frontend/.env
   ```
3. Start all services:
   ```bash
   docker-compose up -d
   ```
4. Run database migrations:
   ```bash
   docker-compose exec backend npm run migrate
   ```
5. Access the application:
   - Frontend: http://localhost:3000
   - Backend API: http://localhost:5000/api

### Local Development without Docker

1. Start PostgreSQL and Redis services
2. Install dependencies:
   ```bash
   cd backend && npm install
   cd ../frontend && npm install
   ```
3. Set up environment variables (see .env.example files)
4. Run database migrations:
   ```bash
   cd backend && npm run migrate
   ```
5. Start backend:
   ```bash
   cd backend && npm run dev
   ```
6. Start frontend:
   ```bash
   cd frontend && npm start
   ```

## Default Login Credentials

- **Phone**: 7892217824
- **Password**: 123456 (Manager role)

## API Documentation

API endpoints are available at `/api` when the backend is running.

## License

MIT

