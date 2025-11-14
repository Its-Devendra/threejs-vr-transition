/**
 * Enterprise VR Tour - Panorama Viewer Component
 * ===============================================
 * 
 * Enterprise-level panorama viewer with unified camera orientation.
 * Uses CameraOrientationManager for perfect alignment with 3D camera.
 */

'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import CameraOrientationManager from '../../utils/CameraOrientationManager';
import { preloadPanolens, preloadPanorama, getPreloadedImage } from '../../services/panoramaPreloader';
import { PANORAMA_TOUR_CONFIG } from '../../config';
import { logger } from '../../utils/logger';

export default function EnterprisePanoramaViewer({ panoramaNode, transitionProgress = 0, onExit, onReady, isTransitioning = false, isVisible = true }) {
  const panoramaRef = useRef(null);
  const viewerRef = useRef(null);
  const [isReady, setIsReady] = useState(false);
  const orientationManagerRef = useRef(null);
  const hasSignaledReadyRef = useRef(false);
  const isInitializingRef = useRef(false);

  // LOD (Level of Detail) state management
  const currentLodLevelRef = useRef(0);
  const lodTransitionTimeoutRef = useRef(null);
  const originalImageRef = useRef(null);
  const panoramaObjectRef = useRef(null);
  const cameraStateRef = useRef(null);
  const lodUpgradeScheduledRef = useRef(false);
  const panoramaReadyRef = useRef(false);
  const lodTexturesRef = useRef([]); // Store pre-generated textures for all LOD levels
  const lodTexturePromisesRef = useRef([]); // Promises for asynchronous texture generation

  // Panolens constructors (available after dynamic import)
  const panolensConstructorsRef = useRef(null);

  const signalReady = (force = false) => {
    if (!hasSignaledReadyRef.current || force) {
      hasSignaledReadyRef.current = true;
      setIsReady(true);
      if (onReady) {
        onReady();
      }
    } else {
      setIsReady(true);
    }
  };

  /**
   * Get current LOD level configuration
   */
  const getCurrentLodConfig = () => {
    return PANORAMA_TOUR_CONFIG.panorama.lod.levels[currentLodLevelRef.current];
  };

  /**
   * Get LOD level by name
   */
  const getLodLevelByName = (name) => {
    return PANORAMA_TOUR_CONFIG.panorama.lod.levels.findIndex(level => level.name === name);
  };

  /**
   * Initialize progressive texture generation.
   * Returns initial low-res textures and schedules higher LOD generation in idle time.
   */
  const initializeProgressiveTextures = async (originalImage) => {
    logger.verbose('🎨 Initializing progressive textures');

    const lodLevels = PANORAMA_TOUR_CONFIG.panorama.lod.levels;

    lodTexturesRef.current = [];
    lodTexturePromisesRef.current = [];

    // Create initial canvas-based textures for immediate display (async to avoid blocking)
    lodTexturesRef.current[0] = await createCanvasTextures(originalImage, lodLevels[0]);

    // Helper to schedule generation for a specific level
    const scheduleGeneration = (levelIndex) => {
      if (levelIndex >= lodLevels.length) return;
      if (lodTexturePromisesRef.current[levelIndex]) return; // already scheduled

      lodTexturePromisesRef.current[levelIndex] = new Promise((resolve) => {
        const generate = () => {
          logger.verbose(`📊 Generating image textures for LOD: ${lodLevels[levelIndex].name}`);
          createCubemapWithLod(originalImage, lodLevels[levelIndex], (urls) => {
            lodTexturesRef.current[levelIndex] = urls;
            logger.verbose(`✅ Generated ${urls.length} textures for ${lodLevels[levelIndex].name}`);
            resolve(urls);
            // Chain next generation
            scheduleGeneration(levelIndex + 1);
          });
        };

        // Use requestIdleCallback for better performance, with fallback
        if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
          window.requestIdleCallback(generate, { timeout: 1000 });
        } else {
          // Fallback: use setTimeout with small delay to avoid blocking
          setTimeout(generate, 50);
        }
      });
    };

    // Schedule generation starting from the next level
    scheduleGeneration(1);

    return lodTexturesRef.current[0];
  };

  /**
   * Create canvas-based ultra-low quality textures for instant display
   * (uses the real panorama image but heavily downsampled for speed)
   * Made async to avoid blocking main thread
   */
  const createCanvasTextures = async (originalImage, lodConfig) => {
    logger.verbose(`🎨 Creating canvas textures for ${lodConfig.name} using original image`);

    // Detect format (horizontal strip or cross)
    const aspectRatio = originalImage.width / originalImage.height;
    let faceWidth, faceHeight;

    if (aspectRatio >= 5) {
      faceWidth = originalImage.width / 6;
      faceHeight = originalImage.height;
    } else {
      faceWidth = originalImage.width / 3;
      faceHeight = originalImage.height / 2;
    }

    // Calculate target size for this LOD
    const scale = Math.min(1, lodConfig.maxFaceSize / Math.max(faceWidth, faceHeight));
    const targetWidth = Math.max(1, Math.floor(faceWidth * scale));
    const targetHeight = Math.max(1, Math.floor(faceHeight * scale));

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

    // Process faces with yielding to avoid blocking main thread
    // Use small chunks with yields between faces
    const processFace = (config, index) => {
      return new Promise((resolve) => {
        const process = () => {
          const canvas = document.createElement('canvas');
          canvas.width = targetWidth;
          canvas.height = targetHeight;
          const ctx = canvas.getContext('2d', { 
            alpha: false,
            willReadFrequently: false,
            desynchronized: true // Allow async rendering
          });

          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'low';

          ctx.save();
          ctx.translate(targetWidth / 2, targetHeight / 2);

          if (config[4] !== 0) {
            ctx.rotate((config[4] * Math.PI) / 180);
          }

          const scaleX = config[2] ? -1 : 1;
          const scaleY = config[3] ? -1 : 1;
          ctx.scale(scaleX, scaleY);

          ctx.drawImage(
            originalImage,
            config[0], config[1], faceWidth, faceHeight,
            -targetWidth / 2, -targetHeight / 2, targetWidth, targetHeight
          );

          ctx.restore();

          // Yield to browser before toDataURL (which can block)
          // Use requestAnimationFrame to ensure we don't block the frame
          requestAnimationFrame(() => {
            // Use setTimeout to further defer toDataURL
            setTimeout(() => {
              const dataUrl = canvas.toDataURL('image/jpeg', Math.min(0.35, lodConfig.jpegQuality));
              resolve(dataUrl);
            }, 0);
          });
        };

        // Stagger processing to avoid blocking - yield between faces
        // For initial textures, use shorter delays so they appear quickly
        const delay = lodConfig.name === 'ultra_low' ? index * 5 : index * 20;
        setTimeout(process, delay);
      });
    };

    // Process all faces with staggered timing
    const canvasUrls = await Promise.all(faceConfigs.map((config, index) => processFace(config, index)));

    logger.verbose(`✅ Created ${canvasUrls.length} canvas textures for ${lodConfig.name}`);
    return canvasUrls;
  };

  /**
   * Create cubemap faces with specific LOD settings
   */
  const createCubemapWithLod = (originalImage, lodConfig, callback) => {
    logger.verbose(`🎨 Creating cubemap with LOD: ${lodConfig.name} (maxFaceSize: ${lodConfig.maxFaceSize}, quality: ${lodConfig.jpegQuality})`);

    // Detect format
    const aspectRatio = originalImage.width / originalImage.height;
    let faceWidth, faceHeight;

    if (aspectRatio >= 5) {
      logger.verbose('📐 Detected horizontal strip format');
      faceWidth = originalImage.width / 6;
      faceHeight = originalImage.height;
    } else {
      logger.verbose('📐 Detected cross format (3x2 grid)');
      faceWidth = originalImage.width / 3;
      faceHeight = originalImage.height / 2;
    }

    // Calculate scale for this LOD level
    const scale = Math.min(1, lodConfig.maxFaceSize / Math.max(faceWidth, faceHeight));
    const targetWidth = Math.floor(originalImage.width * scale);
    const targetHeight = Math.floor(originalImage.height * scale);
    faceWidth = Math.floor(faceWidth * scale);
    faceHeight = Math.floor(faceHeight * scale);

    logger.verbose(`   Scaling to ${targetWidth}x${targetHeight} (${(scale * 100).toFixed(0)}% of original)`);

    // Downsample if needed
    const processImage = scale < 1 ? (() => {
      const tempCanvas = document.createElement('canvas');
      tempCanvas.width = targetWidth;
      tempCanvas.height = targetHeight;
      const tempCtx = tempCanvas.getContext('2d', {
        willReadFrequently: false,
        alpha: false,
        desynchronized: true
      });

      tempCtx.imageSmoothingEnabled = true;
      tempCtx.imageSmoothingQuality = 'low';
      tempCtx.drawImage(originalImage, 0, 0, targetWidth, targetHeight);

      return tempCanvas;
    })() : originalImage;

    // Extract faces with LOD-specific quality
    const extractFacesOptimized = () => {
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

      // Extract all faces with LOD-specific JPEG quality
      return faceConfigs.map(config => {
        const canvas = document.createElement('canvas');
        canvas.width = faceWidth;
        canvas.height = faceHeight;
        const ctx = canvas.getContext('2d', {
          willReadFrequently: false,
          alpha: false,
          desynchronized: true
        });

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'low';

        ctx.save();
        ctx.translate(faceWidth / 2, faceHeight / 2);

        if (config[4] !== 0) {
          ctx.rotate((config[4] * Math.PI) / 180);
        }

        const scaleX = config[2] ? -1 : 1;
        const scaleY = config[3] ? -1 : 1;
        ctx.scale(scaleX, scaleY);

        ctx.drawImage(
          processImage,
          config[0], config[1], faceWidth, faceHeight,
          -faceWidth / 2, -faceHeight / 2, faceWidth, faceHeight
        );

        ctx.restore();
        return canvas.toDataURL('image/jpeg', lodConfig.jpegQuality);
      });
    };

    const cubemapUrls = extractFacesOptimized();
    logger.verbose(`✅ Created ${cubemapUrls.length} faces with LOD: ${lodConfig.name}`);

    callback(cubemapUrls);
  };

  /**
   * Upgrade panorama to next LOD level by updating internal textures
   */
  const upgradeLodLevel = () => {
    logger.verbose('🚀 upgradeLodLevel called!');
    const currentLevel = currentLodLevelRef.current;
    const nextLevel = currentLevel + 1;

    if (nextLevel >= PANORAMA_TOUR_CONFIG.panorama.lod.levels.length) {
      logger.verbose('🎯 Reached maximum LOD level');
      return;
    }

    if (!panoramaObjectRef.current) {
      logger.warn('⚠️ Cannot upgrade LOD: panorama not ready');
      return;
    }

    if (!lodTexturesRef.current[nextLevel]) {
      logger.verbose(`⏳ Textures for ${PANORAMA_TOUR_CONFIG.panorama.lod.levels[nextLevel].name} not ready yet, waiting...`);
      const promise = lodTexturePromisesRef.current[nextLevel];
      if (promise) {
        promise.then(() => {
          if (currentLodLevelRef.current === nextLevel - 1) {
            upgradeLodLevel();
          }
        });
      }
      return;
    }

    logger.log(`⬆️ Upgrading LOD from ${PANORAMA_TOUR_CONFIG.panorama.lod.levels[currentLevel].name} to ${PANORAMA_TOUR_CONFIG.panorama.lod.levels[nextLevel].name}`);

    const nextLodTextures = lodTexturesRef.current[nextLevel];
    currentLodLevelRef.current = nextLevel;

    // Update textures on the existing panorama object for flicker-free enhancement
    try {
      logger.verbose(`🔄 Updating internal textures with ${PANORAMA_TOUR_CONFIG.panorama.lod.levels[nextLevel].name} quality`);

      // Try multiple approaches to update textures without recreating the panorama

      // Approach 1: Update the internal texture array (if it exists)
      if (panoramaObjectRef.current._textures && Array.isArray(panoramaObjectRef.current._textures)) {
        logger.verbose('🔄 Found internal texture array, updating textures progressively...');

        let loadedCount = 0;
        const totalTextures = nextLodTextures.length;

        // Update textures with small delays to prevent GPU stalls
        nextLodTextures.forEach((url, index) => {
          if (panoramaObjectRef.current._textures[index]) {
            setTimeout(() => {
              const img = new Image();
              img.onload = () => {
                // Update the texture image
                if (panoramaObjectRef.current._textures && panoramaObjectRef.current._textures[index]) {
                  panoramaObjectRef.current._textures[index].image = img;
                  panoramaObjectRef.current._textures[index].needsUpdate = true;
                }

                loadedCount++;
                logger.verbose(`✅ Updated texture ${index + 1}/${totalTextures}`);

                // Force material update when all textures are loaded
                if (loadedCount >= totalTextures) {
                  if (panoramaObjectRef.current.material) {
                    panoramaObjectRef.current.material.needsUpdate = true;
                  }
                  logger.verbose(`🎨 All textures updated for ${PANORAMA_TOUR_CONFIG.panorama.lod.levels[nextLevel].name}`);
                }
              };
              img.src = url;
            }, index * 50); // Stagger texture updates by 50ms each
          }
        });

      // Approach 2: Try to update via material uniforms
      } else if (panoramaObjectRef.current.material &&
                 panoramaObjectRef.current.material.uniforms &&
                 panoramaObjectRef.current.material.uniforms.tCube) {

        logger.verbose('🔄 Updating via material uniforms...');

        // Create new cubemap texture
        const loader = new THREE.CubeTextureLoader();
        const textureUrls = nextLodTextures; // Should be in the right order

        loader.load(textureUrls, (cubeTexture) => {
          panoramaObjectRef.current.material.uniforms.tCube.value = cubeTexture;
          panoramaObjectRef.current.material.needsUpdate = true;
          logger.verbose(`✅ Updated cubemap uniform for ${PANORAMA_TOUR_CONFIG.panorama.lod.levels[nextLevel].name}`);
        });

      // Approach 3: Direct material texture replacement
      } else if (panoramaObjectRef.current.material && panoramaObjectRef.current.material.map) {
        logger.verbose('🔄 Updating material map texture...');

        const img = new Image();
        img.onload = () => {
          panoramaObjectRef.current.material.map.image = img;
          panoramaObjectRef.current.material.map.needsUpdate = true;
          panoramaObjectRef.current.material.needsUpdate = true;
          logger.verbose(`✅ Updated material map for ${PANORAMA_TOUR_CONFIG.panorama.lod.levels[nextLevel].name}`);
        };
        img.src = nextLodTextures[0]; // Use first face as fallback

      // Approach 4: Force recreation as last resort (but try to minimize this)
      } else {
        logger.warn('⚠️ Cannot update textures directly, falling back to recreation');

        if (viewerRef.current) {
          // Quick recreation with higher quality
          const camera = viewerRef.current.camera;
          const control = viewerRef.current.control;
          const currentCameraState = cameraStateRef.current;

          viewerRef.current.remove(panoramaObjectRef.current);

          const { CubePanorama } = panolensConstructorsRef.current;
          const newPanorama = new CubePanorama(nextLodTextures);

          viewerRef.current.add(newPanorama);

          if (typeof viewerRef.current.setPanorama === 'function') {
            viewerRef.current.setPanorama(newPanorama, 0);
          }

          if (currentCameraState) {
            orientationManagerRef.current.applyToCamera(camera, currentCameraState);
            control.update();
          }

          panoramaObjectRef.current = newPanorama;
          logger.verbose(`🔄 Fallback: Recreated panorama for ${PANORAMA_TOUR_CONFIG.panorama.lod.levels[nextLevel].name}`);
        }
      }

      logger.verbose(`✅ LOD upgraded to ${PANORAMA_TOUR_CONFIG.panorama.lod.levels[nextLevel].name} by texture update!`);

    } catch (error) {
      logger.error(`❌ Failed to upgrade LOD by texture update:`, error);
    }
  };


  // Monitor transition progress changes for LOD upgrades
  useEffect(() => {
    logger.verbose(`🔄 LOD Monitor: transitionProgress=${transitionProgress.toFixed(3)}, isTransitioning=${isTransitioning}, panoramaReady=${panoramaReadyRef.current}, upgradesScheduled=${lodUpgradeScheduledRef.current}`);

    // If transition is complete, panorama is ready, and we haven't scheduled upgrades yet
    if (!isTransitioning && transitionProgress >= 0.99 && panoramaReadyRef.current && !lodUpgradeScheduledRef.current) {
      logger.log('🎯 Transition complete and panorama ready - starting progressive LOD upgrades');
      lodUpgradeScheduledRef.current = true;
      startProgressiveLodUpgrades();
    }
  }, [transitionProgress, isTransitioning]);

  // Fallback mechanism for LOD upgrades in case of component remounting issues
  useEffect(() => {
    if (panoramaReadyRef.current && !lodUpgradeScheduledRef.current) {
      // Fallback: start LOD upgrades after 3 seconds regardless of transition state
      // This handles cases where component remounting or prop issues prevent normal triggering
      const fallbackTimer = setTimeout(() => {
        if (!lodUpgradeScheduledRef.current) {
          logger.verbose('⏰ Fallback: Starting LOD upgrades after timeout (component may have remounted)');
          lodUpgradeScheduledRef.current = true;
          startProgressiveLodUpgrades();
        }
      }, 3000);

      return () => clearTimeout(fallbackTimer);
    }
  }, []); // Empty dependency array - run once when component mounts

  // Function to start progressive LOD upgrades
  const startProgressiveLodUpgrades = () => {
    if (lodTransitionTimeoutRef.current || !panoramaReadyRef.current) {
      logger.verbose('⚠️ LOD upgrades already in progress or panorama not ready', {
        hasTimeout: !!lodTransitionTimeoutRef.current,
        panoramaReady: panoramaReadyRef.current
      });
      return;
    }

    logger.log('🚀 Starting progressive LOD upgrade sequence');
    logger.verbose(`📊 LOD Levels available: ${PANORAMA_TOUR_CONFIG.panorama.lod.levels.length}`);
    logger.verbose(`📊 Current LOD level: ${currentLodLevelRef.current}`);

    let upgradeCount = 0;
    const maxUpgrades = PANORAMA_TOUR_CONFIG.panorama.lod.levels.length - 1; // Don't count the initial level

    logger.verbose(`🎯 Will perform ${maxUpgrades} LOD upgrades`);

        const scheduleNextUpgrade = () => {
          if (upgradeCount >= maxUpgrades) {
            logger.verbose('🎯 All LOD upgrades complete');
            return;
          }

          const nextLevelIndex = currentLodLevelRef.current + 1;
          const nextLevel = PANORAMA_TOUR_CONFIG.panorama.lod.levels[nextLevelIndex];

          logger.verbose(`📋 Upgrade ${upgradeCount + 1}/${maxUpgrades}: checking level ${nextLevelIndex}`);

          if (nextLevel) {
            // Use the configured transition delay for each level
            const delay = nextLevel.transitionDelay;

            logger.verbose(`⏰ Scheduling LOD upgrade ${upgradeCount + 1}/${maxUpgrades} to ${nextLevel.name} (${nextLevel.maxFaceSize}px) in ${delay}ms`);
            lodTransitionTimeoutRef.current = setTimeout(() => {
              logger.verbose(`🚀 Executing LOD upgrade ${upgradeCount + 1}/${maxUpgrades} to ${nextLevel.name}`);
              upgradeLodLevel();
              upgradeCount++;

              // Schedule the next upgrade
              lodTransitionTimeoutRef.current = null; // Clear timeout ref for next scheduling
              scheduleNextUpgrade();
            }, delay);
          } else {
            logger.warn(`⚠️ No level found at index ${nextLevelIndex}, skipping upgrade ${upgradeCount + 1}`);
            upgradeCount++;
            scheduleNextUpgrade();
          }
        };

    scheduleNextUpgrade();
  };

  // Debug function - can be called from browser console
  useEffect(() => {
    window.debugLODUpgrade = () => {
      logger.log('🔧 Debug: Manually triggering LOD upgrade');
      if (panoramaReadyRef.current) {
        startProgressiveLodUpgrades();
      } else {
        logger.warn('⚠️ Panorama not ready yet');
      }
    };
  }, []);

  useEffect(() => {
    // Prevent double initialization (React StrictMode in dev)
    if (isInitializingRef.current) {
      logger.verbose('⚠️ Already initializing, skipping duplicate mount');
      return;
    }
    isInitializingRef.current = true;
    
    logger.log('🔄 Enterprise PanoramaViewer MOUNTED');
    setIsReady(false);
    hasSignaledReadyRef.current = false;

    if (typeof window === 'undefined' || !panoramaRef.current) {
      logger.verbose('⚠️ Window or ref not ready');
      isInitializingRef.current = false;
      return;
    }

    // Clear any existing content
    if (panoramaRef.current) {
      panoramaRef.current.innerHTML = '';
    }

    logger.verbose('🖼️ Loading panorama image:', panoramaNode.image);

    // Ensure Panolens is loaded (may already be preloaded)
    preloadPanolens().then(({ Viewer, CubePanorama }) => {
      logger.verbose('📦 Panolens library loaded');

      // Store constructors for LOD upgrades
      panolensConstructorsRef.current = { Viewer, CubePanorama };

      // Initialize Panolens viewer
      const viewer = new Viewer({
        container: panoramaRef.current,
        controlBar: false,
        autoHideInfospot: false,
        output: 'console'
      });
      if (typeof viewer.tweenInDuration === 'number') {
        viewer.tweenInDuration = 0;
      }
      if (typeof viewer.tweenOutDuration === 'number') {
        viewer.tweenOutDuration = 0;
      }

      viewerRef.current = viewer;
      
      logger.verbose('👁️ Panolens viewer created');

      // Initialize camera orientation manager for panorama
      orientationManagerRef.current = new CameraOrientationManager({
        orientationMode: PANORAMA_TOUR_CONFIG.orientation.mode
      });

      const processImage = async (img) => {
        logger.log('✅ Panorama image loaded');
        logger.verbose('   Dimensions:', img.width, 'x', img.height);

        // Store original image for LOD upgrades
        originalImageRef.current = img;

        // Generate ultra-low quality textures immediately but in a non-blocking way
        // This ensures panorama appears during transition without blocking
        const generateInitialTextures = async () => {
          try {
            // Get the first LOD level (ultra_low - 128px)
            const firstLodLevel = PANORAMA_TOUR_CONFIG.panorama.lod.levels[0];
            const initialTextures = await createCanvasTextures(img, firstLodLevel);
            
            // Update panorama with real textures as soon as they're ready
            if (panoramaObjectRef.current && panoramaObjectRef.current._textures) {
              initialTextures.forEach((url, index) => {
                if (panoramaObjectRef.current._textures && panoramaObjectRef.current._textures[index]) {
                  const textureImg = new Image();
                  textureImg.onload = () => {
                    panoramaObjectRef.current._textures[index].image = textureImg;
                    panoramaObjectRef.current._textures[index].needsUpdate = true;
                    logger.verbose(`✅ Updated texture ${index + 1}/6`);
                  };
                  textureImg.src = url;
                }
              });
            } else {
              // Fallback: recreate panorama with real textures
              viewer.remove(panoramaObjectRef.current);
              const { CubePanorama } = panolensConstructorsRef.current;
              const newPanorama = new CubePanorama(initialTextures);
              viewer.add(newPanorama);
              if (typeof viewer.setPanorama === 'function') {
                viewer.setPanorama(newPanorama, 0);
              }
              panoramaObjectRef.current = newPanorama;
            }
            
            // Store for LOD upgrades
            lodTexturesRef.current[0] = initialTextures;
            
            logger.verbose('✅ Initial textures applied to panorama');
          } catch (error) {
            logger.error('❌ Error generating initial textures:', error);
          }
        };

        // Create placeholder textures for instant mounting (will be replaced quickly)
        const createPlaceholderTextures = () => {
          const placeholderColor = '#1a1a1a'; // Dark gray instead of black
          const canvas = document.createElement('canvas');
          canvas.width = 1;
          canvas.height = 1;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = placeholderColor;
          ctx.fillRect(0, 0, 1, 1);
          const placeholderUrl = canvas.toDataURL();
          return [placeholderUrl, placeholderUrl, placeholderUrl, placeholderUrl, placeholderUrl, placeholderUrl];
        };

        // Use placeholder textures first for instant mounting
        const placeholderTextures = createPlaceholderTextures();
        const { CubePanorama } = panolensConstructorsRef.current;
        const panorama = new CubePanorama(placeholderTextures);

        // Add to viewer and set as active
        viewer.add(panorama);
        if (typeof viewer.setPanorama === 'function') {
          viewer.setPanorama(panorama, 0);
        }

        // Store reference for progressive enhancement
        panoramaObjectRef.current = panorama;

        logger.verbose('✅ Panorama created with placeholder, generating initial textures...');

        // Signal ready immediately so transition can start
        signalReady();
        panoramaReadyRef.current = true;

        // Generate initial textures in background - use requestIdleCallback to avoid blocking
        // This will update the panorama with real textures as soon as they're ready
        if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
          window.requestIdleCallback(() => {
            generateInitialTextures();
          }, { timeout: 200 }); // Short timeout to start quickly
        } else {
          // Fallback: use setTimeout with small delay
          setTimeout(() => {
            generateInitialTextures();
          }, 50);
        }

        // Schedule higher quality LOD generation for after transition
        const scheduleHigherLOD = () => {
          const lodLevels = PANORAMA_TOUR_CONFIG.panorama.lod.levels;
          lodTexturePromisesRef.current = [];
          
          const scheduleGeneration = (levelIndex) => {
            if (levelIndex >= lodLevels.length) return;
            if (lodTexturePromisesRef.current[levelIndex]) return;

            lodTexturePromisesRef.current[levelIndex] = new Promise((resolve) => {
              const generate = () => {
                logger.verbose(`📊 Generating textures for LOD: ${lodLevels[levelIndex].name}`);
                createCubemapWithLod(img, lodLevels[levelIndex], (urls) => {
                  lodTexturesRef.current[levelIndex] = urls;
                  logger.verbose(`✅ Generated ${urls.length} textures for ${lodLevels[levelIndex].name}`);
                  resolve(urls);
                  scheduleGeneration(levelIndex + 1);
                });
              };

              // Use requestIdleCallback for higher LOD levels
              if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
                window.requestIdleCallback(generate, { timeout: 2000 });
              } else {
                setTimeout(generate, 100);
              }
            });
          };

          // Start from level 1 (skip level 0 which we already generated)
          scheduleGeneration(1);
        };

        // Schedule higher LOD generation after transition
        const transitionDuration = PANORAMA_TOUR_CONFIG.camera.animationDuration + PANORAMA_TOUR_CONFIG.ui.transitionDuration;
        setTimeout(() => {
          scheduleHigherLOD();
        }, transitionDuration + 500);

        const applyOrientation = () => {
          try {
            logger.verbose('📷 Panorama load event fired');

            const camera = viewer.camera;
            const control = viewer.control;

            logger.verbose('🔍 Camera exists:', !!camera, 'Control exists:', !!control);

            if (!camera || !control) {
              logger.error('❌ Could not access camera or controls');
              return;
            }

            logger.verbose('✅ Camera and controls accessed');
            logger.verbose('🔍 Orientation manager exists:', !!orientationManagerRef.current);

            if (!orientationManagerRef.current) {
              logger.error('❌ Orientation manager not initialized');
              return;
            }

            // Calculate camera orientation using enterprise manager
            logger.verbose('🔍 Calculating camera orientation...');
            const cameraState = orientationManagerRef.current.calculateCameraOrientation(panoramaNode, {
              useOriginalQuaternion: PANORAMA_TOUR_CONFIG.orientation.useOriginalQuaternion,
              horizonLevel: PANORAMA_TOUR_CONFIG.orientation.horizonLevel
            });

            logger.verbose('🔍 Camera state calculated:', !!cameraState);

            if (!cameraState) {
              logger.error('❌ Could not calculate camera state');
              return;
            }

            // Store camera state for LOD upgrades
            cameraStateRef.current = cameraState;

            logger.verbose('📐 Applying calculated camera orientation to panorama');
            logger.verbose('   Mode:', PANORAMA_TOUR_CONFIG.orientation.useOriginalQuaternion ? 'Original quaternion' : 'Calculated');

            orientationManagerRef.current.applyToCamera(camera, cameraState);
            control.update();

            logger.verbose('✅ Panorama camera orientation applied');
            logger.verbose('   Azimuthal:', THREE.MathUtils.radToDeg(cameraState.azimuthalAngle).toFixed(1) + '°');
            logger.verbose('   Polar:', THREE.MathUtils.radToDeg(cameraState.polarAngle).toFixed(1) + '°');

            // Orientation already applied, textures will be generated after transition
            logger.verbose('🎯 Panorama orientation applied - textures will be generated after transition');
          } catch (error) {
            logger.error('❌ Error in panorama load event handler:', error);
            logger.error('❌ Error stack:', error.stack);
            signalReady();
            panoramaReadyRef.current = true;
          }
        };

        panorama.addEventListener('load', applyOrientation);

        // Timeout fallback - still fade in even if load event doesn't fire
        setTimeout(() => {
          logger.verbose('⏰ Timeout fallback - orientation applied');
          if (!panoramaReadyRef.current) {
            signalReady(true);
            panoramaReadyRef.current = true;
          }
        }, PANORAMA_TOUR_CONFIG.panorama.loadingTimeout);
      };
      
      const handleImageError = () => {
        logger.error('❌ Error loading panorama image:', panoramaNode.image);
        
        const errorDiv = document.createElement('div');
        errorDiv.className = 'absolute inset-0 flex items-center justify-center bg-gray-900 text-white text-xl';
        errorDiv.innerHTML = `
          <div class="text-center p-8">
            <div class="text-6xl mb-4">🖼️</div>
            <p class="mb-4">Panorama image not found</p>
            <p class="text-sm text-gray-400 mb-4">${panoramaNode.image}</p>
            <button onclick="window.history.back()" class="px-6 py-3 bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors">
              ← Go Back
            </button>
          </div>
        `;
        panoramaRef.current.appendChild(errorDiv);
        signalReady(true);
      };

      // Try to use preloaded image if present; otherwise start preload now
      const cached = getPreloadedImage(panoramaNode.image);
      if (cached) {
        processImage(cached);
      } else {
        preloadPanorama(panoramaNode.image, PANORAMA_TOUR_CONFIG.panorama.crossOrigin)
          .then(processImage)
          .catch(handleImageError);
      }
    }).catch(error => {
      logger.error('❌ Error loading Panolens library:', error);
      signalReady(true);
    });

    // Cleanup
    return () => {
      isInitializingRef.current = false;

      // Clear LOD transition timeouts
      if (lodTransitionTimeoutRef.current) {
        clearTimeout(lodTransitionTimeoutRef.current);
        lodTransitionTimeoutRef.current = null;
      }

      if (viewerRef.current) {
        viewerRef.current.dispose();
        viewerRef.current = null;
      }

      // Clear LOD state
      currentLodLevelRef.current = 0;
      originalImageRef.current = null;
      panoramaObjectRef.current = null;
      cameraStateRef.current = null;
      lodUpgradeScheduledRef.current = false;
      panoramaReadyRef.current = false;
      panolensConstructorsRef.current = null;
      lodTexturesRef.current = [];
      lodTexturePromisesRef.current = [];
    };
  }, [panoramaNode]);

  // Stop Panolens rendering when not visible to save GPU
  useEffect(() => {
    if (viewerRef.current && viewerRef.current.render) {
      // Panolens doesn't have direct pause/resume, but we can control visibility
      // The CSS visibility already handles this
    }
  }, [isVisible, isReady]);

  return (
    <div className="relative w-full h-full bg-black">
      <div 
        ref={panoramaRef} 
        className="w-full h-full"
        style={{
          opacity: isReady ? 1 : 0,
          visibility: isVisible ? 'visible' : 'hidden'
        }}
      />
    </div>
  );
}

