/**
 * Enterprise VR Tour - Type Definitions
 * ======================================
 * 
 * Centralized type definitions and data structures for the VR tour system.
 * Ensures consistency and type safety across the entire application.
 */

/**
 * @typedef {Object} PanoramaNode
 * @property {number} id - Unique identifier for the panorama node
 * @property {number} x - X coordinate in source coordinate system (usually Z-up)
 * @property {number} y - Y coordinate in source coordinate system
 * @property {number} z - Z coordinate in source coordinate system
 * @property {number} qx - Quaternion X component (original orientation)
 * @property {number} qy - Quaternion Y component (original orientation)
 * @property {number} qz - Quaternion Z component (original orientation)
 * @property {number} qw - Quaternion W component (original orientation)
 * @property {string} image - Path to panorama image file
 * 
 * @typedef {Object} CameraState
 * @property {Vector3} position - Camera position in world space
 * @property {Quaternion} quaternion - Camera orientation
 * @property {Vector3} target - Look-at target point
 * @property {number} azimuthalAngle - Horizontal rotation (radians)
 * @property {number} polarAngle - Vertical rotation (radians)
 * 
 * @typedef {Object} CoordinateTransform
 * @property {Object} sourceSystem - Source coordinate system info
 * @property {string} sourceSystem.upAxis - 'Y' or 'Z'
 * @property {Object} targetSystem - Target coordinate system info
 * @property {string} targetSystem.upAxis - 'Y' or 'Z'
 */

/**
 * Validates a panorama node data structure
 * @param {any} node - Node to validate
 * @returns {boolean} - True if valid
 */
export function validatePanoramaNode(node) {
  if (!node || typeof node !== 'object') {
    console.error('❌ PanoramaNode: Invalid node object');
    return false;
  }
  
  const required = ['id', 'x', 'y', 'z', 'qx', 'qy', 'qz', 'qw', 'image'];
  const missing = required.filter(key => !(key in node));
  
  if (missing.length > 0) {
    console.error('❌ PanoramaNode: Missing required fields:', missing);
    return false;
  }
  
  if (typeof node.id !== 'number' || node.id <= 0) {
    console.error('❌ PanoramaNode: Invalid id:', node.id);
    return false;
  }
  
  const numericFields = ['x', 'y', 'z', 'qx', 'qy', 'qz', 'qw'];
  for (const field of numericFields) {
    if (typeof node[field] !== 'number' || !isFinite(node[field])) {
      console.error(`❌ PanoramaNode: Invalid ${field}:`, node[field]);
      return false;
    }
  }
  
  if (typeof node.image !== 'string' || node.image.length === 0) {
    console.error('❌ PanoramaNode: Invalid image path:', node.image);
    return false;
  }
  
  // Validate quaternion (should be normalized)
  const quatLength = Math.sqrt(
    node.qx * node.qx + 
    node.qy * node.qy + 
    node.qz * node.qz + 
    node.qw * node.qw
  );
  
  if (Math.abs(quatLength - 1.0) > 0.1) {
    console.warn('⚠️ PanoramaNode: Quaternion not normalized (length:', quatLength.toFixed(3) + ')');
  }
  
  return true;
}

/**
 * Creates a validated PanoramaNode
 * @param {Object} data - Raw node data
 * @returns {PanoramaNode|null} - Validated node or null
 */
export function createPanoramaNode(data) {
  if (!validatePanoramaNode(data)) {
    return null;
  }
  
  return {
    id: data.id,
    x: data.x,
    y: data.y,
    z: data.z,
    qx: data.qx,
    qy: data.qy,
    qz: data.qz,
    qw: data.qw,
    image: data.image,
    // Preserve transformed fields if they exist
    transformedPosition: data.transformedPosition,
    transformedQuaternion: data.transformedQuaternion
  };
}

/**
 * Logs a PanoramaNode in a formatted way
 * @param {PanoramaNode} node - Node to log
 * @param {string} prefix - Optional prefix for log message
 */
export function logPanoramaNode(node, prefix = '📍') {
  if (!node) {
    console.log(`${prefix} [Invalid Node]`);
    return;
  }
  
  console.log(`${prefix} PanoramaNode #${node.id}:`);
  console.log(`   Position: (${node.x.toFixed(2)}, ${node.y.toFixed(2)}, ${node.z.toFixed(2)})`);
  console.log(`   Orientation: Q(${node.qx.toFixed(3)}, ${node.qy.toFixed(3)}, ${node.qz.toFixed(3)}, ${node.qw.toFixed(3)})`);
  console.log(`   Image: ${node.image}`);
}

export default {
  validatePanoramaNode,
  createPanoramaNode,
  logPanoramaNode
};

