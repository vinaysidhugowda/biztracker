<!-- 75f2ee80-58b0-42af-9892-80cee70e7258 a6e44fc9-2054-4bf3-b20e-d4e640acfad7 -->
# Fix HTTPS Upgrade Issue for Static Assets

## Problem

Browser is trying to load static files via HTTPS (`https://43.205.232.202:5000/static/...`) but server only supports HTTP, causing `ERR_SSL_PROTOCOL_ERROR`.

## Solution Steps

### 1. Check and fix React build configuration

- File: `frontend/package.json`
- Add `"homepage": "http://43.205.232.202:5000"` to prevent absolute HTTPS URLs in build
- Or set `PUBLIC_URL=http://43.205.232.202:5000` during build

### 2. Verify built index.html on server

- Check: `~/biztracker/frontend/build/index.html`
- Ensure no `upgrade-insecure-requests` meta tag exists
- Ensure no `Content-Security-Policy` forcing HTTPS

### 3. Rebuild frontend with correct configuration

- Run: `cd ~/biztracker/frontend && PUBLIC_URL=http://43.205.232.202:5000 CI=false GENERATE_SOURCEMAP=false npm run build`
- This ensures all asset URLs use HTTP protocol

### 4. Add meta tag to prevent HTTPS upgrade (if needed)

- File: `frontend/public/index.html`
- Add: `<meta http-equiv="Content-Security-Policy" content="block-all-mixed-content">` (prevents mixed content but allows HTTP)

### 5. Clear browser HSTS cache

- User action: Open `chrome://net-internals/#hsts`
- Delete domain: `43.205.232.202`
- Also delete: `43.205.130.32` (old IP)

### 6. Restart PM2 and test

- Run: `pm2 restart biztracker --update-env`
- Test in incognito/private window
- Verify static files load via HTTP

## Files to Modify

- `frontend/package.json` - Add homepage configuration
- `frontend/public/index.html` - Add CSP meta tag if needed
- Server: Rebuild frontend with PUBLIC_URL environment variable

## Expected Outcome

- Static files load via HTTP protocol
- No more `ERR_SSL_PROTOCOL_ERROR` in console
- Application loads correctly in browser