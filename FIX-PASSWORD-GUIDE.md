# 🔧 How to Fix PostgreSQL Password Issue

## Option 1: EASIEST - Temporarily Allow Passwordless Connection (Recommended)

This allows you to connect without a password, then reset it.

### Steps:

1. **Open pg_hba.conf file** (usually at):
   ```
   C:\Program Files\PostgreSQL\18\data\pg_hba.conf
   ```
   OR
   ```
   C:\Program Files\PostgreSQL\17\data\pg_hba.conf
   ```

2. **Find this line** (should be near the top):
   ```
   host    all             all             127.0.0.1/32            scram-sha-256
   ```

3. **Change it to** (replace `scram-sha-256` with `trust`):
   ```
   host    all             all             127.0.0.1/32            trust
   ```

4. **Also find and change this line**:
   ```
   # IPv4 local connections:
   host    all             all             127.0.0.1/32            scram-sha-256
   ```
   To:
   ```
   host    all             all             127.0.0.1/32            trust
   ```

5. **Save the file**

6. **Restart PostgreSQL service**:
   ```powershell
   Restart-Service postgresql-x64-18
   ```
   OR if you have version 17:
   ```powershell
   Restart-Service postgresql-x64-17
   ```

7. **Now reset the password**:
   ```powershell
   & "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -c "ALTER USER postgres PASSWORD 'postgres';"
   ```
   (It won't ask for password now)

8. **Change pg_hba.conf back to scram-sha-256** (for security)

9. **Restart PostgreSQL again**

10. **Update your .env file** (already set to 'postgres'):
   ```powershell
   # Already done, but verify:
   Get-Content backend\.env | Select-String "DB_PASSWORD"
   ```

11. **Now test**:
   ```powershell
   cd backend
   npm run migrate
   npm run seed
   ```

---

## Option 2: Find Your Current Password

### Try these locations:

1. **Check pgAdmin**:
   - Open pgAdmin 4 from Start Menu
   - Right-click PostgreSQL server → Properties → Connection tab
   - Check saved password

2. **Check Windows Credential Manager**:
   - Press `Win + R`, type `control /name Microsoft.CredentialManager`
   - Look for PostgreSQL entries

3. **Check installation documentation**:
   - Where you saved installation notes
   - Installation email/documentation

4. **Check pgpass.conf file**:
   - Location: `%APPDATA%\postgresql\pgpass.conf`
   - Open with Notepad
   - Check for password

---

## Option 3: If You Have pgAdmin Installed

1. Open **pgAdmin 4**
2. Connect to PostgreSQL server (use saved password)
3. Right-click **postgres** user → **Properties**
4. Go to **Definition** tab
5. Set new password to: `postgres`
6. Click **Save**

Then update .env:
```powershell
(Get-Content backend\.env) -replace "DB_PASSWORD=.*", "DB_PASSWORD=postgres" | Set-Content backend\.env
```

---

## Option 4: Quick Manual Update

If you find/know your password, just update the .env file:

```powershell
# Replace YOUR_PASSWORD with your actual password
(Get-Content backend\.env) -replace "DB_PASSWORD=.*", "DB_PASSWORD=YOUR_PASSWORD" | Set-Content backend\.env
```

Then test:
```powershell
cd backend
npm run migrate
```

---

## ✅ Once Password is Fixed:

Run these commands:
```powershell
cd backend
npm run migrate    # Creates database tables
npm run seed       # Creates default user
npm start          # Starts the server
```

---

**Need help?** Tell me which option you want to try, and I'll guide you through it step by step!

