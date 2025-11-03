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
import { validatePanoramaNode } from '../../types';

export default function EnterpriseScene3D({ panoramaNodes, onPanoramaClick, isVisible }) {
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
  
  // Enterprise utilities
  const transformerRef = useRef(null);
  const orientationManagerRef = useRef(null);
  const buildingGroupRef = useRef(null);
  const buildingCenterRef = useRef(new THREE.Vector3(0, 0, 0));

  useEffect(() => {
    if (!mountRef.current || !isVisible) return;

    console.log('🏗️ Initializing Enterprise 3D Scene');
    console.log('═══════════════════════════════════════════');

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

    orientationManagerRef.current.logConfig();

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
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    mountRef.current.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
    scene.add(ambientLight);

    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
    directionalLight.position.set(50, 100, 50);
    directionalLight.castShadow = true;
    directionalLight.shadow.mapSize.width = 2048;
    directionalLight.shadow.mapSize.height = 2048;
    directionalLight.shadow.camera.near = 0.5;
    directionalLight.shadow.camera.far = 500;
    directionalLight.shadow.camera.left = -200;
    directionalLight.shadow.camera.right = 200;
    directionalLight.shadow.camera.top = 200;
    directionalLight.shadow.camera.bottom = -200;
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

    // Load OBJ model
    const loader = new OBJLoader();
    loader.load(
      '/assets/highpoly28102025.obj',
      (object) => {
        console.log('✅ OBJ model loaded successfully');
        
        // Filter building objects (same as old Scene.js)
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
        
        console.log(`Found ${buildingObjects.length} building mesh objects`);
        
        // Create building group
        const buildingGroup = new THREE.Group();
        buildingObjects.forEach((mesh) => buildingGroup.add(mesh.clone()));
        
        // Remove original and add building group
        while (object.children.length > 0) {
          object.remove(object.children[0]);
        }
        object.add(buildingGroup);
        
        // Calculate bounding box
        let box = new THREE.Box3().setFromObject(buildingGroup);
        let center = box.getCenter(new THREE.Vector3());
        let size = box.getSize(new THREE.Vector3());
        
        // Place building on ground
        buildingGroup.position.x -= center.x;
        buildingGroup.position.z -= center.z;
        buildingGroup.position.y -= box.min.y;
        
        // Apply Z-up → Y-up conversion
        console.log('Applying Z-up → Y-up conversion: rotateX(-90°)');
        buildingGroup.rotation.x = -Math.PI / 2;
        
        // Recompute bounds after rotation
        box = new THREE.Box3().setFromObject(buildingGroup);
        center = box.getCenter(new THREE.Vector3());
        size = box.getSize(new THREE.Vector3());
        buildingGroup.position.x -= center.x;
        buildingGroup.position.z -= center.z;
        buildingGroup.position.y -= box.min.y;

        // Store building reference
        buildingGroupRef.current = buildingGroup;
        buildingCenterRef.current = center.clone(); // Store center for hotspot centering
        orientationManagerRef.current.setBuildingCenter(new THREE.Vector3(0, 0, 0));
        
        console.log('🏗️ Building group position after centering:', {
          x: buildingGroup.position.x.toFixed(2),
          y: buildingGroup.position.y.toFixed(2),
          z: buildingGroup.position.z.toFixed(2)
        });

        console.log('🏗️ Building centered at:', buildingCenterRef.current);
        console.log('   Building size:', {
          x: size.x.toFixed(2),
          y: size.y.toFixed(2),
          z: size.z.toFixed(2)
        });

        // Apply materials
        object.traverse((child) => {
          if (child.isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
            child.material = new THREE.MeshStandardMaterial({
              color: 0xaaaaaa,
              roughness: 0.7,
              metalness: 0.3,
              side: THREE.DoubleSide,
            });
          }
        });

        scene.add(object);
        modelRef.current = object;

        // Fit camera
        try {
          const newBox = new THREE.Box3().setFromObject(buildingGroup);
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
          console.warn('Could not fit camera:', e);
        }

        // Create hotspots
        createHotspots();
        
        // Add axes helper if enabled
        if (PANORAMA_TOUR_CONFIG.ui.showAxesHelper) {
          const axesHelper = new THREE.AxesHelper(PANORAMA_TOUR_CONFIG.ui.axesHelperSize);
          axesHelper.position.set(0, 0, 0);
          scene.add(axesHelper);
          console.log('🎯 Added XYZ axes at origin');
        }

        if (modelRef.current) {
          modelRef.current.traverse((child) => {
            if (child.isMesh && child.material) {
              child.material.opacity = 1;
              child.material.transparent = false;
            }
          });
        }
      },
      (progress) => {
        const percentComplete = (progress.loaded / progress.total) * 100;
        console.log('Model loading:', percentComplete.toFixed(2) + '%');
      },
      (error) => {
        console.error('❌ Error loading OBJ:', error);
      }
    );

    // Create ground
    const groundGeometry = new THREE.PlaneGeometry(1000, 1000);
    const groundMaterial = new THREE.MeshStandardMaterial({ 
      color: 0x444444,
      roughness: 0.8,
      metalness: 0.2,
    });
    const ground = new THREE.Mesh(groundGeometry, groundMaterial);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = 0;
    ground.receiveShadow = true;
    scene.add(ground);

    // Create hotspots
    const hotspotGroup = new THREE.Group();
    scene.add(hotspotGroup);
    
    function createHotspots() {
      console.log('\n🎯 Creating hotspots:');
      console.log('═══════════════════════════════');
      
      while (hotspotGroup.children.length > 0) {
        hotspotGroup.remove(hotspotGroup.children[0]);
      }
      hotspotsRef.current = [];
      
      panoramaNodes.forEach((node) => {
        if (!validatePanoramaNode(node)) {
          console.error(`Skipping invalid node #${node.id}`);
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
        
        console.log(`\nHotspot ${node.id}:`);
        console.log(`  Original (Z-up): (${node.x.toFixed(2)}, ${node.y.toFixed(2)}, ${node.z.toFixed(2)})`);
        console.log(`  Transformed (Y-up): (${transformedNode.transformedPosition.x.toFixed(2)}, ${transformedNode.transformedPosition.y.toFixed(2)}, ${transformedNode.transformedPosition.z.toFixed(2)})`);
        console.log(`  After centering: (${finalPosition.x.toFixed(2)}, ${finalPosition.y.toFixed(2)}, ${finalPosition.z.toFixed(2)})`);

        // Create hotspot geometry
        const geometry = new THREE.SphereGeometry(
          PANORAMA_TOUR_CONFIG.hotspot.radius, 
          16, 
          16
        );
        const material = new THREE.MeshStandardMaterial({
          color: PANORAMA_TOUR_CONFIG.hotspot.color,
          emissive: PANORAMA_TOUR_CONFIG.hotspot.emissiveColor,
          transparent: true,
          opacity: PANORAMA_TOUR_CONFIG.hotspot.opacity,
        });
        const hotspot = new THREE.Mesh(geometry, material);
        hotspot.position.copy(finalPosition);
        hotspot.castShadow = true;
        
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
      
      console.log(`✅ Created ${hotspotsRef.current.length} hotspots`);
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
        
        console.log(`✅ Hotspot #${node.id} clicked`);
        
        controls.enabled = false;
        event.preventDefault();
        event.stopPropagation();
        isAnimatingRef.current = true;
        
        // Animate camera
        animateCameraToHotspot(node, () => {
          controls.enabled = true;
          isAnimatingRef.current = false;
          console.log('📷 3D camera ready - triggering panorama');
          onPanoramaClick(node);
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
        console.error('❌ Could not calculate camera state');
        if (onComplete) onComplete();
        return;
      }

      const targetPosition = cameraState.position;
      const targetQuaternion = cameraState.quaternion ? cameraState.quaternion.clone() : null;
      const targetLookAt = cameraState.target ? cameraState.target.clone() : new THREE.Vector3(0, 0, 0);
      const duration = PANORAMA_TOUR_CONFIG.camera.animationDuration;
      const fadeStartTime = Date.now();
      const fadeDuration = PANORAMA_TOUR_CONFIG.camera.fadeStartDelay;
      const startTime = Date.now();
      const easingFunc = getEasingFunction(PANORAMA_TOUR_CONFIG.camera.easingFunction);

      const animate = () => {
        const elapsed = Date.now() - startTime;
        const progress = Math.min(elapsed / duration, 1);
        const eased = easingFunc(progress);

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

        // Fade out
        const fadeElapsed = Date.now() - fadeStartTime;
        if (fadeElapsed > fadeDuration) {
          const fadeProgress = Math.min((fadeElapsed - fadeDuration) / PANORAMA_TOUR_CONFIG.camera.fadeDuration, 1);
          fadeModelRef.current = 1 - fadeProgress;
        }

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
          
          console.log('✅ 3D Camera animation complete');
          console.log('  Final camera position:', {
            x: camera.position.x.toFixed(2),
            y: camera.position.y.toFixed(2),
            z: camera.position.z.toFixed(2)
          });
          console.log('  Final camera quaternion:', {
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
    
    // Animation loop
    const animate = () => {
      animationIdRef.current = requestAnimationFrame(animate);
      controls.update();

      // Pulse hotspots
      const time = Date.now() * 0.001;
      hotspotsRef.current.forEach(({ hotspot }) => {
        const pulse = Math.sin(time * PANORAMA_TOUR_CONFIG.hotspot.pulseSpeed + hotspot.position.x * 0.01) * 0.2 + 1;
        hotspot.scale.setScalar(pulse);
      });

      // Apply fade
      if (modelRef.current) {
        modelRef.current.traverse((child) => {
          if (child.isMesh && child.material) {
            if (Array.isArray(child.material)) {
              child.material.forEach((mat) => {
                if (mat.opacity !== undefined) {
                  mat.opacity = fadeModelRef.current;
                  mat.transparent = fadeModelRef.current < 1;
                }
              });
            } else {
              child.material.opacity = fadeModelRef.current;
              child.material.transparent = fadeModelRef.current < 1;
            }
          }
        });
      }
      
      hotspotsRef.current.forEach(({ hotspot }) => {
        if (hotspot.material) {
          hotspot.material.opacity = fadeModelRef.current * 0.8;
        }
      });

      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('click', onMouseClick);
      if (renderer.domElement) {
        renderer.domElement.removeEventListener('click', onMouseClick);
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
    };
  }, [panoramaNodes, onPanoramaClick, isVisible]);
  
  useEffect(() => {
    if (isVisible) {
      fadeModelRef.current = 1.0;
    }
  }, [isVisible]);

  return <div ref={mountRef} className="w-full h-full" />;
}

