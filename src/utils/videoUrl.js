/**
 * Converts YouTube, Google Drive, Vimeo, or external/local video links
 * into clean in-browser embed URLs and direct download URLs whenever available.
 */
export function resolveVideoSource(rawUrl, startSeconds = 0) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return {
      kind: 'direct',
      provider: 'none',
      videoId: '',
      src: '',
      originalUrl: '',
      downloadUrl: '',
      canDirectDownload: false,
      label: '',
    };
  }
  const trimmed = rawUrl.trim();
  const startInt = Math.max(0, Math.floor(Number(startSeconds) || 0));

  if (trimmed.startsWith('/')) {
    return {
      kind: 'direct',
      provider: 'local',
      videoId: '',
      src: trimmed,
      originalUrl: trimmed,
      downloadUrl: trimmed,
      canDirectDownload: true,
      label: 'MP4',
    };
  }

  try {
    const u = new URL(trimmed);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    const originParam =
      typeof window !== 'undefined' && window.location?.origin
        ? `&origin=${encodeURIComponent(window.location.origin)}`
        : '';

    // YouTube
    let ytId = '';
    if (host === 'youtu.be') {
      ytId = u.pathname.replace('/', '').split('/')[0] || '';
    } else if (host.includes('youtube.com')) {
      if (u.pathname.startsWith('/embed/')) {
        ytId = u.pathname.split('/')[2] || '';
      } else if (u.searchParams.get('v')) {
        ytId = u.searchParams.get('v') || '';
      } else {
        const m = u.pathname.match(/^\/(shorts|live)\/([^/?#]+)/);
        if (m) ytId = m[2];
      }
    }
    if (ytId) {
      const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(ytId)}${startInt > 2 ? `&t=${startInt}s` : ''}`;
      return {
        kind: 'embed',
        provider: 'youtube',
        videoId: ytId,
        src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(ytId)}?enablejsapi=1&rel=0&modestbranding=1&playsinline=1${originParam}${startInt > 2 ? `&start=${startInt}` : ''}`,
        originalUrl: watchUrl,
        downloadUrl: '',
        canDirectDownload: false,
        label: 'YouTube',
      };
    }

    // Google Drive
    if (host === 'drive.google.com') {
      const fileMatch = u.pathname.match(/\/file\/d\/([^/]+)/);
      const id = fileMatch ? fileMatch[1] : u.searchParams.get('id');
      if (id) {
        return {
          kind: 'embed',
          provider: 'gdrive',
          videoId: id,
          src: `https://drive.google.com/file/d/${encodeURIComponent(id)}/preview`,
          originalUrl: `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`,
          downloadUrl: `https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`,
          canDirectDownload: true,
          label: 'Google Drive',
        };
      }
    }

    // Vimeo
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const vm = u.pathname.match(/\/(\d+)/);
      if (vm) {
        return {
          kind: 'embed',
          provider: 'vimeo',
          videoId: vm[1],
          src: `https://player.vimeo.com/video/${encodeURIComponent(vm[1])}${startInt > 2 ? `#t=${startInt}s` : ''}`,
          originalUrl: trimmed,
          downloadUrl: '',
          canDirectDownload: false,
          label: 'Vimeo',
        };
      }
    }

    // Direct media file
    if (/\.(mp4|webm|ogg|mov|m4v)(\?.*)?$/i.test(u.pathname)) {
      return {
        kind: 'direct',
        provider: 'external',
        videoId: '',
        src: trimmed,
        originalUrl: trimmed,
        downloadUrl: trimmed,
        canDirectDownload: true,
        label: 'MP4',
      };
    }

    return {
      kind: 'embed',
      provider: 'other',
      videoId: '',
      src: trimmed,
      originalUrl: trimmed,
      downloadUrl: '',
      canDirectDownload: false,
      label: 'Embed',
    };
  } catch {
    return {
      kind: 'direct',
      provider: 'local',
      videoId: '',
      src: trimmed,
      originalUrl: trimmed,
      downloadUrl: trimmed,
      canDirectDownload: true,
      label: 'Video',
    };
  }
}

export function resolveAttachmentDownloadUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const u = new URL(trimmed);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'drive.google.com') {
      const fileMatch = u.pathname.match(/\/file\/d\/([^/]+)/);
      const id = fileMatch ? fileMatch[1] : u.searchParams.get('id');
      if (id) {
        return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`;
      }
    }
    return trimmed;
  } catch {
    return trimmed;
  }
}

export function isSameOriginAsset(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/') || trimmed.startsWith('blob:') || trimmed.startsWith('data:')) {
    return true;
  }
  try {
    if (typeof window === 'undefined') return false;
    return new URL(trimmed).origin === window.location.origin;
  } catch {
    return false;
  }
}

/**
 * Parses timestamps like "06:00", "6:30", "1:05:20", or "360" into seconds.
 * Normalizes Arabic-Indic and Persian digits automatically.
 */
export function parseTimeInput(raw) {
  if (raw === null || raw === undefined) return null;
  const normalized = String(raw)
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .trim();
  if (!normalized) return null;

  if (normalized.includes(':')) {
    const parts = normalized.split(':').map((p) => Number(p.trim()));
    if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
    if (parts.length === 2) return Math.floor(parts[0] * 60 + parts[1]);
    if (parts.length === 3) return Math.floor(parts[0] * 3600 + parts[1] * 60 + parts[2]);
    return null;
  }

  const num = Number(normalized);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.floor(num);
}

export function isValidGoogleFormUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.includes('EXAMPLE_FORM_ID')) return false;
  try {
    const u = new URL(trimmed);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}
