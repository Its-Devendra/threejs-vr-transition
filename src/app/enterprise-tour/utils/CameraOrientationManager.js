/**
 * Enterprise VR Tour - Camera Orientation Manager
 * ================================================
 * 
 * Unified camera orientation management for both 3D and panorama cameras.
 * Ensures perfect alignment between 3D model camera and panorama viewer.
 * 
 * Core Principles:
 * 1. Single source of truth for camera orientation
 * 2. Consistent calculations across both systems
 * 3. Proper quaternion handling and conversion
 * 4. Support for different orientation modes
 */

import * as THREE from 'three';

/**
 * Camera Orientation Manager
 * 
 * Manages camera orientation for seamless transitions between 3D and panorama views.
 * Uses unified quaternion-based calculations to ensure perfect alignment.
 */
export class CameraOrientationManager {
  /**
   * Creates a new camera orientation manager
   * @param {Object} config - Configuration options
   * @param {CoordinateTransformer} [config.transformer] - Coordinate transformer instance
   * @param {string} [config.orientationMode] - 'quaternion' or 'lookAt'
   */
  constructor(config = {}) {
    this.transformer = config.transformer || null;
    this.orientationMode = config.orientationMode || 'quaternion';
    this.buildingCenter = config.buildingCenter || new THREE.Vector3(0, 0, 0);
    
    console.log(`✅ CameraOrientationManager initialized with mode: ${this.orientationMode}`);
  }
  
  /**
   * Calculate camera orientation from a panorama node
   * 
   * @param {Object} node - Panorama node with position and quaternion
   * @param {Object} options - Calculation options
   * @param {boolean} [options.useOriginalQuaternion=true] - Use original captured quaternion
   * @param {boolean} [options.lookAtBuilding=false] - Force look-at-building orientation
   * @param {boolean} [options.horizonLevel=false] - Keep pitch at horizon
   * @returns {Object} - Camera state with position, quaternion, and angles
   */
  calculateCameraOrientation(node, options = {}) {
    const {
      useOriginalQuaternion = true,
      lookAtBuilding = false,
      horizonLevel = true
    } = options;
    
    if (!node) {
      console.error('❌ calculateCameraOrientation: Invalid node');
      return null;
    }
    
    console.log(`\n📐 Calculating camera orientation for Node #${node.id}`);
    console.log('═══════════════════════════════════════════════════');
    
    // 1. Get transformed position
    const position = node.transformedPosition || 
                     (this.transformer 
                       ? this.transformer.transformPosition(node)
                       : new THREE.Vector3(node.x, node.y, node.z));
    
    console.log('📍 Camera Position:', {
      x: position.x.toFixed(2),
      y: position.y.toFixed(2),
      z: position.z.toFixed(2)
    });
    
    let quaternion;
    let azimuthalAngle = 0;
    let polarAngle = Math.PI / 2; // Horizon level by default
    
    if (lookAtBuilding || !useOriginalQuaternion) {
      // MODE 1: Calculate orientation to look at building center
      quaternion = this._calculateLookAtBuildingQuaternion(position);
      
      // Extract angles from quaternion
      const angles = this._quaternionToAngles(quaternion);
      azimuthalAngle = angles.azimuthal;
      polarAngle = angles.polar;
      
      console.log('🎯 Mode: Look-at-building (calculated)');
      console.log('  Building center:', {
        x: this.buildingCenter.x.toFixed(2),
        y: this.buildingCenter.y.toFixed(2),
        z: this.buildingCenter.z.toFixed(2)
      });
    } else {
      // MODE 2: Use original captured quaternion
      quaternion = node.transformedQuaternion || 
                   (this.transformer 
                     ? this.transformer.transformQuaternion(node)
                     : new THREE.Quaternion(node.qx, node.qy, node.qz, node.qw));
      
      // Extract angles from quaternion
      const angles = this._quaternionToAngles(quaternion);
      azimuthalAngle = angles.azimuthal;
      
      // Optionally keep horizon level even when using original quaternion
      if (horizonLevel) {
        // Override polar angle to horizon
        polarAngle = Math.PI / 2;
        console.log('🎯 Mode: Original quaternion + horizon-level pitch');
      } else {
        polarAngle = angles.polar;
        console.log('🎯 Mode: Original quaternion (full orientation)');
      }
      
      // Recompute quaternion if we modified polar angle
      if (horizonLevel) {
        quaternion = this._anglesToQuaternion(azimuthalAngle, polarAngle);
      }
    }
    
    console.log('📐 Orientation:');
    console.log('  Quaternion: Q(' + 
                quaternion.x.toFixed(4) + ', ' +
                quaternion.y.toFixed(4) + ', ' +
                quaternion.z.toFixed(4) + ', ' +
                quaternion.w.toFixed(4) + ')');
    console.log('  Azimuthal (yaw):', THREE.MathUtils.radToDeg(azimuthalAngle).toFixed(1) + '°');
    console.log('  Polar (pitch):', THREE.MathUtils.radToDeg(polarAngle).toFixed(1) + '°');
    
    return {
      position,
      quaternion,
      azimuthalAngle,
      polarAngle,
      target: this.buildingCenter.clone()
    };
  }
  
