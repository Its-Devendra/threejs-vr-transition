// Simple preloader/cache for Panolens and panorama images

const imageCache = new Map(); // url -> { img: HTMLImageElement, promise: Promise<HTMLImageElement> }
let panolensPromise = null;

export function preloadPanolens() {
  if (!panolensPromise) {
    panolensPromise = import('panolens');
  }
  return panolensPromise;
}

export function preloadPanorama(url, crossOrigin) {
  if (!url) return Promise.reject(new Error('preloadPanorama: url required'));
  const cached = imageCache.get(url);
  if (cached?.img) return Promise.resolve(cached.img);
  if (cached?.promise) return cached.promise;

  const promise = new Promise((resolve, reject) => {
    const img = new Image();
    if (crossOrigin) img.crossOrigin = crossOrigin;
    img.onload = () => {
      imageCache.set(url, { img, promise: Promise.resolve(img) });
      resolve(img);
    };
    img.onerror = (e) => {
      imageCache.delete(url);
      reject(e);
    };
    img.src = url;
  });

  imageCache.set(url, { img: null, promise });
  return promise;
}

export function getPreloadedImage(url) {
  const cached = imageCache.get(url);
  return cached?.img || null;
}



