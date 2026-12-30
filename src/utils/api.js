import { loadToken } from './storage.js';

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

let unauthorizedHandler = null;

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = typeof fn === 'function' ? fn : null;
}

function isAuthEntryRoute(url) {
  return (
    typeof url === 'string' &&
    (url.includes('/api/auth/login') ||
      url.includes('/api/auth/staff-login') ||
      url.includes('/api/auth/register') ||
      url.includes('/api/auth/google'))
  );
}

export async function apiFetch(url, options = {}) {
  const token = loadToken();
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const res = await fetch(url, { ...options, headers });
  const text = await res.text();
  let data = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }
  if (!res.ok) {
    const msg = typeof data.error === 'string' ? data.error : `Request failed (${res.status})`;
    if (res.status === 401 && !isAuthEntryRoute(url) && unauthorizedHandler) {
      unauthorizedHandler(msg);
    }
    throw new ApiError(msg, res.status);
  }
  return data;
}

export async function downloadAuthenticatedCsv(url, filename) {
  const token = loadToken();
  const res = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    let msg = `Export failed (${res.status})`;
    try {
      const errJson = await res.json();
      if (typeof errJson?.error === 'string') msg = errJson.error;
    } catch {
      // Keep default status message
    }
    if (res.status === 401 && unauthorizedHandler) {
      unauthorizedHandler(msg);
    }
    throw new ApiError(msg, res.status);
  }
  const blob = await res.blob();
  const objUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objUrl);
}

export function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}
