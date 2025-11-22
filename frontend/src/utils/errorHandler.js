/**
 * Utility function to extract error message from axios error
 * @param {Error} error - The error object
 * @returns {string} - User-friendly error message
 */
export const getErrorMessage = (error) => {
  if (!error) return 'An unexpected error occurred';

  // Handle axios response errors
  if (error.response) {
    // Validation errors array
    if (error.response.data?.errors && Array.isArray(error.response.data.errors)) {
      return error.response.data.errors
        .map(err => err.msg || err.message || JSON.stringify(err))
        .join(', ');
    }
    
    // Single error message
    if (error.response.data?.error) {
      return typeof error.response.data.error === 'string'
        ? error.response.data.error
        : JSON.stringify(error.response.data.error);
    }
    
    // Generic message
    if (error.response.data?.message) {
      return error.response.data.message;
    }
    
    // HTTP status specific messages
    if (error.response.status === 401) {
      return 'Authentication failed. Please login again.';
    }
    if (error.response.status === 403) {
      return 'You do not have permission to perform this action.';
    }
    if (error.response.status === 404) {
      return 'Resource not found.';
    }
    if (error.response.status === 500) {
      return 'Server error. Please try again later.';
    }
  }
  
  // Network errors
  if (error.message) {
    return error.message;
  }
  
  return 'An unexpected error occurred';
};

/**
 * Format currency value to Indian Rupee format
 * @param {number|string} value - The value to format
 * @returns {string} - Formatted currency string
 */
export const formatRupee = (value) => {
  return '₹' + Number(value || 0).toFixed(2);
};

/**
 * Format date to readable format
 * @param {string|Date} dateString - The date to format
 * @returns {string} - Formatted date string
 */
export const formatDate = (dateString) => {
  return new Date(dateString).toLocaleDateString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
};

/**
 * Parse number safely, returning 0 for invalid values
 * @param {any} value - The value to parse
 * @returns {number} - Parsed number or 0
 */
export const parseNum = (value) => {
  const v = parseFloat(value);
  return isFinite(v) ? v : 0;
};

