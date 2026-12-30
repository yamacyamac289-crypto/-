let ytLoaderPromise = null;

/**
 * Loads the official YouTube IFrame Player API once per page session.
 * Resolves with window.YT or rejects if blocked/offline.
 */
export function loadYouTubeIframeApi(timeoutMs = 8000) {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('No window'));
  }
  if (window.YT && typeof window.YT.Player === 'function') {
    return Promise.resolve(window.YT);
  }
  if (ytLoaderPromise) return ytLoaderPromise;

  ytLoaderPromise = new Promise((resolve, reject) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        ytLoaderPromise = null;
        reject(new Error('YouTube API timeout'));
      }
    }, timeoutMs);

    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') {
        try {
          prevReady();
        } catch {
          // Ignore prior callback error
        }
      }
      if (!settled && window.YT && typeof window.YT.Player === 'function') {
        settled = true;
        window.clearTimeout(timer);
        resolve(window.YT);
      }
    };

    const existing = document.querySelector('script[src*="youtube.com/iframe_api"]');
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          ytLoaderPromise = null;
          reject(new Error('YouTube API failed to load'));
        }
      };
      document.head.appendChild(script);
    }
  });

  return ytLoaderPromise;
}
