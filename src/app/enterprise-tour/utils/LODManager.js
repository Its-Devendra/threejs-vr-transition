/**
 * Level of Detail (LOD) Manager for Panorama Rendering
 * ===================================================
 *
 * Manages dynamic resolution levels for smooth panorama transitions.
 * Provides progressive quality enhancement without additional network requests.
 */

import { PANORAMA_TOUR_CONFIG } from '../config';

export class LODManager {
  constructor() {
    this.levels = PANORAMA_TOUR_CONFIG.panorama.lod.levels;
    this.currentLevel = null;
    this.targetLevel = null;
    this.transitionStartTime = null;
    this.transitionDuration = PANORAMA_TOUR_CONFIG.panorama.lod.transitionDuration;
    this.onLevelChange = null;
    this.storedLODs = new Map(); // Cache processed LOD levels
  }

  /**
   * Get LOD level by name
   * @param {string} levelName - Name of the LOD level
   * @returns {Object|null} - LOD level configuration
   */
  getLevel(levelName) {
    return this.levels.find(level => level.name === levelName) || null;
  }

  /**
   * Set current LOD level
   * @param {string} levelName - Target LOD level name
   * @param {boolean} smoothTransition - Whether to animate the transition
   */
  setLevel(levelName, smoothTransition = true) {
    const targetLevel = this.getLevel(levelName);
    if (!targetLevel) {
      console.warn(`⚠️ LOD level '${levelName}' not found`);
      return;
    }

    if (this.currentLevel?.name === levelName) {
      return; // Already at target level
    }

    this.targetLevel = targetLevel;

    if (!smoothTransition || !this.currentLevel) {
      // Immediate transition
      this.currentLevel = targetLevel;
      this.transitionStartTime = null;
      this.notifyLevelChange();
    } else {
      // Smooth transition
      this.transitionStartTime = Date.now();
      this.startTransition();
    }
  }

  /**
   * Start smooth LOD transition
   */
  startTransition() {
    if (!this.transitionStartTime || !this.targetLevel) return;

    const animate = () => {
      const elapsed = Date.now() - this.transitionStartTime;
      const progress = Math.min(elapsed / this.transitionDuration, 1);

      // Smoothstep easing for quality transition
      const easedProgress = progress * progress * (3 - 2 * progress);

      if (progress >= 1) {
        this.currentLevel = this.targetLevel;
        this.targetLevel = null;
        this.transitionStartTime = null;
        this.notifyLevelChange();
      } else {
        // Interpolate between current and target levels for smooth transition
        this.notifyLevelChange(easedProgress);
        requestAnimationFrame(animate);
      }
    };

    requestAnimationFrame(animate);
  }

  /**
   * Get current LOD settings (handles transitions)
   * @returns {Object} - Current LOD settings
   */
  getCurrentSettings() {
    if (!this.targetLevel || !this.currentLevel || !this.transitionStartTime) {
      return this.currentLevel || this.getLevel(PANORAMA_TOUR_CONFIG.panorama.lod.startLevel);
    }

    // During transition, interpolate settings
    const elapsed = Date.now() - this.transitionStartTime;
    const progress = Math.min(elapsed / this.transitionDuration, 1);
    const easedProgress = progress * progress * (3 - 2 * progress);

    return {
      name: this.targetLevel.name,
      maxFaceSize: Math.round(
        this.currentLevel.maxFaceSize +
        (this.targetLevel.maxFaceSize - this.currentLevel.maxFaceSize) * easedProgress
      ),
      jpegQuality: this.currentLevel.jpegQuality +
        (this.targetLevel.jpegQuality - this.currentLevel.jpegQuality) * easedProgress,
      transitionDelay: this.targetLevel.transitionDelay
    };
  }

