/**
 * Converts YouTube, Google Drive, Vimeo, or external video links
 * into clean in-browser embed URLs so learners stay inside the platform
 * and resume where they left off whenever supported.
 */
export function resolveVideoSource(rawUrl, startSeconds = 0) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { kind: 'direct', provider: 'none', src: '', label: '' };
  }
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/')) {
    return { kind: 'direct', provider: 'local', src: trimmed, label: 'MP4' };
  }

  try {
    const u = new URL(trimmed);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    const startInt = Math.max(0, Math.floor(Number(startSeconds) || 0));

    // YouTube
    if (host === 'youtu.be') {
      const id = u.pathname.replace('/', '').split('/')[0];
      if (id) {
        return {
          kind: 'embed',
          provider: 'youtube',
          src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?rel=0&modestbranding=1${startInt > 2 ? `&start=${startInt}` : ''}`,
          label: 'YouTube',
        };
      }
    }
    if (host.includes('youtube.com')) {
      let id = '';
      if (u.pathname.startsWith('/embed/')) {
        id = u.pathname.split('/')[2] || '';
      } else if (u.searchParams.get('v')) {
        id = u.searchParams.get('v') || '';
      } else {
        const m = u.pathname.match(/^\/(shorts|live)\/([^/?#]+)/);
        if (m) id = m[2];
      }
      if (id) {
        return {
          kind: 'embed',
          provider: 'youtube',
          src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?rel=0&modestbranding=1${startInt > 2 ? `&start=${startInt}` : ''}`,
          label: 'YouTube',
        };
      }
    }

    // Google Drive
    if (host === 'drive.google.com') {
      const fileMatch = u.pathname.match(/\/file\/d\/([^/]+)/);
      const id = fileMatch ? fileMatch[1] : u.searchParams.get('id');
      if (id) {
        return {
          kind: 'embed',
          provider: 'gdrive',
          src: `https://drive.google.com/file/d/${encodeURIComponent(id)}/preview`,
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
          src: `https://player.vimeo.com/video/${encodeURIComponent(vm[1])}${startInt > 2 ? `#t=${startInt}s` : ''}`,
          label: 'Vimeo',
        };
      }
    }

    // Direct media file
    if (/\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(u.pathname)) {
      return { kind: 'direct', provider: 'external', src: trimmed, label: 'MP4' };
    }

    return { kind: 'embed', provider: 'other', src: trimmed, label: 'Embed' };
  } catch {
    return { kind: 'direct', provider: 'local', src: trimmed, label: 'Video' };
  }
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
