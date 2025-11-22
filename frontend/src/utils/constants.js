/**
 * API Base URL
 * Falls back to localhost if REACT_APP_API_URL is not set
 */
export const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000/api';

