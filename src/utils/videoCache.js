const VIDEO_BYTES_CACHE_NAME = 'miraj-video-bytes-v1';

export function isBrowserVideoCacheSupported() {
  return typeof window !== 'undefined' && 'caches' in window && typeof window.caches.open === 'function';
}

function toAbsoluteUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  try {
    return new URL(rawUrl, window.location.origin).href;
  } catch {
    return '';
  }
}

export async function isVideoCachedInBrowser(rawUrl) {
  if (!isBrowserVideoCacheSupported() || !rawUrl) {
    return { cached: false, sizeBytes: 0 };
  }
  const key = toAbsoluteUrl(rawUrl);
  if (!key) return { cached: false, sizeBytes: 0 };
  try {
    const cache = await window.caches.open(VIDEO_BYTES_CACHE_NAME);
    const match = await cache.match(key);
    if (!match) return { cached: false, sizeBytes: 0 };
    const lenHeader = Number(match.headers.get('content-length') || match.headers.get('x-miraj-size') || 0);
    return { cached: true, sizeBytes: Number.isFinite(lenHeader) ? lenHeader : 0 };
  } catch {
    return { cached: false, sizeBytes: 0 };
  }
}

export async function getCachedVideoBlobUrl(rawUrl) {
  if (!isBrowserVideoCacheSupported() || !rawUrl) return null;
  const key = toAbsoluteUrl(rawUrl);
  if (!key) return null;
  try {
    const cache = await window.caches.open(VIDEO_BYTES_CACHE_NAME);
    const match = await cache.match(key);
    if (!match) return null;
    const blob = await match.blob();
    if (!blob || blob.size === 0) return null;
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

export async function cacheVideoInBrowser(rawUrl, onProgress) {
  if (!isBrowserVideoCacheSupported()) {
    return { ok: false, reason: 'unsupported' };
  }
  const key = toAbsoluteUrl(rawUrl);
  if (!key) return { ok: false, reason: 'invalid' };

  try {
    const res = await fetch(key, { mode: 'cors', credentials: 'same-origin' });
    if (!res.ok || res.type === 'opaque') {
      return { ok: false, reason: 'cors' };
    }

    const totalHeader = Number(res.headers.get('content-length') || 0);
    let blob;

    if (res.body && typeof res.body.getReader === 'function' && totalHeader > 0) {
      const reader = res.body.getReader();
      const chunks = [];
      let received = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          received += value.byteLength;
          if (onProgress) {
            onProgress(Math.min(99, Math.round((received / totalHeader) * 100)));
          }
        }
      }
      blob = new Blob(chunks, { type: res.headers.get('content-type') || 'video/mp4' });
    } else {
      blob = await res.blob();
    }

    const cache = await window.caches.open(VIDEO_BYTES_CACHE_NAME);
    const headers = new Headers();
    headers.set('content-type', blob.type || 'video/mp4');
    headers.set('content-length', String(blob.size));
    headers.set('x-miraj-size', String(blob.size));
    headers.set('x-miraj-cached-at', new Date().toISOString());

    await cache.put(key, new Response(blob, { status: 200, headers }));
    if (onProgress) onProgress(100);
    return { ok: true, sizeBytes: blob.size, blobUrl: URL.createObjectURL(blob) };
  } catch (err) {
    const name = err?.name || '';
    if (name === 'QuotaExceededError') {
      return { ok: false, reason: 'quota' };
    }
    return { ok: false, reason: 'network' };
  }
}

export async function removeCachedVideoFromBrowser(rawUrl) {
  if (!isBrowserVideoCacheSupported() || !rawUrl) return;
  const key = toAbsoluteUrl(rawUrl);
  if (!key) return;
  try {
    const cache = await window.caches.open(VIDEO_BYTES_CACHE_NAME);
    await cache.delete(key);
  } catch {
    // Ignore errors
  }
}

export async function clearAllCachedVideosFromBrowser() {
  if (!isBrowserVideoCacheSupported()) return;
  try {
    await window.caches.delete(VIDEO_BYTES_CACHE_NAME);
  } catch {
    // Ignore errors
  }
}

export async function getBrowserVideoCacheSummary() {
  if (!isBrowserVideoCacheSupported()) return { count: 0, totalBytes: 0 };
  try {
    const cache = await window.caches.open(VIDEO_BYTES_CACHE_NAME);
    const keys = await cache.keys();
    let totalBytes = 0;
    for (const req of keys) {
      const match = await cache.match(req);
      if (match) {
        totalBytes += Number(match.headers.get('content-length') || match.headers.get('x-miraj-size') || 0);
      }
    }
    return { count: keys.length, totalBytes };
  } catch {
    return { count: 0, totalBytes: 0 };
  }
}
