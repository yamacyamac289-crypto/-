export const DEFAULT_BRANDING = {
  logoUrl: '',
  heroImageUrl: '/src/assets/images/hero_academy_learning_1798577945214.jpg',
  authTitle: { ar: '', en: '', es: '' },
  authSubtitle: { ar: '', en: '', es: '' },
  nonProfitNote: { ar: '', en: '', es: '' },
  roadmapHeading: { ar: '', en: '', es: '' },
  roadmapSub: { ar: '', en: '', es: '' },
  footerNote: { ar: '', en: '', es: '' },
  primaryColor: '#0f766e',
  lightBgColor: '#f8fafc',
  darkBgColor: '#020617',
};

export const PRIMARY_COLOR_PRESETS = [
  { id: 'teal', hex: '#0f766e', labelAr: 'أزرق مخضر (افتراضي)', labelEn: 'Miraj Teal' },
  { id: 'blue', hex: '#1d4ed8', labelAr: 'أزرق ملكي', labelEn: 'Royal Blue' },
  { id: 'indigo', hex: '#4338ca', labelAr: 'نيلي', labelEn: 'Indigo' },
  { id: 'emerald', hex: '#047857', labelAr: 'زمردي', labelEn: 'Emerald' },
  { id: 'violet', hex: '#6d28d9', labelAr: 'بنفسجي', labelEn: 'Violet' },
  { id: 'rose', hex: '#be123c', labelAr: 'عنابي / وردي داكن', labelEn: 'Rose' },
  { id: 'amber', hex: '#b45309', labelAr: 'كهرماني دافئ', labelEn: 'Amber' },
  { id: 'slate', hex: '#334155', labelAr: 'رمادي رسمي', labelEn: 'Slate' },
];

export const LIGHT_BG_PRESETS = [
  { hex: '#f8fafc', labelAr: 'أبيض هادئ (افتراضي)', labelEn: 'Soft Slate' },
  { hex: '#ffffff', labelAr: 'أبيض ناصع', labelEn: 'Pure White' },
  { hex: '#faf7f2', labelAr: 'كريمي دافئ', labelEn: 'Warm Cream' },
  { hex: '#f0fdfa', labelAr: 'نعناعي فاتح', labelEn: 'Mint Tint' },
  { hex: '#f0f9ff', labelAr: 'سماوي فاتح', labelEn: 'Sky Tint' },
];

export const DARK_BG_PRESETS = [
  { hex: '#020617', labelAr: 'كحلي ليلي (افتراضي)', labelEn: 'Deep Slate' },
  { hex: '#09090b', labelAr: 'أسود فحمي', labelEn: 'Carbon Black' },
  { hex: '#0a1628', labelAr: 'أزرق ليلي عميق', labelEn: 'Midnight Blue' },
  { hex: '#061412', labelAr: 'زمردي ليلي', labelEn: 'Deep Forest' },
  { hex: '#140c1c', labelAr: 'بنفسجي داكن', labelEn: 'Deep Plum' },
];

export function isValidHexColor(val) {
  return typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim());
}

function hexToHsl(hex) {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      default:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }

  return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}

function hslToHex(h, s, l) {
  const sNorm = Math.max(0, Math.min(100, s)) / 100;
  const lNorm = Math.max(0, Math.min(100, l)) / 100;
  const c = (1 - Math.abs(2 * lNorm - 1)) * sNorm;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = lNorm - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;

  if (h < 60) {
    r = c;
    g = x;
  } else if (h < 120) {
    r = x;
    g = c;
  } else if (h < 180) {
    g = c;
    b = x;
  } else if (h < 240) {
    g = x;
    b = c;
  } else if (h < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }

  const toHex = (n) => Math.round((n + m) * 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function buildScaleFromPrimary(primaryHex) {
  const { h, s } = hexToHsl(primaryHex);
  const satSoft = Math.min(s, 72);
  return {
    50: hslToHex(h, Math.min(s + 8, 90), 96),
    100: hslToHex(h, Math.min(s + 5, 88), 91),
    200: hslToHex(h, satSoft, 82),
    300: hslToHex(h, satSoft, 70),
    400: hslToHex(h, Math.min(s + 5, 82), 58),
    500: hslToHex(h, Math.min(s + 6, 85), 47),
    600: hslToHex(h, Math.min(s + 4, 86), 37),
    700: primaryHex,
    800: hslToHex(h, Math.min(s + 2, 85), 24),
    900: hslToHex(h, Math.min(s, 80), 18),
    950: hslToHex(h, Math.min(s, 75), 11),
  };
}

export function applyBrandingToDocument(settings, lang = 'ar') {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const branding = settings?.branding || {};

  const primaryHex = isValidHexColor(branding.primaryColor)
    ? branding.primaryColor.trim()
    : DEFAULT_BRANDING.primaryColor;

  if (primaryHex.toLowerCase() === DEFAULT_BRANDING.primaryColor.toLowerCase()) {
    for (const step of ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950']) {
      root.style.removeProperty(`--color-teal-${step}`);
    }
    root.style.removeProperty('--brand-focus');
  } else {
    const scale = buildScaleFromPrimary(primaryHex);
    for (const [step, hex] of Object.entries(scale)) {
      root.style.setProperty(`--color-teal-${step}`, hex);
    }
    root.style.setProperty('--brand-focus', primaryHex);
  }

  const lightBg = isValidHexColor(branding.lightBgColor)
    ? branding.lightBgColor.trim()
    : DEFAULT_BRANDING.lightBgColor;
  if (lightBg.toLowerCase() === DEFAULT_BRANDING.lightBgColor.toLowerCase()) {
    root.style.removeProperty('--color-slate-50');
  } else {
    root.style.setProperty('--color-slate-50', lightBg);
  }

  const darkBg = isValidHexColor(branding.darkBgColor)
    ? branding.darkBgColor.trim()
    : DEFAULT_BRANDING.darkBgColor;
  if (darkBg.toLowerCase() === DEFAULT_BRANDING.darkBgColor.toLowerCase()) {
    root.style.removeProperty('--color-slate-950');
  } else {
    root.style.setProperty('--color-slate-950', darkBg);
  }

  const siteTitle =
    lang === 'ar'
      ? settings?.platformNameAr
      : lang === 'es'
        ? settings?.platformNameEs
        : settings?.platformNameEn;
  if (siteTitle && siteTitle.trim()) {
    document.title = siteTitle.trim();
  }
}

export function pickBrandingText(obj, lang, fallback) {
  if (!obj || typeof obj !== 'object') return fallback;
  const val =
    lang === 'ar'
      ? obj.ar
      : lang === 'es'
        ? obj.es || obj.ar || obj.en
        : obj.en || obj.ar || obj.es;
  return typeof val === 'string' && val.trim() ? val.trim() : fallback;
}
