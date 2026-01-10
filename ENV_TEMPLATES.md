# Environment Variable Templates

## Frontend .env.production
Create `frontend/.env.production` file with:
```
REACT_APP_API_URL=/api
REACT_APP_APP_NAME=BizTracker
REACT_APP_ENABLE_SERVICE_WORKER=true
NODE_ENV=production
```

## Frontend .env.development
Create `frontend/.env.development` file with:
```
REACT_APP_API_URL=http://localhost:5000/api
REACT_APP_APP_NAME=BizTracker
REACT_APP_ENABLE_SERVICE_WORKER=false
NODE_ENV=development
```

## Backend .env
Create `backend/.env` file with:
```
NODE_ENV=production
PORT=5000
PROTOCOL=https
HTTPS=true

# Database
DB_HOST=localhost
DB_PORT=5432
DB_NAME=biztracker
DB_USER=postgres
DB_PASSWORD=your_secure_password

# Redis (Optional)
REDIS_URL=redis://localhost:6379

# JWT
JWT_SECRET=your_very_long_random_secret_string_here
JWT_EXPIRES_IN=7d

# CORS - Set to your production domain
CORS_ORIGIN=https://biztracker.duckdns.org

# Rate Limiting
ENABLE_RATE_LIMIT=true
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX=5000
```

## Important Notes:
1. **For production with same server**: Use `REACT_APP_API_URL=/api` (relative path)
2. **For production with separate servers**: Use full URL like `REACT_APP_API_URL=https://your-backend-domain.com/api`
3. **CORS_ORIGIN** must match your frontend domain exactly
4. **JWT_SECRET** should be a long random string (generate with: `openssl rand -base64 32`)
