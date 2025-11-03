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

import { useState } from 'react';
import EnterpriseScene3D from './components/Scene3D/Scene3D';
import EnterprisePanoramaViewer from './components/PanoramaViewer/PanoramaViewer';
import { PANORAMA_NODES } from './utils/data';
import { createPanoramaNode } from './types';
import { PANORAMA_TOUR_CONFIG } from './config';

/**
 * Enterprise VR Tour Page
 * 
 * Main page component for the enterprise VR tour system.
 * Manages state and coordinates 3D scene and panorama viewer.
 */
export default function EnterpriseTourPage() {
  const [activePanorama, setActivePanorama] = useState(null);
  const [isTransitioning, setIsTransitioning] = useState(false);

  /**
   * Handle panorama hotspot click
   * @param {Object} node - Validated panorama node
   */
  const handlePanoramaClick = (node) => {
    if (!node) {
      console.error('❌ handlePanoramaClick: Invalid node');
      return;
    }
    
    // Validate and create panorama node
    const validatedNode = createPanoramaNode(node);
    if (!validatedNode) {
      console.error('❌ handlePanoramaClick: Node validation failed');
      return;
    }
    
    console.log('🎯 Panorama hotspot clicked:', validatedNode.id);
    setIsTransitioning(true);
    setActivePanorama(validatedNode);
  };

  /**
   * Handle return to 3D view
   */
  const handleBackTo3D = () => {
    setIsTransitioning(true);
    setTimeout(() => {
      setActivePanorama(null);
      setIsTransitioning(false);
    }, PANORAMA_TOUR_CONFIG.ui.transitionDuration);
  };

  return (
    <div className="relative w-full h-screen overflow-hidden bg-black">
      {/* 3D Scene */}
      <div 
        className={`absolute inset-0 transition-opacity duration-${PANORAMA_TOUR_CONFIG.ui.transitionDuration} ${
          activePanorama ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        <EnterpriseScene3D 
          panoramaNodes={PANORAMA_NODES}
          onPanoramaClick={handlePanoramaClick}
          isVisible={!activePanorama}
        />
      </div>

      {/* Panorama Viewer */}
      {activePanorama && (
        <div 
          className={`absolute inset-0 transition-opacity duration-${PANORAMA_TOUR_CONFIG.ui.transitionDuration} ${
            isTransitioning && !activePanorama ? 'opacity-0' : 'opacity-100'
          }`}
        >
          <EnterprisePanoramaViewer
            panoramaNode={activePanorama}
            onExit={handleBackTo3D}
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

