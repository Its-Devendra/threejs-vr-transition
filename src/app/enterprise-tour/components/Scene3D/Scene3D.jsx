/**
 * Enterprise VR Tour - 3D Scene Component
 * ========================================
 * 
 * Enterprise-level 3D scene management with unified camera orientation.
 * Uses CoordinateTransformer and CameraOrientationManager for accurate alignment.
 */

'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import CoordinateTransformer from '../../utils/CoordinateTransformer';
import CameraOrientationManager from '../../utils/CameraOrientationManager';
import { PANORAMA_TOUR_CONFIG, getEasingFunction } from '../../config';
import { preloadPanolens, preloadPanorama } from '../../services/panoramaPreloader';
import { validatePanoramaNode } from '../../types';
import { logger } from '../../utils/logger';

const SHADOW_MAP_SIZES = {
  low: 512,
  medium: 1024,
  high: 2048
};

let cachedObjModel = null;
let objLoaderPromise = null;

export default function EnterpriseScene3D({
  panoramaNodes,
  onPanoramaClick,
  isVisible,
  transitionProgress = 0,
  onCameraProgress
}) {
  const sceneConfig = PANORAMA_TOUR_CONFIG.scene || {};
  const hotspotIntervalMs = 1000 / (sceneConfig.hotspotUpdateHz || 30);
  const mountRef = useRef(null);
  const sceneRef = useRef(null);
  const rendererRef = useRef(null);
  const cameraRef = useRef(null);
  const controlsRef = useRef(null);
  const modelRef = useRef(null);
  const hotspotsRef = useRef([]);
  const animationIdRef = useRef(null);
  const cameraAnimationRef = useRef(null);
  const isAnimatingRef = useRef(false);
  const fadeModelRef = useRef(1.0);
  const needsRenderRef = useRef(true);
  const shouldRenderRef = useRef(true);
  const lastHotspotUpdateRef = useRef(performance.now());
  const fadeMaterialsRef = useRef([]);
  const requestRenderRef = useRef(() => {});
  const shadowEnabledRef = useRef(true);
  const lastMaterialUpdateRef = useRef(0);
  const materialUpdateThrottleMs = 16; // ~60fps for material updates
  const sharedHotspotGeometryRef = useRef(null);
  const sharedHotspotMaterialRef = useRef(null);
  
  useEffect(() => {
    if (sceneConfig.pauseRenderWhenHidden) {
      const wasRendering = shouldRenderRef.current;
      
      // Determine if we should render:
      // - Always render if scene is visible (no active panorama)
      // - Render if transitioning (progress < 0.99) - works for both directions
      // - Don't render only when fully transitioned to panorama (progress >= 0.99 and not visible)
      shouldRenderRef.current = isVisible || transitionProgress < 0.99;
      
      // Disable shadows early during transition TO panorama for performance
      // But keep shadows when transitioning back
      if (rendererRef.current && shadowEnabledRef.current) {
        const shouldDisableShadows = !isVisible && transitionProgress > 0.3;
        if (shouldDisableShadows && rendererRef.current.shadowMap.enabled) {
          rendererRef.current.shadowMap.enabled = false;
          shadowEnabledRef.current = false;
          logger.verbose('🔧 Shadows disabled during transition to panorama');
        } else if (!shouldDisableShadows && !rendererRef.current.shadowMap.enabled && sceneConfig.enableShadows) {
          rendererRef.current.shadowMap.enabled = true;
          shadowEnabledRef.current = true;
          logger.verbose('🔧 Shadows re-enabled');
        }
      }
      
      // Only request render if state changed
      if (wasRendering !== shouldRenderRef.current) {
        if (controlsRef.current) {
          controlsRef.current.enabled = shouldRenderRef.current;
        }
        // Always request render when enabling, but also when disabling to ensure final frame
        // If re-enabling rendering, force immediate render to avoid black screen
        if (shouldRenderRef.current && !wasRendering) {
          // Force a render immediately to ensure visibility
          needsRenderRef.current = true;
          // Ensure render loop is running - force start if needed
          if (rendererRef.current && sceneRef.current && cameraRef.current && !animationIdRef.current) {
            // Force immediate render
            rendererRef.current.render(sceneRef.current, cameraRef.current);
          }
        }
        requestRenderRef.current();
      } else if (shouldRenderRef.current) {
        // Even if state didn't change, if we should render, ensure we request a render
        // This handles cases where render loop might have stopped
        requestRenderRef.current();
      }
    } else {
      shouldRenderRef.current = true;
      if (controlsRef.current) {
        controlsRef.current.enabled = true;
      }
    }
  }, [isVisible, transitionProgress, sceneConfig.pauseRenderWhenHidden]);
  
  // Enterprise utilities
  const transformerRef = useRef(null);
  const orientationManagerRef = useRef(null);
  const buildingGroupRef = useRef(null);
  const buildingCenterRef = useRef(new THREE.Vector3(0, 0, 0));

  useEffect(() => {
    if (!mountRef.current) return;

    logger.log('🏗️ Initializing Enterprise 3D Scene');
    logger.verbose('═══════════════════════════════════════════');

    fadeMaterialsRef.current = [];
    hotspotsRef.current = [];

    // Initialize coordinate transformer
    transformerRef.current = new CoordinateTransformer({
      sourceSystem: PANORAMA_TOUR_CONFIG.coordinateSystem.source,
      targetSystem: PANORAMA_TOUR_CONFIG.coordinateSystem.target
    });

    // Initialize camera orientation manager
    orientationManagerRef.current = new CameraOrientationManager({
      transformer: transformerRef.current,
      orientationMode: PANORAMA_TOUR_CONFIG.orientation.mode,
      buildingCenter: buildingCenterRef.current
    });

    if (logger.verbose !== (() => {})) {
      orientationManagerRef.current.logConfig();
    }

    // Initialize Three.js scene
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x222222);
    sceneRef.current = scene;

    // Camera setup
    const camera = new THREE.PerspectiveCamera(
      75,
      window.innerWidth / window.innerHeight,
      0.1,
      1000
    );
    camera.position.set(0, 50, 200);
    camera.lookAt(0, 0, 0);
    cameraRef.current = camera;

    // Renderer setup
    const renderer = new THREE.WebGLRenderer({ antialias: sceneConfig.antialias !== false });
    const pixelRatioCap = sceneConfig.pixelRatioCap ?? (window.devicePixelRatio || 1);
    const pixelRatio = Math.min(window.devicePixelRatio || 1, pixelRatioCap);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = sceneConfig.enableShadows !== false;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    if (renderer.shadowMap.enabled) {
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.needsUpdate = true;
    }
    mountRef.current.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
    scene.add(ambientLight);

    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
    directionalLight.position.set(50, 100, 50);
    const shadowQuality = sceneConfig.shadowQuality || 'medium';
    const shadowMapSize = SHADOW_MAP_SIZES[shadowQuality] || SHADOW_MAP_SIZES.medium;
    if (renderer.shadowMap.enabled) {
      directionalLight.castShadow = true;
      directionalLight.shadow.mapSize.width = shadowMapSize;
      directionalLight.shadow.mapSize.height = shadowMapSize;
      directionalLight.shadow.camera.near = 0.5;
      directionalLight.shadow.camera.far = 500;
      directionalLight.shadow.camera.left = -200;
      directionalLight.shadow.camera.right = 200;
      directionalLight.shadow.camera.top = 200;
      directionalLight.shadow.camera.bottom = -200;
    } else {
      directionalLight.castShadow = false;
    }
    scene.add(directionalLight);

    const fillLight = new THREE.DirectionalLight(0xffffff, 0.3);
    fillLight.position.set(-50, 50, -50);
    scene.add(fillLight);

    // Orbit Controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.minDistance = 10;
    controls.maxDistance = 500;
    
    let isDragging = false;
    controls.addEventListener('start', () => { isDragging = true; });
    controls.addEventListener('end', () => { isDragging = false; });
    
    controlsRef.current = controls;

    const loader = new OBJLoader();

    // Create hotspots group early so it's available for createHotspots function
    const hotspotGroup = new THREE.Group();
    scene.add(hotspotGroup);

    const prepareModelIfNeeded = (object) => {
      if (object.userData.__processed) {
        return;
      }

      logger.log('✅ OBJ model loaded successfully');

      const buildingObjects = [];
      object.traverse((child) => {
        if (child.isMesh) {
          const box = new THREE.Box3().setFromObject(child);
          const size = box.getSize(new THREE.Vector3());
          const maxDim = Math.max(size.x, size.y, size.z);
          const name = (child.name || '').toLowerCase();
          const isCameraMarker = name.startsWith('cam_');
          const isEnclosingSphere = name.includes('geosphere') || name.includes('sphere') || name.includes('glass');
          if (maxDim > 1 && !isCameraMarker && !isEnclosingSphere) {
            buildingObjects.push(child);
          }
        }
      });

      logger.verbose(`Found ${buildingObjects.length} building mesh objects`);

      const buildingGroup = new THREE.Group();
      buildingGroup.name = '__enterprise_building__';
      buildingObjects.forEach((mesh) => buildingGroup.add(mesh.clone()));

      while (object.children.length > 0) {
        object.remove(object.children[0]);
      }
      object.add(buildingGroup);

      let box = new THREE.Box3().setFromObject(buildingGroup);
      let center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());

      buildingGroup.position.x -= center.x;
      buildingGroup.position.z -= center.z;
      buildingGroup.position.y -= box.min.y;

      logger.verbose('Applying Z-up → Y-up conversion: rotateX(-90°)');
      buildingGroup.rotation.x = -Math.PI / 2;

      box = new THREE.Box3().setFromObject(buildingGroup);
      center = box.getCenter(new THREE.Vector3());
      buildingGroup.position.x -= center.x;
      buildingGroup.position.z -= center.z;
      buildingGroup.position.y -= box.min.y;

      object.traverse((child) => {
        if (child.isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
          const material = new THREE.MeshStandardMaterial({
            color: 0xaaaaaa,
            roughness: 0.7,
            metalness: 0.3,
            side: THREE.DoubleSide,
          });
          child.material = material;
          const materials = Array.isArray(child.material) ? child.material : [child.material];
          fadeMaterialsRef.current.push(...materials);
        }
      });

      object.userData.__processed = true;
      object.userData.__buildingCenter = [0, 0, 0];
      object.userData.__boundingSize = [size.x, size.y, size.z];
    };

    const handleModelLoaded = (object) => {
      prepareModelIfNeeded(object);

      scene.add(object);
      modelRef.current = object;

      const buildingGroup = object.getObjectByName('__enterprise_building__');
      if (buildingGroup) {
        buildingGroupRef.current = buildingGroup;
      }

      const centerArray = object.userData.__buildingCenter || [0, 0, 0];
      buildingCenterRef.current = new THREE.Vector3().fromArray(centerArray);
      orientationManagerRef.current.setBuildingCenter(new THREE.Vector3(0, 0, 0));

      try {
        const newBox = new THREE.Box3().setFromObject(object);
        const newSize = newBox.getSize(new THREE.Vector3());
        const maxSize = Math.max(newSize.x, newSize.y, newSize.z);

        const fitHeightDistance = maxSize / (2 * Math.atan((Math.PI * camera.fov) / 360));
        const fitWidthDistance = fitHeightDistance / camera.aspect;
        const distance = Math.max(fitHeightDistance, fitWidthDistance) * 1.5;

        camera.position.set(distance * 0.7, distance * 0.5, distance * 0.7);
        camera.lookAt(0, 0, 0);
        camera.near = 0.1;
        camera.far = Math.max(maxSize * 10, 10000);
        camera.updateProjectionMatrix();
        controls.target.copy(new THREE.Vector3(0, 0, 0));
        controls.update();
      } catch (e) {
        logger.warn('Could not fit camera:', e);
      }

      createHotspots();

      if (PANORAMA_TOUR_CONFIG.ui.showAxesHelper && !scene.getObjectByName('__enterprise_axes_helper__')) {
        const axesHelper = new THREE.AxesHelper(PANORAMA_TOUR_CONFIG.ui.axesHelperSize);
        axesHelper.position.set(0, 0, 0);
        axesHelper.name = '__enterprise_axes_helper__';
        scene.add(axesHelper);
        logger.verbose('🎯 Added XYZ axes at origin');
      }

      if (modelRef.current) {
        modelRef.current.traverse((child) => {
          if (child.isMesh && child.material) {
            child.material.opacity = 1;
            child.material.transparent = false;
          }
        });
      }
      if (renderer.shadowMap.enabled) {
        renderer.shadowMap.needsUpdate = true;
      }
    };

    const loadModel = () => {
      if (cachedObjModel) {
        // Use cached model directly if already processed, avoid unnecessary clone
        if (cachedObjModel.userData.__processed) {
          handleModelLoaded(cachedObjModel.clone(true));
        } else {
          // Process first, then cache
          prepareModelIfNeeded(cachedObjModel);
          handleModelLoaded(cachedObjModel.clone(true));
        }
        requestRenderRef.current();
        return;
      }

      if (!objLoaderPromise) {
        objLoaderPromise = new Promise((resolve, reject) => {
          loader.load(
            '/assets/highpoly28102025.obj',
            (object) => resolve(object),
            undefined,
            reject
          );
        });
      }

      objLoaderPromise
        .then((object) => {
          if (!mountRef.current) return;
          // Process model before caching
          prepareModelIfNeeded(object);
          if (!cachedObjModel) {
            cachedObjModel = object;
          }
          // Clone for this instance
          handleModelLoaded(object.clone(true));
          requestRenderRef.current();
        })
        .catch((error) => {
          logger.error('❌ Error loading OBJ:', error);
        });
    };

    loadModel();

    // Create ground
    const groundGeometry = new THREE.PlaneGeometry(1000, 1000);
    const groundMaterial = new THREE.MeshStandardMaterial({ 
      color: 0x444444,
      roughness: 0.8,
      metalness: 0.2,
    });
    fadeMaterialsRef.current.push(groundMaterial);
    const ground = new THREE.Mesh(groundGeometry, groundMaterial);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = 0;
    ground.receiveShadow = true;
    scene.add(ground);
    
    function createHotspots() {
      logger.verbose('\n🎯 Creating hotspots:');
      logger.verbose('═══════════════════════════════');
      
      while (hotspotGroup.children.length > 0) {
        hotspotGroup.remove(hotspotGroup.children[0]);
      }
      hotspotsRef.current = [];
      
      // Create shared geometry and material for better performance
      if (!sharedHotspotGeometryRef.current) {
        sharedHotspotGeometryRef.current = new THREE.SphereGeometry(
          PANORAMA_TOUR_CONFIG.hotspot.radius, 
          16, 
          16
        );
      }
      if (!sharedHotspotMaterialRef.current) {
        sharedHotspotMaterialRef.current = new THREE.MeshStandardMaterial({
          color: PANORAMA_TOUR_CONFIG.hotspot.color,
          emissive: PANORAMA_TOUR_CONFIG.hotspot.emissiveColor,
          transparent: true,
          opacity: PANORAMA_TOUR_CONFIG.hotspot.opacity,
        });
      }
      
      panoramaNodes.forEach((node) => {
        if (!validatePanoramaNode(node)) {
          logger.error(`Skipping invalid node #${node.id}`);
          return;
        }

        // Transform node using enterprise utilities
        const transformedNode = transformerRef.current.transformNode(node);
        
        // Apply building centering to match building transformation
        // The building was centered: position -= center (after rotation)
        // So hotspots need the same centering
        let finalPosition = transformedNode.transformedPosition.clone();
        if (buildingCenterRef.current && buildingGroupRef.current) {
          finalPosition.x -= buildingCenterRef.current.x;
          finalPosition.z -= buildingCenterRef.current.z;
          // Y doesn't need centering - it's already at correct height
          
          // Apply building group's position offset
          finalPosition.x += buildingGroupRef.current.position.x;
          finalPosition.y += buildingGroupRef.current.position.y;
          finalPosition.z += buildingGroupRef.current.position.z;
        }
        
        logger.verbose(`\nHotspot ${node.id}:`);
        logger.verbose(`  Original (Z-up): (${node.x.toFixed(2)}, ${node.y.toFixed(2)}, ${node.z.toFixed(2)})`);
        logger.verbose(`  Transformed (Y-up): (${transformedNode.transformedPosition.x.toFixed(2)}, ${transformedNode.transformedPosition.y.toFixed(2)}, ${transformedNode.transformedPosition.z.toFixed(2)})`);
        logger.verbose(`  After centering: (${finalPosition.x.toFixed(2)}, ${finalPosition.y.toFixed(2)}, ${finalPosition.z.toFixed(2)})`);

        // Use shared geometry and material for better performance
        const hotspot = new THREE.Mesh(
          sharedHotspotGeometryRef.current,
          sharedHotspotMaterialRef.current.clone() // Clone material for per-instance opacity control
        );
        hotspot.position.copy(finalPosition);
        hotspot.castShadow = false;
        
        // Store transformed data with final centered position for camera animation
        hotspot.userData = {
          ...transformedNode,
          transformedPosition: finalPosition
        };
        
        hotspot.visible = true;
        hotspot.renderOrder = 999;

        // Add ground line
        const lineGeometry = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(hotspot.position.x, 0, hotspot.position.z),
          new THREE.Vector3(hotspot.position.x, hotspot.position.y, hotspot.position.z)
        ]);
        const lineMaterial = new THREE.LineBasicMaterial({ 
          color: 0x00ff00,
          opacity: 0.5,
          transparent: true
        });
        const line = new THREE.Line(lineGeometry, lineMaterial);
        hotspotGroup.add(line);

        // Add label if enabled
        if (PANORAMA_TOUR_CONFIG.ui.showHotspotLabels) {
          const spriteMaterial = new THREE.SpriteMaterial({
            map: (() => {
              const canvas = document.createElement('canvas');
              canvas.width = 64;
              canvas.height = 32;
              const context = canvas.getContext('2d');
              context.fillStyle = '#00ff00';
              context.font = 'bold 16px Arial';
              context.textAlign = 'center';
              context.textBaseline = 'middle';
              context.fillText(`P${node.id}`, 32, 16);
              return new THREE.CanvasTexture(canvas);
            })(),
            transparent: true,
          });
          const sprite = new THREE.Sprite(spriteMaterial);
          sprite.position.copy(hotspot.position);
          sprite.position.y += 5;
          sprite.scale.set(10, 5, 1);
          hotspotGroup.add(sprite);
        }

        hotspotGroup.add(hotspot);
        hotspotsRef.current.push({ hotspot });
      });
      
      logger.log(`✅ Created ${hotspotsRef.current.length} hotspots`);
      requestRenderRef.current();
    }

    // Raycaster for clicks
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    const onMouseClick = (event) => {
      if (isAnimatingRef.current) return;
      if (isDragging) return;

      mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
      mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);
      
      const hotspotObjects = hotspotsRef.current.map((h) => h.hotspot).filter(Boolean);
      const intersects = raycaster.intersectObjects(hotspotObjects, false);

      if (intersects.length > 0) {
        const clickedHotspot = intersects[0].object;
        const node = clickedHotspot.userData;
        
        logger.log(`✅ Hotspot #${node.id} clicked`);
        
        controls.enabled = false;
        event.preventDefault();
        event.stopPropagation();
        isAnimatingRef.current = true;
        
        // Trigger panorama loading immediately
        logger.verbose('📷 Triggering panorama load immediately');
        onPanoramaClick(node);
        
        // Kick off background preloading for panorama assets
        preloadPanolens().catch(() => {});
        preloadPanorama(node.image, PANORAMA_TOUR_CONFIG.panorama.crossOrigin).catch(() => {});

        // Animate camera
        animateCameraToHotspot(node, () => {
          controls.enabled = true;
          isAnimatingRef.current = false;
          logger.verbose('📷 3D camera animation complete');
        });
      }
    };

    renderer.domElement.addEventListener('click', onMouseClick);
    // Note: avoid attaching a duplicate window-level click listener to prevent double-trigger

    // Smooth camera animation
    const animateCameraToHotspot = (node, onComplete) => {
      const startPosition = camera.position.clone();
      const startQuaternion = camera.quaternion.clone();
      const startTarget = controls.target.clone();
      
      // Calculate camera orientation using enterprise manager
      const cameraState = orientationManagerRef.current.calculateCameraOrientation(node, {
        useOriginalQuaternion: PANORAMA_TOUR_CONFIG.orientation.useOriginalQuaternion,
        horizonLevel: PANORAMA_TOUR_CONFIG.orientation.horizonLevel
      });
      
      if (!cameraState) {
        logger.error('❌ Could not calculate camera state');
        if (onComplete) onComplete();
        return;
      }

      const targetPosition = cameraState.position;
      const targetQuaternion = cameraState.quaternion ? cameraState.quaternion.clone() : null;
      const targetLookAt = cameraState.target ? cameraState.target.clone() : new THREE.Vector3(0, 0, 0);
      const duration = PANORAMA_TOUR_CONFIG.camera.animationDuration;
      const startTime = performance.now(); // Use performance.now() for better accuracy
      const easingFunc = getEasingFunction(PANORAMA_TOUR_CONFIG.camera.easingFunction);

        const animate = () => {
        requestRenderRef.current();
        const elapsed = performance.now() - startTime; // Use performance.now() for better accuracy
        const progress = Math.min(elapsed / duration, 1);
        const eased = easingFunc(progress);
          // Update camera progress (throttled in parent component)
          if (onCameraProgress) {
            onCameraProgress(progress);
          }

        // Interpolate position
        camera.position.lerpVectors(startPosition, targetPosition, eased);

        // Interpolate rotation (prefer quaternion slerp if available)
        if (targetQuaternion) {
          camera.quaternion.slerpQuaternions(startQuaternion, targetQuaternion, eased);
        } else {
          const interimTarget = new THREE.Vector3().lerpVectors(startTarget, targetLookAt, eased);
          camera.lookAt(interimTarget);
        }

        // Interpolate controls target to avoid end-of-flight snap
        const interpolatedTarget = new THREE.Vector3().lerpVectors(startTarget, targetLookAt, eased);
        controls.target.copy(interpolatedTarget);
        controls.update();
        controls.enabled = false;

        if (progress < 1) {
          cameraAnimationRef.current = requestAnimationFrame(animate);
        } else {
          cameraAnimationRef.current = null;
          
          // FINAL: Apply final orientation from enterprise manager
          orientationManagerRef.current.applyToCamera(camera, cameraState);
          controls.target.copy(cameraState.target);
          controls.update();
          // Re-enable controls on next frame to prevent damping snap
          requestAnimationFrame(() => { controls.enabled = true; });
          fadeModelRef.current = 0;
          requestRenderRef.current();
          
          logger.verbose('✅ 3D Camera animation complete');
          logger.verbose('  Final camera position:', {
            x: camera.position.x.toFixed(2),
            y: camera.position.y.toFixed(2),
            z: camera.position.z.toFixed(2)
          });
          logger.verbose('  Final camera quaternion:', {
            x: camera.quaternion.x.toFixed(3),
            y: camera.quaternion.y.toFixed(3),
            z: camera.quaternion.z.toFixed(3),
            w: camera.quaternion.w.toFixed(3)
          });
          
          if (onComplete) onComplete();
        }
      };

      cameraAnimationRef.current = requestAnimationFrame(animate);
    };
    
    // Animation loop - always keep running to avoid restart delays
    const renderLoop = () => {
      animationIdRef.current = null;

      // Always update controls (needed for smooth transitions)
      const controlsChanged = controls.update();
      const now = performance.now();
      const hotspotDue = (now - lastHotspotUpdateRef.current) >= hotspotIntervalMs;

      // Determine if we should actually render a frame
      const shouldRenderFrame =
        shouldRenderRef.current && (
          needsRenderRef.current ||
          cameraAnimationRef.current !== null ||
          controlsChanged ||
          hotspotDue
        );

      // Always continue the loop, but only render when needed
      if (!shouldRenderFrame) {
        // Don't render, but keep loop running
        animationIdRef.current = requestAnimationFrame(renderLoop);
        return;
      }

      // Only update hotspots if scene is visible and not transitioning heavily
      // Note: transitionProgress is passed as prop, check via fadeModelRef instead
      if (hotspotDue && shouldRenderRef.current && fadeModelRef.current > 0.1) {
        lastHotspotUpdateRef.current = now;
        const time = now * 0.001;
        const fadeOpacity = fadeModelRef.current * 0.8;
        const needsTransparency = fadeModelRef.current < 1;
        
        // Batch hotspot updates for better performance
        hotspotsRef.current.forEach(({ hotspot }) => {
          if (hotspot.visible) {
            const pulse = Math.sin(time * PANORAMA_TOUR_CONFIG.hotspot.pulseSpeed + hotspot.position.x * 0.01) * 0.2 + 1;
            hotspot.scale.setScalar(pulse);
            
            if (hotspot.material) {
              hotspot.material.opacity = fadeOpacity;
              hotspot.material.transparent = needsTransparency;
            }
          }
        });
      }

      // Only render if we should render
      if (shouldRenderRef.current) {
        renderer.render(scene, camera);
      }
      needsRenderRef.current = false;
      animationIdRef.current = requestAnimationFrame(renderLoop);
    };

    requestRenderRef.current = () => {
      needsRenderRef.current = true;
      if (!animationIdRef.current) {
        animationIdRef.current = requestAnimationFrame(renderLoop);
      }
    };
    requestRenderRef.current();

    const handleResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      const pixelRatioCap = sceneConfig.pixelRatioCap ?? (window.devicePixelRatio || 1);
      const pixelRatio = Math.min(window.devicePixelRatio || 1, pixelRatioCap);
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(window.innerWidth, window.innerHeight);
      requestRenderRef.current();
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('click', onMouseClick);
      if (renderer.domElement) {
        renderer.domElement.removeEventListener('click', onMouseClick);
      }
      const axes = scene.getObjectByName('__enterprise_axes_helper__');
      if (axes) {
        scene.remove(axes);
      }
      
      if (cameraAnimationRef.current) {
        cancelAnimationFrame(cameraAnimationRef.current);
      }
      if (animationIdRef.current) {
        cancelAnimationFrame(animationIdRef.current);
      }
      
      if (controls) controls.dispose();
      if (mountRef.current && renderer.domElement) {
        mountRef.current.removeChild(renderer.domElement);
      }
      renderer.dispose();
      fadeMaterialsRef.current = [];
      requestRenderRef.current = () => {};
    };
  }, [panoramaNodes, onPanoramaClick]);
  
  useEffect(() => {
    const now = performance.now();
    // Throttle material updates to avoid excessive re-renders
    if (now - lastMaterialUpdateRef.current < materialUpdateThrottleMs) {
      return;
    }
    lastMaterialUpdateRef.current = now;
    
    let target = 1.0;
    if (!isVisible) {
      target = Math.max(0, 1 - transitionProgress);
    }
    fadeModelRef.current = target;
    const needsTransparency = target < 1;
    
    // Batch material updates
    const materials = fadeMaterialsRef.current;
    for (let i = 0; i < materials.length; i++) {
      const material = materials[i];
      if (!material) continue;
      material.opacity = target;
      material.transparent = needsTransparency;
    }
    
    // Update hotspot materials (opacity already handled in render loop for better performance)
    // Only update if not in render loop to avoid double updates
    if (!shouldRenderRef.current || transitionProgress >= 0.9) {
      const hotspotOpacity = target * 0.8;
      hotspotsRef.current.forEach(({ hotspot }) => {
        if (hotspot.material) {
          hotspot.material.opacity = hotspotOpacity;
          hotspot.material.transparent = needsTransparency;
        }
      });
    }
  }, [isVisible, transitionProgress]);

  return <div ref={mountRef} className="w-full h-full" />;
}

