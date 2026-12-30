import { useEffect, useRef, useState } from 'react';
import { Image as ImageIcon, Palette, RotateCcw, Save, Trash2, Type, Upload } from 'lucide-react';
import { apiFetch, readFileAsBase64 } from '../utils/api.js';
import {
  applyBrandingToDocument,
  DARK_BG_PRESETS,
  DEFAULT_BRANDING,
  LIGHT_BG_PRESETS,
  PRIMARY_COLOR_PRESETS,
} from '../utils/theme.js';

const PRESET_HERO_IMAGES = [
  { label: 'الأكاديمية', url: '/src/assets/images/hero_academy_learning_1798577945214.jpg' },
  { label: 'الأساسيات', url: '/src/assets/images/track_foundations_1798577945595.jpg' },
  { label: 'التطبيقي', url: '/src/assets/images/track_practical_1798577946535.jpg' },
  { label: 'الإتقان', url: '/src/assets/images/track_mastery_1798577947535.jpg' },
];

function buildInitialDraft(settings) {
  const b = settings?.branding || {};
  return {
    platformNameAr: settings?.platformNameAr || 'منصة مِعراج للتعلّم المفتوح',
    platformNameEn: settings?.platformNameEn || 'Miraj Open Academy',
    platformNameEs: settings?.platformNameEs || 'Academia Abierta Miraj',
    branding: {
      logoUrl: b.logoUrl || '',
      heroImageUrl: b.heroImageUrl || DEFAULT_BRANDING.heroImageUrl,
      authTitle: { ar: b.authTitle?.ar || '', en: b.authTitle?.en || '', es: b.authTitle?.es || '' },
      authSubtitle: { ar: b.authSubtitle?.ar || '', en: b.authSubtitle?.en || '', es: b.authSubtitle?.es || '' },
      nonProfitNote: { ar: b.nonProfitNote?.ar || '', en: b.nonProfitNote?.en || '', es: b.nonProfitNote?.es || '' },
      roadmapHeading: { ar: b.roadmapHeading?.ar || '', en: b.roadmapHeading?.en || '', es: b.roadmapHeading?.es || '' },
      roadmapSub: { ar: b.roadmapSub?.ar || '', en: b.roadmapSub?.en || '', es: b.roadmapSub?.es || '' },
      footerNote: { ar: b.footerNote?.ar || '', en: b.footerNote?.en || '', es: b.footerNote?.es || '' },
      primaryColor: b.primaryColor || DEFAULT_BRANDING.primaryColor,
      lightBgColor: b.lightBgColor || DEFAULT_BRANDING.lightBgColor,
      darkBgColor: b.darkBgColor || DEFAULT_BRANDING.darkBgColor,
    },
  };
}

