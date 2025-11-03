/**
 * Enterprise VR Tour - Coordinate Transformer
 * ============================================
 * 
 * Handles all coordinate system transformations between different conventions.
 * 
 * Key Transformations:
 * - Z-up (Blender, 3DS Max, OBJ standard) → Y-up (Three.js, WebGL standard)
 * - Quaternion rotations between coordinate systems
 * - Position translations with proper axis mapping
 */

import * as THREE from 'three';

/**
 * Coordinate System Transformer
 * 
 * Handles conversion between Z-up (modeling software) and Y-up (Three.js) systems.
 * This is critical for proper model and camera positioning.
 */
export class CoordinateTransformer {
  /**
   * Creates a new coordinate transformer
   * @param {Object} config - Configuration options
   * @param {string} config.sourceSystem - 'Z-up' or 'Y-up'
   * @param {string} config.targetSystem - 'Z-up' or 'Y-up'
   */
  constructor(config = {}) {
    this.sourceSystem = config.sourceSystem || 'Z-up';
    this.targetSystem = config.targetSystem || 'Y-up';
    
    // Store rotation quaternion for Z-up → Y-up conversion
    this._rotationQuat = null;
    this._computeRotationQuat();
    
    console.log(`✅ CoordinateTransformer initialized: ${this.sourceSystem} → ${this.targetSystem}`);
  }
  
  /**
   * Compute and cache the rotation quaternion for Z-up → Y-up conversion
   * Rotation: -90° around X-axis
   */
  _computeRotationQuat() {
    if (this.sourceSystem === 'Z-up' && this.targetSystem === 'Y-up') {
      this._rotationQuat = new THREE.Quaternion();
      this._rotationQuat.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
    } else if (this.sourceSystem === 'Y-up' && this.targetSystem === 'Z-up') {
      // Inverse transformation: +90° around X-axis
      this._rotationQuat = new THREE.Quaternion();
      this._rotationQuat.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
    } else {
      // No transformation needed
      this._rotationQuat = new THREE.Quaternion(); // Identity
    }
  }
  
  /**
   * Transform a 3D position from source to target coordinate system
   * 
   * Z-up → Y-up: (x, y, z) → (x, z, -y)
   *   - Original X stays as X
   *   - Original Z becomes Y (up)
   *   - Original Y becomes -Z (forward)
   * 
   * @param {THREE.Vector3|Object} position - Position to transform
   * @param {number} [position.x] - X coordinate
   * @param {number} [position.y] - Y coordinate
   * @param {number} [position.z] - Z coordinate
   * @returns {THREE.Vector3} - Transformed position
   */
  transformPosition(position) {
    if (!position) {
      console.error('❌ transformPosition: Invalid position');
      return new THREE.Vector3();
    }
    
    const source = position instanceof THREE.Vector3 
      ? position 
      : new THREE.Vector3(position.x, position.y, position.z);
    
    if (this.sourceSystem === 'Z-up' && this.targetSystem === 'Y-up') {
      // Z-up → Y-up transformation
      const transformed = new THREE.Vector3(source.x, source.z, -source.y);
      
      console.log(`🔄 Position transform: (${source.x.toFixed(2)}, ${source.y.toFixed(2)}, ${source.z.toFixed(2)}) → (${transformed.x.toFixed(2)}, ${transformed.y.toFixed(2)}, ${transformed.z.toFixed(2)})`);
      
      return transformed;
    }
    
    if (this.sourceSystem === 'Y-up' && this.targetSystem === 'Z-up') {
      // Y-up → Z-up transformation (inverse)
      return new THREE.Vector3(source.x, -source.z, source.y);
    }
    
    // No transformation needed
    return source.clone();
  }
  
  /**
   * Transform a quaternion from source to target coordinate system
   * 
   * @param {THREE.Quaternion|Object} quaternion - Quaternion to transform
   * @param {number} [quaternion.x] - QX component
   * @param {number} [quaternion.y] - QY component
   * @param {number} [quaternion.z] - QZ component
   * @param {number} [quaternion.w] - QW component
   * @returns {THREE.Quaternion} - Transformed quaternion
   */
  transformQuaternion(quaternion) {
    if (!quaternion) {
      console.error('❌ transformQuaternion: Invalid quaternion');
      return new THREE.Quaternion();
    }
    
    const source = quaternion instanceof THREE.Quaternion
      ? quaternion
      : new THREE.Quaternion(quaternion.x, quaternion.y, quaternion.z, quaternion.w);
    
    if (!this._rotationQuat) {
      return source.clone();
    }
    
    // Apply rotation: pre-multiply with rotation quaternion
    // CRITICAL: Order matters! rotation * source_quaternion
    const transformed = this._rotationQuat.clone().multiply(source);
    
    console.log(`🔄 Quaternion transform: Q(${source.x.toFixed(3)}, ${source.y.toFixed(3)}, ${source.z.toFixed(3)}, ${source.w.toFixed(3)}) → Q(${transformed.x.toFixed(3)}, ${transformed.y.toFixed(3)}, ${transformed.z.toFixed(3)}, ${transformed.w.toFixed(3)})`);
    
    return transformed;
  }
  
  /**
   * Transform a complete panorama node from source to target coordinate system
   * 
   * @param {Object} node - Panorama node with x, y, z, qx, qy, qz, qw
   * @returns {Object} - Transformed node with position and quaternion
   */
  transformNode(node) {
    if (!node) {
      console.error('❌ transformNode: Invalid node');
      return null;
    }
    
    const transformedPosition = this.transformPosition({ x: node.x, y: node.y, z: node.z });
    const transformedQuaternion = this.transformQuaternion({ x: node.qx, y: node.qy, z: node.qz, w: node.qw });
    
    return {
      ...node,
      transformedPosition,
      transformedQuaternion
    };
  }
  
  /**
   * Get information about the current transformation
   * @returns {Object} - Transformation info
   */
  getInfo() {
    return {
      sourceSystem: this.sourceSystem,
      targetSystem: this.targetSystem,
      isIdentity: this._rotationQuat ? this._rotationQuat.equals(new THREE.Quaternion()) : true
    };
  }
}

/**
 * Create a default Z-up → Y-up transformer
 * @returns {CoordinateTransformer}
 */
export function createDefaultTransformer() {
  return new CoordinateTransformer({
    sourceSystem: 'Z-up',
    targetSystem: 'Y-up'
  });
}

export default CoordinateTransformer;

