const PREFS_KEY = 'miraj_preferences_v1';
const VIDEO_CACHE_KEY = 'miraj_video_positions_v1';
const TOKEN_KEY = 'miraj_session_token_v1';
const REMEMBERED_KEY = 'miraj_remembered_login_v1';

export const DEFAULT_PREFS = {
  language: 'ar',
  direction: 'rtl',
  theme: 'light',
  fontSize: 'md',
  lastLessonId: null,
};

export function loadPreferences() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw);
    return {
      language: parsed.language === 'en' || parsed.language === 'es' ? parsed.language : 'ar',
      direction: parsed.direction === 'ltr' ? 'ltr' : 'rtl',
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      fontSize: ['sm', 'md', 'lg', 'xl'].includes(parsed.fontSize) ? parsed.fontSize : 'md',
      lastLessonId: typeof parsed.lastLessonId === 'string' ? parsed.lastLessonId : null,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePreferences(prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function saveToken(token, persist = true) {
  try {
    if (!token) {
      localStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(TOKEN_KEY);
      return;
    }
    if (persist) {
      localStorage.setItem(TOKEN_KEY, token);
      sessionStorage.removeItem(TOKEN_KEY);
    } else {
      sessionStorage.setItem(TOKEN_KEY, token);
      localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function loadRememberedLogin() {
  try {
    const raw = localStorage.getItem(REMEMBERED_KEY);
    if (!raw) return { mode: 'email', identifier: '', rememberMe: true };
    const parsed = JSON.parse(raw);
    return {
      mode: ['email', 'code', 'register', 'staff'].includes(parsed.mode) ? parsed.mode : 'email',
      identifier: typeof parsed.identifier === 'string' ? parsed.identifier : '',
      rememberMe: parsed.rememberMe !== false,
    };
  } catch {
    return { mode: 'email', identifier: '', rememberMe: true };
  }
}

export function saveRememberedLogin(entry) {
  try {
    localStorage.setItem(
      REMEMBERED_KEY,
      JSON.stringify({
        mode: entry.mode || 'email',
        identifier: entry.rememberMe ? String(entry.identifier || '').slice(0, 160) : '',
        rememberMe: entry.rememberMe !== false,
      })
    );
  } catch {
    // Ignore storage errors
  }
}

export function loadAllVideoCache() {
  try {
    const raw = localStorage.getItem(VIDEO_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function loadVideoCache(lessonId) {
  const all = loadAllVideoCache();
  return all[lessonId] || null;
}

export function saveVideoCache(lessonId, entry) {
  try {
    const all = loadAllVideoCache();
    all[lessonId] = entry;
    localStorage.setItem(VIDEO_CACHE_KEY, JSON.stringify(all));
  } catch {
    // Ignore quota errors
  }
}

export function removeVideoCache(lessonId) {
  try {
    if (!lessonId) {
      localStorage.removeItem(VIDEO_CACHE_KEY);
      return;
    }
    const all = loadAllVideoCache();
    delete all[lessonId];
    localStorage.setItem(VIDEO_CACHE_KEY, JSON.stringify(all));
  } catch {
    // Ignore errors
  }
}
