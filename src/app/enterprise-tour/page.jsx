/**
 * Enterprise VR Tour - Main Page
 * ===============================
 * 
 * Production-ready VR tour implementation with proper architecture,
 * unified camera management, and accurate coordinate transformations.
 * 
 * Features:
 * - Seamless 3D to panorama transitions
 * - Perfect camera angle alignment
 * - Z-up to Y-up coordinate conversion
 * - Modular, maintainable code
 * - Enterprise-level error handling
 */

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import EnterpriseScene3D from './components/Scene3D/Scene3D';
import EnterprisePanoramaViewer from './components/PanoramaViewer/PanoramaViewer';
import { PANORAMA_NODES } from './utils/data';
import { createPanoramaNode } from './types';
import { PANORAMA_TOUR_CONFIG } from './config';
import { logger } from './utils/logger';

/**
 * Enterprise VR Tour Page
 * 
 * Main page component for the enterprise VR tour system.
 * Manages state and coordinates 3D scene and panorama viewer.
 */
export default function EnterpriseTourPage() {
  const [activePanorama, setActivePanorama] = useState(null);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [transitionProgress, setTransitionProgress] = useState(0); // 0 -> 1 crossfade
  const [isPanoramaReady, setIsPanoramaReady] = useState(false);
  const [cameraProgress, setCameraProgress] = useState(0);
  const [hasStartedCrossfade, setHasStartedCrossfade] = useState(false);
  const rafRef = useRef(null);
  
  // Use refs to track progress without causing React re-renders on every frame
  const cameraProgressRef = useRef(0);
  const lastCameraProgressUpdateRef = useRef(0);
  const cameraProgressThrottleMs = 50; // Update React state max 20fps instead of 60fps


  /**
   * Handle panorama hotspot click
   * @param {Object} node - Validated panorama node
   */
  const handlePanoramaClick = useCallback((node) => {
    if (!node) {
      logger.error('❌ handlePanoramaClick: Invalid node');
      return;
    }
    
    // Validate and create panorama node
    const validatedNode = createPanoramaNode(node);
    if (!validatedNode) {
      logger.error('❌ handlePanoramaClick: Node validation failed');
      return;
    }
    
    logger.log('🎯 Panorama hotspot clicked:', validatedNode.id);
    setIsTransitioning(true);
    setActivePanorama(validatedNode);
    setTransitionProgress(0);
    setIsPanoramaReady(false);
    setCameraProgress(0);
    setHasStartedCrossfade(false);
  }, []);

  /**
   * Handle return to 3D view
   */
  const handleBackTo3D = () => {
    setIsTransitioning(true);
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    
    // Immediately set progress to make 3D scene visible
    // Since component is always mounted, we can jump to a visible state immediately
    const initialProgress = transitionProgress >= 0.99 ? 0.3 : transitionProgress;
    setTransitionProgress(initialProgress);
    
    // Reverse crossfade back to 3D
    const duration = PANORAMA_TOUR_CONFIG.ui.transitionDuration;
    const startTime = performance.now(); // Use performance.now() for better accuracy
    const step = () => {
      const elapsed = performance.now() - startTime; // Use performance.now() for better accuracy
      const p = Math.min(elapsed / duration, 1);
      const newProg = Math.max(0, initialProgress * (1 - p));
      setTransitionProgress(newProg);
      if (p < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        rafRef.current = null;
        setActivePanorama(null);
        setIsTransitioning(false);
        setIsPanoramaReady(false);
        setCameraProgress(0);
        setHasStartedCrossfade(false);
      }
    };
    rafRef.current = requestAnimationFrame(step);
  };

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // Progressive crossfade tied to camera animation progress
  // Use requestAnimationFrame to check progress without React re-renders
  useEffect(() => {
    if (!activePanorama || !isPanoramaReady) {
      return;
    }
    
    let rafId = null;
    const updateCrossfade = () => {
      // Use ref for real-time progress without React dependency
      const currentProgress = cameraProgressRef.current;
      
      // Start fading at 95% camera progress for smooth overlap
      const FADE_START = 0.95;
      if (currentProgress >= FADE_START) {
        const fadeProgress = (currentProgress - FADE_START) / (1 - FADE_START);
        const easedProgress = fadeProgress * fadeProgress * (3 - 2 * fadeProgress); // smoothstep
        
        // Only update state if changed significantly (reduce re-renders)
        setTransitionProgress(prev => {
          if (Math.abs(prev - easedProgress) < 0.01) return prev;
          return easedProgress;
        });
        
        if (easedProgress >= 0.99 && isTransitioning) {
          logger.verbose('✅ Crossfade complete');
          setIsTransitioning(false);
          if (rafId) cancelAnimationFrame(rafId);
          return;
        }
      }
      
      // Continue checking until transition complete
      if (isTransitioning && currentProgress < 1) {
        rafId = requestAnimationFrame(updateCrossfade);
      }
    };
    
    // Start the crossfade update loop
    rafId = requestAnimationFrame(updateCrossfade);
    
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [activePanorama, isPanoramaReady, isTransitioning]);

  const handlePanoramaReady = () => {
    logger.verbose('✅ Panorama ready signaled');
    setIsPanoramaReady(true);
  };

  const handleCameraProgress = (progress) => {
    // Store in ref immediately for internal use
    cameraProgressRef.current = progress;
    
    // Throttle React state updates to reduce re-renders
    const now = performance.now();
    if (now - lastCameraProgressUpdateRef.current >= cameraProgressThrottleMs) {
      lastCameraProgressUpdateRef.current = now;
      setCameraProgress(progress);
    }
  };

  // Removed excessive state logging to improve performance

  // Always keep 3D scene mounted to avoid remounting delays
  // Control visibility with CSS instead of conditional rendering
  const shouldRender3D = true; // Always mounted
  const shouldShow3D = !activePanorama || transitionProgress < 0.99;
  
  // Mount panorama early for loading, but control visibility separately
  const shouldMountPanorama = activePanorama !== null;
  const shouldShowPanorama = transitionProgress > 0.1;

  return (
    <div className="relative w-full h-screen overflow-hidden bg-black">
      {/* 3D Scene (crossfade out) - Always mounted to avoid remounting delays */}
      <div
        className="absolute inset-0"
        style={{
          opacity: shouldShow3D ? (1 - transitionProgress) : 0,
          pointerEvents: shouldShow3D && (transitionProgress < 0.99 || !activePanorama) ? 'auto' : 'none',
          visibility: shouldShow3D ? 'visible' : 'hidden',
          willChange: 'opacity' // GPU acceleration hint
        }}
      >
        <EnterpriseScene3D 
          panoramaNodes={PANORAMA_NODES}
          onPanoramaClick={handlePanoramaClick}
          isVisible={!activePanorama}
          transitionProgress={transitionProgress}
          onCameraProgress={handleCameraProgress}
        />
      </div>

      {/* Panorama Viewer (crossfade in) - Mount early for loading, control visibility */}
      {shouldMountPanorama && (
        <div 
          className="absolute inset-0"
          style={{
            opacity: shouldShowPanorama ? transitionProgress : 0,
            visibility: shouldShowPanorama ? 'visible' : 'hidden',
            pointerEvents: shouldShowPanorama ? 'auto' : 'none',
            willChange: 'opacity' // GPU acceleration hint
          }}
        >
          <EnterprisePanoramaViewer
            panoramaNode={activePanorama}
            transitionProgress={transitionProgress}
            isTransitioning={isTransitioning}
            onExit={handleBackTo3D}
            onReady={handlePanoramaReady}
            isVisible={shouldShowPanorama}
          />
        </div>
      )}

      {/* Back to 3D View Button */}
      {activePanorama && (
        <button
          onClick={handleBackTo3D}
          className="absolute top-4 right-4 z-50 bg-black/70 hover:bg-black/90 text-white px-6 py-3 rounded-lg backdrop-blur-sm transition-all duration-200 shadow-lg"
        >
          ← Back to 3D View
        </button>
      )}
    </div>
  );
}

