/**
 * Enterprise VR Tour - Performance Monitor
 * =========================================
 * 
 * Optional performance monitoring for debugging and optimization.
 * Can be enabled via URL parameter: ?perf=true
 */

const isEnabled = typeof window !== 'undefined' && window.location.search.includes('perf=true');
const stats = {
  frameCount: 0,
  lastFpsUpdate: performance.now(),
  fps: 0,
  frameTime: 0,
  renderTime: 0,
  minFrameTime: Infinity,
  maxFrameTime: 0
};

let rafId = null;

/**
 * Start performance monitoring
 */
export function startPerformanceMonitor() {
  if (!isEnabled) return;
  
  const measureFrame = () => {
    const start = performance.now();
    
    rafId = requestAnimationFrame(() => {
      const frameTime = performance.now() - start;
      stats.frameCount++;
      stats.frameTime = frameTime;
      stats.minFrameTime = Math.min(stats.minFrameTime, frameTime);
      stats.maxFrameTime = Math.max(stats.maxFrameTime, frameTime);
      
      const now = performance.now();
      const elapsed = now - stats.lastFpsUpdate;
      
      if (elapsed >= 1000) {
        stats.fps = Math.round((stats.frameCount * 1000) / elapsed);
        stats.frameCount = 0;
        stats.lastFpsUpdate = now;
        
        // Log performance stats
        console.log(`📊 Performance: ${stats.fps} FPS | Frame: ${stats.frameTime.toFixed(2)}ms | Min: ${stats.minFrameTime.toFixed(2)}ms | Max: ${stats.maxFrameTime.toFixed(2)}ms`);
        
        // Reset min/max every second
        stats.minFrameTime = Infinity;
        stats.maxFrameTime = 0;
      }
      
      measureFrame();
    });
  };
  
  measureFrame();
}

/**
 * Stop performance monitoring
 */
export function stopPerformanceMonitor() {
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
}

/**
 * Get current performance stats
 */
export function getPerformanceStats() {
  return { ...stats };
}

/**
 * Measure execution time of a function
 */
export function measureTime(name, fn) {
  if (!isEnabled) return fn();
  
  const start = performance.now();
  const result = fn();
  const duration = performance.now() - start;
  
  if (duration > 16) { // Only log if > 1 frame
    console.log(`⏱️ ${name}: ${duration.toFixed(2)}ms`);
  }
  
  return result;
}

/**
 * Measure async function execution time
 */
export async function measureTimeAsync(name, fn) {
  if (!isEnabled) return fn();
  
  const start = performance.now();
  const result = await fn();
  const duration = performance.now() - start;
  
  if (duration > 16) { // Only log if > 1 frame
    console.log(`⏱️ ${name}: ${duration.toFixed(2)}ms`);
  }
  
  return result;
}

export default {
  startPerformanceMonitor,
  stopPerformanceMonitor,
  getPerformanceStats,
  measureTime,
  measureTimeAsync,
  isEnabled
};

