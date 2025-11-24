/**
 * API Base URL
 * Falls back to same origin if REACT_APP_API_URL is not set
 * This works when frontend is served from the same server as the backend
 */
const getApiUrl = () => {
  if (process.env.REACT_APP_API_URL) {
    return process.env.REACT_APP_API_URL;
  }
  
  // If running in browser, use same origin
  if (typeof window !== 'undefined') {
    const origin = window.location.origin;
    return `${origin}/api`;
  }
  
  // Fallback for server-side rendering or build time
  return 'http://localhost:5000/api';
};

export const API_URL = getApiUrl();