export function BrandingPanel({ lang, settings, onSettingsUpdated }) {
  const [draft, setDraft] = useState(() => buildInitialDraft(settings));
  const [textLang, setTextLang] = useState(lang || 'ar');
  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState(null);
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const logoInputRef = useRef(null);
  const heroInputRef = useRef(null);

  useEffect(() => {
    setDraft(buildInitialDraft(settings));
  }, [settings]);

  // Live preview colors & title while editing
  useEffect(() => {
    applyBrandingToDocument(draft, lang);
  }, [draft, lang]);

  // Revert unsaved preview if user leaves without saving
  useEffect(() => {
    return () => {
      if (settings) {
        applyBrandingToDocument(settings, lang);
      }
    };
  }, [settings, lang]);

  const updateBranding = (patch) => {
    setDraft((prev) => ({
      ...prev,
      branding: { ...prev.branding, ...patch },
    }));
  };

  const updateLocalized = (field, value) => {
    setDraft((prev) => ({
      ...prev,
      branding: {
        ...prev.branding,
        [field]: {
          ...(prev.branding[field] || { ar: '', en: '', es: '' }),
          [textLang]: value,
        },
      },
    }));
  };

  const handleUploadImage = async (file, field) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError(lang === 'ar' ? 'يرجى اختيار ملف صورة فقط (PNG / JPG / WEBP / GIF).' : 'Please select an image file.');
      return;
    }
    setUploadingField(field);
    setError(null);
    setNotice(null);
    try {
      const dataBase64 = await readFileAsBase64(file);
      const res = await apiFetch('/api/editor/upload', {
        method: 'POST',
        body: JSON.stringify({
          filename: file.name,
          mimeType: file.type,
          dataBase64,
        }),
      });
      updateBranding({ [field]: res.file.url });
      setNotice(
        lang === 'ar'
          ? 'تم رفع الصورة بنجاح — اضغط «حفظ التعديلات» لتثبيتها على المنصة.'
          : 'Image uploaded — click Save to apply it across the platform.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploadingField(null);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch('/api/editor/branding', {
        method: 'PUT',
        body: JSON.stringify(draft),
      });
      onSettingsUpdated(res.settings);
      applyBrandingToDocument(res.settings, lang);
      setNotice(
        lang === 'ar'
          ? 'تم حفظ تعديلات الهوية والألوان والعناوين والصور بنجاح.'
          : 'Platform branding and appearance saved successfully.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save branding');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch('/api/editor/branding/reset', { method: 'POST' });
      onSettingsUpdated(res.settings);
      setDraft(buildInitialDraft(res.settings));
      applyBrandingToDocument(res.settings, lang);
      setConfirmReset(false);
      setNotice(
        lang === 'ar'
          ? 'تمت استعادة الإعدادات الافتراضية للمنصة.'
          : 'Platform branding restored to defaults.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed');
    } finally {
      setSaving(false);
    }
  };

  const b = draft.branding;

  return (
    <div className="space-y-6">
      {notice && (
        <div className="rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 px-4 py-3 text-sm text-teal-900 dark:text-teal-200">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/50 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Action bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {lang === 'ar'
            ? 'أي تعديل في الألوان يظهر كمعاينة فورية الآن؛ اضغط حفظ لتثبيت التغييرات لجميع الطلاب والزوار.'
            : 'Color changes preview live immediately. Click Save to publish for all visitors.'}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => setConfirmReset(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-medium cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            {lang === 'ar' ? 'استعادة الافتراضي' : 'Reset defaults'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {saving ? (lang === 'ar' ? 'جارٍ الحفظ...' : 'Saving...') : lang === 'ar' ? 'حفظ التعديلات' : 'Save changes'}
          </button>
        </div>
      </div>

      {/* Brand Name & Logo */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
          <ImageIcon className="w-5 h-5 text-teal-700 dark:text-teal-400" />
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            {lang === 'ar' ? 'الشعار (اللوجو) واسم المنصة' : 'Logo & Platform Name'}
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
          <div>
            <label className="block font-medium mb-1">اسم المنصة (عربي)</label>
            <input
              type="text"
              value={draft.platformNameAr}
              onChange={(e) => setDraft({ ...draft, platformNameAr: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Platform Name (EN)</label>
            <input
              type="text"
              dir="ltr"
              value={draft.platformNameEn}
              onChange={(e) => setDraft({ ...draft, platformNameEn: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Nombre (ES)</label>
            <input
              type="text"
              dir="ltr"
              value={draft.platformNameEs}
              onChange={(e) => setDraft({ ...draft, platformNameEs: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center pt-2">
          <div className="md:col-span-4 flex items-center justify-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-4 min-h-[110px]">
            {b.logoUrl ? (
              <div className="flex items-center gap-3">
                <img
                  src={b.logoUrl}
                  alt="Platform logo preview"
                  className="h-12 max-w-[160px] object-contain rounded"
                />
                <span className="font-display font-bold text-teal-700 dark:text-teal-400 truncate max-w-[120px]">
                  {draft.platformNameAr}
                </span>
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center">
                {lang === 'ar'
                  ? 'لا يوجد شعار مرفوع حالياً — يظهر اسم المنصة كنص.'
                  : 'No custom logo uploaded — showing text brand name.'}
              </p>
            )}
          </div>

          <div className="md:col-span-8 space-y-3 text-sm">
            <label className="block font-medium">
              {lang === 'ar' ? 'رابط الشعار (أو ارفع صورة من جهازك)' : 'Logo URL (or upload image)'}
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                type="url"
                dir="ltr"
                value={b.logoUrl}
                onChange={(e) => updateBranding({ logoUrl: e.target.value })}
                placeholder="https://example.com/logo.png أو /uploads/..."
                className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
              />
              <input
                ref={logoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  void handleUploadImage(file, 'logoUrl');
                }}
              />
              <button
                type="button"
                disabled={uploadingField === 'logoUrl'}
                onClick={() => logoInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                {uploadingField === 'logoUrl'
                  ? lang === 'ar'
                    ? 'جارٍ الرفع...'
                    : 'Uploading...'
                  : lang === 'ar'
                    ? 'رفع لوجو'
                    : 'Upload logo'}
              </button>
              {b.logoUrl && (
                <button
                  type="button"
                  onClick={() => updateBranding({ logoUrl: '' })}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-medium cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {lang === 'ar' ? 'إزالة' : 'Remove'}
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Hero / Login Image */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
          <ImageIcon className="w-5 h-5 text-teal-700 dark:text-teal-400" />
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            {lang === 'ar' ? 'صورة واجهة تسجيل الدخول الرئيسية' : 'Login Hero Image'}
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start text-sm">
          <div className="md:col-span-5 aspect-[16/10] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950">
            <img
              src={b.heroImageUrl || DEFAULT_BRANDING.heroImageUrl}
              alt="Hero preview"
              className="w-full h-full object-cover"
            />
          </div>

          <div className="md:col-span-7 space-y-4">
            <div className="flex flex-wrap gap-2">
              <input
                type="url"
                dir="ltr"
                value={b.heroImageUrl}
                onChange={(e) => updateBranding({ heroImageUrl: e.target.value })}
                placeholder="https://example.com/banner.jpg"
                className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
              />
              <input
                ref={heroInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  void handleUploadImage(file, 'heroImageUrl');
                }}
              />
              <button
                type="button"
                disabled={uploadingField === 'heroImageUrl'}
                onClick={() => heroInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                {uploadingField === 'heroImageUrl'
                  ? lang === 'ar'
                    ? 'جارٍ الرفع...'
                    : 'Uploading...'
                  : lang === 'ar'
                    ? 'رفع صورة جديدة'
                    : 'Upload image'}
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {lang === 'ar' ? 'أو اختر من الصور الجاهزة:' : 'Or pick a built-in image:'}
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {PRESET_HERO_IMAGES.map((img) => {
                  const active = b.heroImageUrl === img.url;
                  return (
                    <button
                      key={img.url}
                      type="button"
                      onClick={() => updateBranding({ heroImageUrl: img.url })}
                      className={`group rounded-lg overflow-hidden border-2 transition-colors cursor-pointer ${
                        active ? 'border-teal-700 dark:border-teal-400' : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <img src={img.url} alt={img.label} className="w-full h-14 object-cover" />
                      <span className="block py-1 text-[11px] font-medium text-center text-slate-700 dark:text-slate-300">
                        {img.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Colors */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
          <Palette className="w-5 h-5 text-teal-700 dark:text-teal-400" />
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            {lang === 'ar' ? 'ألوان المنصة (الأزرار والخلفيات)' : 'Platform Colors'}
          </h2>
        </div>

        <div className="space-y-4 text-sm">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <label className="font-medium">
                {lang === 'ar' ? 'اللون الأساسي (الأزرار، الروابط، التبويبات النشطة)' : 'Primary Accent Color'}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={b.primaryColor}
                  onChange={(e) => updateBranding({ primaryColor: e.target.value })}
                  className="w-9 h-8 rounded border border-slate-300 dark:border-slate-700 cursor-pointer bg-transparent"
                  aria-label="Pick primary color"
                />
                <input
                  type="text"
                  dir="ltr"
                  value={b.primaryColor}
                  onChange={(e) => updateBranding({ primaryColor: e.target.value })}
                  className="w-24 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {PRIMARY_COLOR_PRESETS.map((preset) => {
                const selected = b.primaryColor?.toLowerCase() === preset.hex.toLowerCase();
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => updateBranding({ primaryColor: preset.hex })}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                      selected
                        ? 'border-slate-900 dark:border-white bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-full border border-white/40 shrink-0"
                      style={{ backgroundColor: preset.hex }}
                    />
                    <span>{lang === 'ar' ? preset.labelAr : preset.labelEn}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <label className="font-medium">
                  {lang === 'ar' ? 'خلفية الوضع الفاتح' : 'Light Mode Background'}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={b.lightBgColor}
                    onChange={(e) => updateBranding({ lightBgColor: e.target.value })}
                    className="w-8 h-7 rounded border border-slate-300 cursor-pointer bg-transparent"
                  />
                  <span className="font-mono text-xs text-slate-500">{b.lightBgColor}</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {LIGHT_BG_PRESETS.map((p) => (
                  <button
                    key={p.hex}
                    type="button"
                    onClick={() => updateBranding({ lightBgColor: p.hex })}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs cursor-pointer ${
                      b.lightBgColor?.toLowerCase() === p.hex.toLowerCase()
                        ? 'border-teal-700 dark:border-teal-400 font-semibold'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-slate-300"
                      style={{ backgroundColor: p.hex }}
                    />
                    <span>{lang === 'ar' ? p.labelAr : p.labelEn}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <label className="font-medium">
                  {lang === 'ar' ? 'خلفية الوضع الداكن' : 'Dark Mode Background'}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={b.darkBgColor}
                    onChange={(e) => updateBranding({ darkBgColor: e.target.value })}
                    className="w-8 h-7 rounded border border-slate-700 cursor-pointer bg-transparent"
                  />
                  <span className="font-mono text-xs text-slate-500">{b.darkBgColor}</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {DARK_BG_PRESETS.map((p) => (
                  <button
                    key={p.hex}
                    type="button"
                    onClick={() => updateBranding({ darkBgColor: p.hex })}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs cursor-pointer ${
                      b.darkBgColor?.toLowerCase() === p.hex.toLowerCase()
                        ? 'border-teal-700 dark:border-teal-400 font-semibold'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-slate-500"
                      style={{ backgroundColor: p.hex }}
                    />
                    <span>{lang === 'ar' ? p.labelAr : p.labelEn}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Customizable Texts & Headings */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Type className="w-5 h-5 text-teal-700 dark:text-teal-400" />
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {lang === 'ar' ? 'العناوين والنصوص الظاهرة على المنصة' : 'Headings & Platform Copy'}
            </h2>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            {[
              { id: 'ar', label: 'العربية' },
              { id: 'en', label: 'English' },
              { id: 'es', label: 'Español' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTextLang(item.id)}
                className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  textLang === item.id
                    ? 'bg-white dark:bg-slate-950 text-teal-700 dark:text-teal-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          {lang === 'ar'
            ? 'اترك أي حقل فارغاً لاستخدام النص الافتراضي لهذه اللغة تلقائياً.'
            : 'Leave any field blank to keep the default built-in text for this language.'}
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm" dir={textLang === 'ar' ? 'rtl' : 'ltr'}>
          <div>
            <label className="block font-medium mb-1">
              {lang === 'ar' ? 'العبارة الصغيرة أعلى صفحة الدخول' : 'Top Tagline (Auth Page)'}
            </label>
            <input
              type="text"
              value={b.nonProfitNote?.[textLang] || ''}
              onChange={(e) => updateLocalized('nonProfitNote', e.target.value)}
              placeholder={textLang === 'ar' ? 'مبادرة تعليمية غير ربحية متاحة مجاناً للجميع' : 'A free, non-profit open learning initiative'}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">
              {lang === 'ar' ? 'العنوان الرئيسي في صفحة الدخول' : 'Main Heading (Auth Page)'}
            </label>
            <input
              type="text"
              value={b.authTitle?.[textLang] || ''}
              onChange={(e) => updateLocalized('authTitle', e.target.value)}
              placeholder={textLang === 'ar' ? 'مرحباً بك في منصة مِعراج للتعلّم المفتوح' : 'Welcome to Miraj Open Academy'}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block font-medium mb-1">
              {lang === 'ar' ? 'الوصف أسفل عنوان صفحة الدخول' : 'Subtitle (Auth Page)'}
            </label>
            <textarea
              rows={2}
              value={b.authSubtitle?.[textLang] || ''}
              onChange={(e) => updateLocalized('authSubtitle', e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">
              {lang === 'ar' ? 'عنوان صفحة خريطة الدروس' : 'Roadmap Heading'}
            </label>
            <input
              type="text"
              value={b.roadmapHeading?.[textLang] || ''}
              onChange={(e) => updateLocalized('roadmapHeading', e.target.value)}
              placeholder={textLang === 'ar' ? 'خريطة الدروس والمسارات التعليمية' : 'Course Roadmap & Tracks'}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">
              {lang === 'ar' ? 'نص التذييل أسفل المنصة' : 'Footer Note'}
            </label>
            <input
              type="text"
              value={b.footerNote?.[textLang] || ''}
              onChange={(e) => updateLocalized('footerNote', e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block font-medium mb-1">
              {lang === 'ar' ? 'وصف صفحة خريطة الدروس' : 'Roadmap Subtitle'}
            </label>
            <textarea
              rows={2}
              value={b.roadmapSub?.[textLang] || ''}
              onChange={(e) => updateLocalized('roadmapSub', e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
        </div>
      </section>

      {confirmReset && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {lang === 'ar' ? 'استعادة المظهر الافتراضي؟' : 'Restore default branding?'}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {lang === 'ar'
                ? 'سيتم إرجاع الشعار والألوان والصور والعناوين إلى القيم الافتراضية للمنصة (لن تتأثر الدروس أو حسابات الطلاب).'
                : 'Logo, colors, hero image, and custom text will revert to defaults. Lessons and students will not be affected.'}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium cursor-pointer"
              >
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleReset()}
                className="px-4 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-sm font-semibold cursor-pointer"
              >
                {lang === 'ar' ? 'تأكيد الاستعادة' : 'Confirm reset'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
