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
import { PANORAMA_TOUR_CONFIG } from '../../config';

export default function EnterprisePanoramaViewer({ panoramaNode, onExit }) {
  const panoramaRef = useRef(null);
  const viewerRef = useRef(null);
  const [isLoading, setIsLoading] = useState(true);
  const orientationManagerRef = useRef(null);

  useEffect(() => {
    console.log('🔄 Enterprise PanoramaViewer MOUNTED');
    setIsLoading(true);

    if (typeof window === 'undefined' || !panoramaRef.current) {
      console.log('⚠️ Window or ref not ready');
      return;
    }

    // Clear any existing content
    if (panoramaRef.current) {
      panoramaRef.current.innerHTML = '';
    }

    console.log('🖼️ Loading panorama image:', panoramaNode.image);

    // Import Panolens dynamically
    import('panolens').then(({ Viewer, CubePanorama }) => {
      console.log('📦 Panolens library loaded');
      
      // Initialize Panolens viewer
      const viewer = new Viewer({
        container: panoramaRef.current,
        controlBar: false,
        autoHideInfospot: false,
        output: 'console'
      });

      viewerRef.current = viewer;
      
      console.log('👁️ Panolens viewer created');

      // Initialize camera orientation manager for panorama
      orientationManagerRef.current = new CameraOrientationManager({
        orientationMode: PANORAMA_TOUR_CONFIG.orientation.mode
      });

      // Load the panorama image
      const img = new Image();
      img.crossOrigin = PANORAMA_TOUR_CONFIG.panorama.crossOrigin;
      
      img.onload = () => {
        console.log('✅ Panorama image loaded');
        console.log('   Dimensions:', img.width, 'x', img.height);
        
        // Detect format and extract faces
        const aspectRatio = img.width / img.height;
        let faceWidth, faceHeight;
        
        if (aspectRatio >= 5) {
          console.log('📐 Detected horizontal strip format');
          faceWidth = img.width / 6;
          faceHeight = img.height;
        } else {
          console.log('📐 Detected cross format (3x2 grid)');
          faceWidth = img.width / 3;
          faceHeight = img.height / 2;
        }
        
        console.log('   Face dimensions:', faceWidth, 'x', faceHeight);
        
        // Function to extract a face with transformations
        const extractFaceAsDataUrl = (sourceX, sourceY, flipH = false, flipV = false, rotate = 0) => {
          const canvas = document.createElement('canvas');
          canvas.width = faceWidth;
          canvas.height = faceHeight;
          const ctx = canvas.getContext('2d');
          
          ctx.save();
          ctx.translate(faceWidth / 2, faceHeight / 2);
          
          if (rotate !== 0) {
            ctx.rotate((rotate * Math.PI) / 180);
          }
          
          const scaleX = flipH ? -1 : 1;
          const scaleY = flipV ? -1 : 1;
          ctx.scale(scaleX, scaleY);
          
          ctx.drawImage(
            img,
            sourceX, sourceY, faceWidth, faceHeight,
            -faceWidth / 2, -faceHeight / 2, faceWidth, faceHeight
          );
          
          ctx.restore();
          return canvas.toDataURL('image/jpeg');
        };
        
        // Extract all 6 faces
        let cubemapUrls;
        
        if (aspectRatio >= 5) {
          // Horizontal strip: [Right, Left, Top, Bottom, Front, Back]
          cubemapUrls = [
            extractFaceAsDataUrl(0 * faceWidth, 0, false, false, 0),
            extractFaceAsDataUrl(1 * faceWidth, 0, false, false, 0),
            extractFaceAsDataUrl(3 * faceWidth, 0, false, false, 90),
            extractFaceAsDataUrl(2 * faceWidth, 0, false, false, -90),
            extractFaceAsDataUrl(4 * faceWidth, 0, false, false, 0),
            extractFaceAsDataUrl(5 * faceWidth, 0, false, false, 0)
          ];
        } else {
          // Cross format
          cubemapUrls = [
            extractFaceAsDataUrl(2 * faceWidth, 1 * faceHeight),
            extractFaceAsDataUrl(0 * faceWidth, 1 * faceHeight),
            extractFaceAsDataUrl(2 * faceWidth, 0 * faceHeight),
            extractFaceAsDataUrl(0 * faceWidth, 0 * faceHeight),
            extractFaceAsDataUrl(1 * faceWidth, 0 * faceHeight),
            extractFaceAsDataUrl(1 * faceWidth, 1 * faceHeight)
          ];
        }
        
        console.log('✅ Extracted 6 faces from panorama');
        
        // Create cubemap panorama
        const panorama = new CubePanorama(cubemapUrls);
        viewer.add(panorama);

        console.log('✅ Cubemap panorama added to viewer');
        
        // Apply camera orientation when loaded
        panorama.addEventListener('load', () => {
          console.log('📷 Panorama load event fired');
          
          const camera = viewer.camera;
          const control = viewer.control;
          
          if (!camera || !control) {
            console.error('❌ Could not access camera or controls');
            return;
          }

          console.log('✅ Camera and controls accessed');
          
          // Calculate camera orientation using enterprise manager
          const cameraState = orientationManagerRef.current.calculateCameraOrientation(panoramaNode, {
            useOriginalQuaternion: PANORAMA_TOUR_CONFIG.orientation.useOriginalQuaternion,
            horizonLevel: PANORAMA_TOUR_CONFIG.orientation.horizonLevel
          });
          
          if (!cameraState) {
            console.error('❌ Could not calculate camera state');
            return;
          }

          console.log('📐 Applying calculated camera orientation to panorama');
          console.log('   Mode:', PANORAMA_TOUR_CONFIG.orientation.useOriginalQuaternion ? 'Original quaternion' : 'Calculated');
          
          // Apply orientation
          orientationManagerRef.current.applyToCamera(camera, cameraState);
          control.update();
          
          console.log('✅ Panorama camera orientation applied');
          console.log('   Azimuthal:', THREE.MathUtils.radToDeg(cameraState.azimuthalAngle).toFixed(1) + '°');
          console.log('   Polar:', THREE.MathUtils.radToDeg(cameraState.polarAngle).toFixed(1) + '°');
          
          setIsLoading(false);
        });
        
        // Timeout fallback
        setTimeout(() => {
          console.log('⏰ Timeout fallback');
          setIsLoading(false);
        }, PANORAMA_TOUR_CONFIG.panorama.loadingTimeout);
      };
      
      img.onerror = () => {
        console.error('❌ Error loading panorama image:', panoramaNode.image);
        setIsLoading(false);
        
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
      };
      
      img.src = panoramaNode.image;
    }).catch(error => {
      console.error('❌ Error loading Panolens library:', error);
      setIsLoading(false);
    });

    // Cleanup
    return () => {
      if (viewerRef.current) {
        viewerRef.current.dispose();
        viewerRef.current = null;
      }
    };
  }, [panoramaNode]);

  return (
    <div className="relative w-full h-full">
      <div ref={panoramaRef} className="w-full h-full" />
      
      {isLoading && (
        <div className="absolute inset-0 flex items-center justify-center bg-black bg-opacity-50">
          <div className="text-white text-xl">
            <div className="animate-spin rounded-full h-16 w-16 border-t-2 border-b-2 border-white mx-auto mb-4"></div>
            <p>Loading panorama...</p>
          </div>
        </div>
      )}
    </div>
  );
}

