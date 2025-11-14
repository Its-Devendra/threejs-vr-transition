/**
 * Enterprise VR Tour - Performance-Optimized Logger
 * =================================================
 * 
 * Conditional logging that automatically disables in production
 * to improve performance.
 */

const isDevelopment = process.env.NODE_ENV === 'development';
const DEBUG_ENABLED = isDevelopment || (typeof window !== 'undefined' && window.location.search.includes('debug=true'));

/**
 * Performance-optimized logger
 * Only logs in development or when debug=true is in URL
 */
export const logger = {
  log: DEBUG_ENABLED ? console.log.bind(console) : () => {},
  warn: console.warn.bind(console), // Always show warnings
  error: console.error.bind(console), // Always show errors
  info: DEBUG_ENABLED ? console.info.bind(console) : () => {},
  debug: DEBUG_ENABLED ? console.debug.bind(console) : () => {},
  
  // Performance-aware logging (only in verbose mode or development)
  verbose: (DEBUG_ENABLED || (typeof window !== 'undefined' && window.location.search.includes('verbose=true'))) 
    ? console.log.bind(console) 
    : () => {}
};

export default logger;

