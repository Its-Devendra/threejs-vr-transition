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
    cubemapFormat: 'auto', // 'auto', 'horizontal', 'cross'
    // Level of Detail settings for dynamic resolution
    lod: {
      levels: [
        { name: 'ultra_low', maxFaceSize: 128, jpegQuality: 0.2, transitionDelay: 0 },      // Instant canvas display
        { name: 'low', maxFaceSize: 256, jpegQuality: 0.4, transitionDelay: 900 },          // First quality bump
        { name: 'medium', maxFaceSize: 384, jpegQuality: 0.6, transitionDelay: 1800 },      // Second quality bump
        { name: 'high', maxFaceSize: 640, jpegQuality: 0.75, transitionDelay: 2800 },
        { name: 'ultra_high', maxFaceSize: 896, jpegQuality: 0.82, transitionDelay: 3800 },  // Final polish
        // { name: 'ultra_highest', maxFaceSize: 1024, jpegQuality: 1, transitionDelay: 4800 }  // Final polish
      ],
      transitionDuration: 600, // ms for LOD level transitions
      startLevel: 'ultra_low', // Initial LOD level during transitions
      finalLevel: 'ultra_high' // Final LOD level after transition completes
    }
  },

  // Scene rendering settings
  scene: {
    antialias: true,
    pixelRatioCap: 1.5,
    enableShadows: true,
    shadowQuality: 'medium', // 'low' | 'medium' | 'high'
    pauseRenderWhenHidden: true,
    hotspotUpdateHz: 30
  },
  
  // UI settings
  ui: {
    transitionDuration: 800,     // ms - increased for smoother overlap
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