  /**
   * Calculate quaternion to look at building center from a position
   * @private
   */
  _calculateLookAtBuildingQuaternion(position) {
    // Direction to building center
    const direction = new THREE.Vector3().subVectors(this.buildingCenter, position);
    
    // Project onto horizontal plane (XZ plane) to get yaw
    const horizontalDirection = new THREE.Vector3(direction.x, 0, direction.z);
    
    // Calculate azimuthal angle (yaw)
    const azimuthalAngle = Math.atan2(horizontalDirection.x, horizontalDirection.z);
    
    // Keep pitch at horizon (Math.PI / 2)
    const polarAngle = Math.PI / 2;
    
    return this._anglesToQuaternion(azimuthalAngle, polarAngle);
  }
  
  /**
   * Convert quaternion to azimuthal and polar angles
   * @private
   */
  _quaternionToAngles(quaternion) {
    // Get forward direction from quaternion
    const forward = new THREE.Vector3(0, 0, -1);
    forward.applyQuaternion(quaternion);
    
    // Azimuthal angle (yaw): rotation around Y-axis (horizontal)
    const azimuthalAngle = Math.atan2(forward.x, forward.z);
    
    // Polar angle (pitch): angle from Y-axis (vertical)
    // 0 = looking up, π/2 = horizon, π = looking down
    const polarAngle = Math.acos(Math.max(-1, Math.min(1, forward.y / forward.length())));
    
    return { azimuthal: azimuthalAngle, polar: polarAngle };
  }
  
  /**
   * Convert azimuthal and polar angles to quaternion
   * @private
   */
  _anglesToQuaternion(azimuthalAngle, polarAngle) {
    // Create quaternion from spherical coordinates
    const quaternion = new THREE.Quaternion();
    
    // Y-axis rotation (azimuthal/yaw)
    const yRotation = new THREE.Quaternion();
    yRotation.setFromAxisAngle(new THREE.Vector3(0, 1, 0), azimuthalAngle);
    
    // X-axis rotation (polar/pitch - adjusted)
    const xRotation = new THREE.Quaternion();
    const adjustedPitch = polarAngle - Math.PI / 2; // Adjust: 0 at horizon
    xRotation.setFromAxisAngle(new THREE.Vector3(1, 0, 0), adjustedPitch);
    
    // Combine rotations
    quaternion.multiplyQuaternions(yRotation, xRotation);
    
    return quaternion;
  }
  
  /**
   * Apply camera state to a Three.js camera
   * 
   * @param {THREE.PerspectiveCamera} camera - Camera to update
   * @param {Object} cameraState - Camera state from calculateCameraOrientation
   * @returns {boolean} - True if successful
   */
  applyToCamera(camera, cameraState) {
    if (!camera || !cameraState) {
      console.error('❌ applyToCamera: Invalid camera or state');
      return false;
    }
    
    // Set position
    camera.position.copy(cameraState.position);
    
    // Set quaternion
    if (cameraState.quaternion) {
      camera.quaternion.copy(cameraState.quaternion);
    } else {
      // Fallback to lookAt if quaternion not provided
      camera.lookAt(cameraState.target);
    }
    
    camera.updateMatrixWorld(true);
    
    console.log('✅ Applied camera state to Three.js camera');
    
    return true;
  }
  
  /**
   * Extract azimuthal and polar angles for OrbitControls
   * 
   * @param {Object} cameraState - Camera state from calculateCameraOrientation
   * @returns {Object} - { azimuthalAngle, polarAngle }
   */
  getOrbitControlAngles(cameraState) {
    if (!cameraState) {
      console.error('❌ getOrbitControlAngles: Invalid camera state');
      return null;
    }
    
    return {
      azimuthalAngle: cameraState.azimuthalAngle,
      polarAngle: cameraState.polarAngle
    };
  }
  
  /**
   * Set building center reference point
   * @param {THREE.Vector3} center - Building center position
   */
  setBuildingCenter(center) {
    if (center instanceof THREE.Vector3) {
      this.buildingCenter = center.clone();
      console.log('🏗️ Building center updated:', {
        x: center.x.toFixed(2),
        y: center.y.toFixed(2),
        z: center.z.toFixed(2)
      });
    }
  }
  
  /**
   * Log current configuration
   */
  logConfig() {
    console.log('\n📋 CameraOrientationManager Configuration:');
    console.log('═════════════════════════════════════════');
    console.log('  Orientation Mode:', this.orientationMode);
    console.log('  Has Transformer:', !!this.transformer);
    console.log('  Building Center:', {
      x: this.buildingCenter.x.toFixed(2),
      y: this.buildingCenter.y.toFixed(2),
      z: this.buildingCenter.z.toFixed(2)
    });
  }
}

/**
 * Create a default camera orientation manager
 * @param {Object} config - Configuration options
 * @returns {CameraOrientationManager}
 */
export function createCameraOrientationManager(config = {}) {
  return new CameraOrientationManager(config);
}

export default CameraOrientationManager;

