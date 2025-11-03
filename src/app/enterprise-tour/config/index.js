/**
 * Enterprise VR Tour - Configuration
 * ===================================
 * 
 * Centralized configuration for the enterprise VR tour system.
 * Contains all settings, paths, and constants.
 */

/**
 * Default panorama tour configuration
 */
export const PANORAMA_TOUR_CONFIG = {
  // Camera animation settings
  camera: {
    animationDuration: 2000,      // ms
    fadeStartDelay: 1500,         // ms
    fadeDuration: 500,            // ms
    easingFunction: 'easeInOutCubic'
  },
  
  // Coordinate system settings
  coordinateSystem: {
    source: 'Z-up',
    target: 'Y-up'
  },
  
  // Camera orientation settings
  orientation: {
    mode: 'unified', // 'unified', 'lookAt', 'quaternion'
    useOriginalQuaternion: true,
    horizonLevel: true,
    lookAtBuilding: false
  },
  
  // Building settings
  building: {
    center: { x: 0, y: 0, z: 0 },
    scale: 1.0,
    autoFit: true
  },
  
  // Hotspot settings
  hotspot: {
    radius: 3,
    color: 0x00ff00,
    emissiveColor: 0x004400,
    opacity: 0.9,
    pulseSpeed: 2
  },
  
  // Panorama settings
  panorama: {
    crossOrigin: 'anonymous',
    loadingTimeout: 2000,
    cubemapFormat: 'auto' // 'auto', 'horizontal', 'cross'
  },
  
  // UI settings
  ui: {
    transitionDuration: 500,     // ms
    showAxesHelper: true,
    axesHelperSize: 50,
    showHotspotLabels: true
  },
  
  // Debug settings
  debug: {
    enabled: process.env.NODE_ENV === 'development',
    logLevel: 'verbose', // 'none', 'error', 'warning', 'verbose'
    showRaycasterDebug: false
  }
};

/**
 * Easing functions
 */
export const EASING_FUNCTIONS = {
  /**
   * Ease in-out cubic function
   * @param {number} t - Progress (0 to 1)
   * @returns {number} - Eased value
   */
  easeInOutCubic(t) {
    return t < 0.5 
      ? 4 * t * t * t 
      : 1 - Math.pow(-2 * t + 2, 3) / 2;
  },
  
  /**
   * Linear easing
   */
  linear(t) {
    return t;
  },
  
  /**
   * Ease out cubic function
   */
  easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }
};

/**
 * Get configuration with overrides
 * @param {Object} overrides - Configuration overrides
 * @returns {Object} - Merged configuration
 */
export function getConfig(overrides = {}) {
  return {
    ...PANORAMA_TOUR_CONFIG,
    ...overrides
  };
}

/**
 * Get easing function by name
 * @param {string} name - Easing function name
 * @returns {Function} - Easing function
 */
export function getEasingFunction(name) {
  return EASING_FUNCTIONS[name] || EASING_FUNCTIONS.easeInOutCubic;
}

export default PANORAMA_TOUR_CONFIG;

