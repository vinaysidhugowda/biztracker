// Extracts the bearer token from the Authorization header.
// The app is header-only (no cookie-parser is installed/mounted), so this is
// the single source of truth for how a request's token is read.
function getTokenFromRequest(req) {
  return req.headers.authorization?.split(' ')[1] || null;
}

// Strip sensitive fields (anything password-related) before persisting a
// request body to activity_logs, so credentials are never stored in plaintext.
function redactSensitiveFields(body) {
  if (!body || typeof body !== 'object') return body;

  const redacted = { ...body };
  Object.keys(redacted).forEach(key => {
    if (/password/i.test(key)) {
      redacted[key] = '[REDACTED]';
    }
  });
  return redacted;
}

module.exports = { getTokenFromRequest, redactSensitiveFields };