  /**
   * Process image at specific LOD level
   * @param {Image} sourceImage - Source image to process
   * @param {Object} lodLevel - LOD level configuration
   * @returns {Object} - Processed cube face data URLs
   */
  processImageAtLOD(sourceImage, lodLevel) {
    const cacheKey = `${sourceImage.src}_${lodLevel.name}`;

    if (this.storedLODs.has(cacheKey)) {
      return this.storedLODs.get(cacheKey);
    }

    console.log(`🔄 Processing image at LOD level: ${lodLevel.name} (${lodLevel.maxFaceSize}px, quality: ${(lodLevel.jpegQuality * 100).toFixed(0)}%)`);

    // Detect format and calculate face dimensions
    const aspectRatio = sourceImage.width / sourceImage.height;
    let faceWidth, faceHeight;

    if (aspectRatio >= 5) {
      faceWidth = sourceImage.width / 6;
      faceHeight = sourceImage.height;
    } else {
      faceWidth = sourceImage.width / 3;
      faceHeight = sourceImage.height / 2;
    }

    // Calculate scale for target LOD
    const maxFaceSize = lodLevel.maxFaceSize;
    let scale = 1;
    if (faceWidth > maxFaceSize || faceHeight > maxFaceSize) {
      scale = maxFaceSize / Math.max(faceWidth, faceHeight);
    }

    const targetWidth = Math.floor(sourceImage.width * scale);
    const targetHeight = Math.floor(sourceImage.height * scale);
    faceWidth = Math.floor(faceWidth * scale);
    faceHeight = Math.floor(faceHeight * scale);

    // Downsample if needed
    let processingImage = sourceImage;
    if (scale < 1) {
      const tempCanvas = document.createElement('canvas');
      tempCanvas.width = targetWidth;
      tempCanvas.height = targetHeight;
      const tempCtx = tempCanvas.getContext('2d', {
        willReadFrequently: false,
        alpha: false,
        desynchronized: true
      });

      tempCtx.imageSmoothingEnabled = true;
      tempCtx.imageSmoothingQuality = 'medium';
      tempCtx.drawImage(sourceImage, 0, 0, targetWidth, targetHeight);
      processingImage = tempCanvas;
    }

    // Extract faces with LOD-specific quality
    const faceConfigs = aspectRatio >= 5
      ? [
          [0 * faceWidth, 0, false, false, 0],
          [1 * faceWidth, 0, false, false, 0],
          [3 * faceWidth, 0, false, false, 90],
          [2 * faceWidth, 0, false, false, -90],
          [4 * faceWidth, 0, false, false, 0],
          [5 * faceWidth, 0, false, false, 0]
        ]
      : [
          [2 * faceWidth, 1 * faceHeight],
          [0 * faceWidth, 1 * faceHeight],
          [2 * faceWidth, 0 * faceHeight],
          [0 * faceWidth, 0 * faceHeight],
          [1 * faceWidth, 0 * faceHeight],
          [1 * faceWidth, 1 * faceHeight]
        ];

    const cubemapUrls = faceConfigs.map(config => this.extractFace(processingImage, ...config, faceWidth, faceHeight, lodLevel.jpegQuality));

    const result = { cubemapUrls, faceWidth, faceHeight };
    this.storedLODs.set(cacheKey, result);

    return result;
  }

  /**
   * Extract a single face from the panorama
   * @param {Image|Canvas} sourceImage - Source image
   * @param {number} sourceX - X offset in source
   * @param {number} sourceY - Y offset in source
   * @param {boolean} flipH - Flip horizontally
   * @param {boolean} flipV - Flip vertically
   * @param {number} rotate - Rotation degrees
   * @param {number} faceWidth - Target face width
   * @param {number} faceHeight - Target face height
   * @param {number} quality - JPEG quality (0-1)
   * @returns {string} - Data URL of extracted face
   */
  extractFace(sourceImage, sourceX, sourceY, flipH, flipV, rotate, faceWidth, faceHeight, quality) {
    const canvas = document.createElement('canvas');
    canvas.width = faceWidth;
    canvas.height = faceHeight;
    const ctx = canvas.getContext('2d', {
      willReadFrequently: false,
      alpha: false,
      desynchronized: true
    });

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'medium';

    ctx.save();
    ctx.translate(faceWidth / 2, faceHeight / 2);

    if (rotate !== 0) {
      ctx.rotate((rotate * Math.PI) / 180);
    }

    const scaleX = flipH ? -1 : 1;
    const scaleY = flipV ? -1 : 1;
    ctx.scale(scaleX, scaleY);

    ctx.drawImage(
      sourceImage,
      sourceX, sourceY, faceWidth, faceHeight,
      -faceWidth / 2, -faceHeight / 2, faceWidth, faceHeight
    );

    ctx.restore();

    return canvas.toDataURL('image/jpeg', quality);
  }

  /**
   * Set level change callback
   * @param {Function} callback - Callback function(level, progress)
   */
  setLevelChangeCallback(callback) {
    this.onLevelChange = callback;
  }

  /**
   * Notify listeners of level change
   * @param {number} progress - Transition progress (0-1), null for immediate
   */
  notifyLevelChange(progress = null) {
    if (this.onLevelChange) {
      this.onLevelChange(this.currentLevel, progress);
    }
  }

  /**
   * Reset LOD manager state
   */
  reset() {
    this.currentLevel = null;
    this.targetLevel = null;
    this.transitionStartTime = null;
    this.storedLODs.clear();
  }

  /**
   * Get all available LOD levels
   * @returns {Array} - Array of LOD level configurations
   */
  getAvailableLevels() {
    return [...this.levels];
  }
}

export default LODManager;
