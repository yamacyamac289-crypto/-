import { useRef, useState } from 'react';
import { Eye, EyeOff, FileText, Image as ImageIcon, Pencil, Plus, Trash2, Upload, X } from 'lucide-react';
import { formatFileSize, pickText, t } from '../i18n.js';
import { apiFetch, readFileAsBase64 } from '../utils/api.js';
import { resolveVideoSource } from '../utils/videoUrl.js';
import { ApprovedStudentsPanel } from './ApprovedStudentsPanel.jsx';
import { BrandingPanel } from './BrandingPanel.jsx';

const IMAGE_CHOICES = [
  { label: 'Foundations / الأساسيات', url: '/src/assets/images/track_foundations_1798577945595.jpg' },
  { label: 'Applied / التطبيقي', url: '/src/assets/images/track_practical_1798577946535.jpg' },
  { label: 'Mastery / الإتقان', url: '/src/assets/images/track_mastery_1798577947535.jpg' },
  { label: 'Open Academy / أكاديمية', url: '/src/assets/images/hero_academy_learning_1798577945214.jpg' },
];

export function EditorView({ lang, categories, lessons, settings, onSettingsUpdated, onCurriculumChanged }) {
  const [editorTab, setEditorTab] = useState('curriculum'); // 'curriculum' | 'branding' | 'allowlist'
  const [editingCat, setEditingCat] = useState(null);
  const [editingLesson, setEditingLesson] = useState(null);
  const [saving, setSaving] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [uploadingCatImage, setUploadingCatImage] = useState(false);
  const [notice, setNotice] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const videoUploadRef = useRef(null);
  const attachUploadRef = useRef(null);
  const catImageUploadRef = useRef(null);

  const openNewCategory = () => {
    setEditingCat({
      order: categories.length + 1,
      title: { ar: '', en: '', es: '' },
      description: { ar: '', en: '', es: '' },
      imageUrl: IMAGE_CHOICES[0].url,
      hidden: false,
    });
  };

  const openNewLesson = (categoryId) => {
    setEditingLesson({
      categoryId,
      order: lessons.length + 1,
      lectureNumber: lessons.length + 1,
      title: { ar: '', en: '', es: '' },
      description: { ar: '', en: '', es: '' },
      durationSeconds: 180,
      videoType: 'direct',
      videoUrl: '',
      downloadable: true,
      watchThresholdPercent: 70,
      hidden: false,
      attachments: [],
      quizTitle: { ar: '', en: '', es: '' },
      quizType: 'internal',
      googleFormUrl: '',
      passScorePercent: 60,
      questions: [],
    });
  };

  const handleUploadVideoFile = async (file) => {
    if (!file || !editingLesson) return;
    setUploadingVideo(true);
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
      setEditingLesson({
        ...editingLesson,
        videoType: 'direct',
        videoUrl: res.file.url,
      });
      setNotice(lang === 'ar' ? `تم رفع الفيديو بنجاح: ${file.name}` : `Video uploaded: ${file.name}`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploadingVideo(false);
    }
  };

  const handleUploadAttachment = async (file) => {
    if (!file || !editingLesson) return;
    setUploadingFile(true);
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
      const current = Array.isArray(editingLesson.attachments) ? editingLesson.attachments : [];
      setEditingLesson({
        ...editingLesson,
        attachments: [...current, res.file],
      });
      setNotice(lang === 'ar' ? `تم إرفاق الملف بنجاح: ${file.name}` : `Attachment uploaded: ${file.name}`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploadingFile(false);
    }
  };

  const handleUploadCategoryImage = async (file) => {
    if (!file || !editingCat) return;
    if (!file.type.startsWith('image/')) {
      setNotice(lang === 'ar' ? 'يرجى اختيار ملف صورة فقط.' : 'Please select an image file.');
      return;
    }
    setUploadingCatImage(true);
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
      setEditingCat({ ...editingCat, imageUrl: res.file.url });
      setNotice(lang === 'ar' ? `تم رفع صورة المسار: ${file.name}` : `Track image uploaded: ${file.name}`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploadingCatImage(false);
    }
  };

  const removeAttachment = (attId) => {
    if (!editingLesson) return;
    setEditingLesson({
      ...editingLesson,
      attachments: (editingLesson.attachments || []).filter((a) => a.id !== attId),
    });
  };

  const saveCategory = async () => {
    if (!editingCat) return;
    setSaving(true);
    setNotice(null);
    try {
      if (editingCat.id) {
        await apiFetch(`/api/editor/categories/${editingCat.id}`, {
          method: 'PUT',
          body: JSON.stringify(editingCat),
        });
      } else {
        await apiFetch('/api/editor/categories', {
          method: 'POST',
          body: JSON.stringify(editingCat),
        });
      }
      setEditingCat(null);
      await onCurriculumChanged();
      setNotice(lang === 'ar' ? 'تم حفظ المسار بنجاح.' : 'Track saved successfully.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const saveLesson = async () => {
    if (!editingLesson) return;
    setSaving(true);
    setNotice(null);
    try {
      if (editingLesson.id) {
        await apiFetch(`/api/editor/lessons/${editingLesson.id}`, {
          method: 'PUT',
          body: JSON.stringify(editingLesson),
        });
      } else {
        await apiFetch('/api/editor/lessons', {
          method: 'POST',
          body: JSON.stringify(editingLesson),
        });
      }
      setEditingLesson(null);
      await onCurriculumChanged();
      setNotice(lang === 'ar' ? 'تم حفظ الدرس والملفات والاختبار بنجاح.' : 'Lesson saved successfully.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const toggleHideCat = async (cat) => {
    try {
      await apiFetch(`/api/editor/categories/${cat.id}`, {
        method: 'PUT',
        body: JSON.stringify({ hidden: !cat.hidden }),
      });
      await onCurriculumChanged();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const toggleHideLesson = async (lesson) => {
    try {
      await apiFetch(`/api/editor/lessons/${lesson.id}`, {
        method: 'PUT',
        body: JSON.stringify({ hidden: !lesson.hidden }),
      });
      await onCurriculumChanged();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const executeDelete = async () => {
    if (!confirmDelete) return;
    try {
      if (confirmDelete.kind === 'cat') {
        await apiFetch(`/api/editor/categories/${confirmDelete.id}`, { method: 'DELETE' });
      } else {
        await apiFetch(`/api/editor/lessons/${confirmDelete.id}`, { method: 'DELETE' });
      }
      setConfirmDelete(null);
      await onCurriculumChanged();
    } catch (err) {
      setConfirmDelete(null);
      setNotice(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const addQuestion = (type) => {
    if (!editingLesson) return;
    const newQ = {
      id: `q-${Date.now()}`,
      type,
      prompt: { ar: '', en: '', es: '' },
      options:
        type === 'tf'
          ? [
              { ar: 'صحيح', en: 'True', es: 'Verdadero' },
              { ar: 'خطأ', en: 'False', es: 'Falso' },
            ]
          : [
              { ar: '', en: '', es: '' },
              { ar: '', en: '', es: '' },
              { ar: '', en: '', es: '' },
            ],
      correctIndex: 0,
      explanation: { ar: '', en: '', es: '' },
    };
    setEditingLesson({
      ...editingLesson,
      questions: [...(editingLesson.questions || []), newQ],
    });
  };

  const updateQuestion = (idx, patch) => {
    if (!editingLesson) return;
    const next = [...(editingLesson.questions || [])];
    next[idx] = { ...next[idx], ...patch };
    setEditingLesson({ ...editingLesson, questions: next });
  };

  const removeQuestion = (idx) => {
    if (!editingLesson) return;
    setEditingLesson({
      ...editingLesson,
      questions: (editingLesson.questions || []).filter((_, i) => i !== idx),
    });
  };

  const detectedVideoInfo = editingLesson?.videoUrl
    ? resolveVideoSource(editingLesson.videoUrl)
    : null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1.5 max-w-2xl">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
            {t(lang, 'editorHeading')}
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300">
            {t(lang, 'editorSub')}
          </p>
        </div>

        {editorTab === 'curriculum' && (
          <button
            type="button"
            onClick={openNewCategory}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {t(lang, 'addCategory')}
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 w-fit">
        {[
          { id: 'curriculum', label: lang === 'ar' ? 'المحتوى والدروس' : 'Curriculum' },
          { id: 'branding', label: lang === 'ar' ? 'الهوية والألوان والصور' : 'Branding & Design' },
          { id: 'allowlist', label: lang === 'ar' ? 'شيت أكواد الطلاب (Excel)' : 'Student Codes (Excel)' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setEditorTab(item.id)}
            className={`px-4 py-2 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              editorTab === item.id
                ? 'bg-white dark:bg-slate-800 text-teal-700 dark:text-teal-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {editorTab === 'branding' ? (
        <BrandingPanel
          lang={lang}
          settings={settings}
          onSettingsUpdated={(next) => {
            if (onSettingsUpdated) onSettingsUpdated(next);
          }}
        />
      ) : editorTab === 'allowlist' ? (
        <ApprovedStudentsPanel lang={lang} />
      ) : (
        <>
          {notice && (
            <div className="rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 px-4 py-3 text-sm text-teal-900 dark:text-teal-200">
              {notice}
            </div>
          )}

          <div className="space-y-6">
            {categories.map((cat) => {
          const catLessons = lessons
            .filter((l) => l.categoryId === cat.id)
            .sort((a, b) => a.order - b.order);

          return (
            <div
              key={cat.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
            >
              <div className="px-5 py-4 bg-slate-50 dark:bg-slate-950/50 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono">#{cat.order}</span>
                    <span aria-hidden="true">·</span>
                    <span>{cat.hidden ? t(lang, 'hiddenLabel') : t(lang, 'visibleLabel')}</span>
                  </div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    {pickText(cat.title, lang)}
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openNewLesson(cat.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {t(lang, 'addLesson')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingCat(cat)}
                    className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    aria-label={t(lang, 'edit')}
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleHideCat(cat)}
                    className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    aria-label={cat.hidden ? t(lang, 'show') : t(lang, 'hide')}
                  >
                    {cat.hidden ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmDelete({ kind: 'cat', id: cat.id, label: pickText(cat.title, lang) })
                    }
                    className="p-2 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    aria-label={t(lang, 'delete')}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {catLessons.length === 0 ? (
                  <p className="px-5 py-4 text-sm text-slate-500 dark:text-slate-400">—</p>
                ) : (
                  catLessons.map((lesson) => {
                    const srcInfo = resolveVideoSource(lesson.videoUrl);
                    const attachLen = Array.isArray(lesson.attachments) ? lesson.attachments.length : 0;
                    return (
                      <div
                        key={lesson.id}
                        className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            <span>
                              {t(lang, 'lessonLabel')} {lesson.lectureNumber}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{srcInfo.label || 'Video'}</span>
                            <span aria-hidden="true">·</span>
                            <span>{attachLen} {lang === 'ar' ? 'مرفقات' : 'files'}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {lesson.quizType === 'google_form'
                                ? 'Google Form'
                                : `${lesson.questions.length} Q`}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{lesson.hidden ? t(lang, 'hiddenLabel') : t(lang, 'visibleLabel')}</span>
                          </div>
                          <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {pickText(lesson.title, lang)}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setEditingLesson(JSON.parse(JSON.stringify(lesson)))}
                            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            {t(lang, 'edit')}
                          </button>
                          <button
                            type="button"
                            onClick={() => void toggleHideLesson(lesson)}
                            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            {lesson.hidden ? t(lang, 'show') : t(lang, 'hide')}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDelete({
                                kind: 'lesson',
                                id: lesson.id,
                                label: pickText(lesson.title, lang),
                              })
                            }
                            className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            aria-label={t(lang, 'delete')}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
          </div>
        </>
      )}

      {/* Category Modal */}
      {editingCat && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {editingCat.id ? t(lang, 'edit') : t(lang, 'addCategory')}
              </h3>
              <button
                type="button"
                onClick={() => setEditingCat(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-sm">
              <div>
                <label className="block font-medium mb-1">اسم المسار (عربي)</label>
                <input
                  type="text"
                  value={editingCat.title?.ar || ''}
                  onChange={(e) =>
                    setEditingCat({
                      ...editingCat,
                      title: { ...(editingCat.title || { ar: '', en: '', es: '' }), ar: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Track Title (EN)</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={editingCat.title?.en || ''}
                    onChange={(e) =>
                      setEditingCat({
                        ...editingCat,
                        title: { ...(editingCat.title || { ar: '', en: '', es: '' }), en: e.target.value },
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Nombre de Ruta (ES)</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={editingCat.title?.es || ''}
                    onChange={(e) =>
                      setEditingCat({
                        ...editingCat,
                        title: { ...(editingCat.title || { ar: '', en: '', es: '' }), es: e.target.value },
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">الوصف (عربي)</label>
                <textarea
                  rows={2}
                  value={editingCat.description?.ar || ''}
                  onChange={(e) =>
                    setEditingCat({
                      ...editingCat,
                      description: {
                        ...(editingCat.description || { ar: '', en: '', es: '' }),
                        ar: e.target.value,
                      },
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium mb-1">
                      {lang === 'ar' ? 'صورة المسار (جاهزة)' : 'Preset Image'}
                    </label>
                    <select
                      value={IMAGE_CHOICES.some((i) => i.url === editingCat.imageUrl) ? editingCat.imageUrl : ''}
                      onChange={(e) => {
                        if (e.target.value) setEditingCat({ ...editingCat, imageUrl: e.target.value });
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="">{lang === 'ar' ? 'صورة مخصصة' : 'Custom image'}</option>
                      {IMAGE_CHOICES.map((img) => (
                        <option key={img.url} value={img.url}>
                          {img.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium mb-1">الترتيب</label>
                    <input
                      type="number"
                      value={editingCat.order ?? 1}
                      onChange={(e) => setEditingCat({ ...editingCat, order: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="url"
                    dir="ltr"
                    value={editingCat.imageUrl || ''}
                    onChange={(e) => setEditingCat({ ...editingCat, imageUrl: e.target.value })}
                    placeholder="https://example.com/image.jpg أو /uploads/..."
                    className="flex-1 min-w-[180px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
                  />
                  <input
                    ref={catImageUploadRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      void handleUploadCategoryImage(file);
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploadingCatImage}
                    onClick={() => catImageUploadRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingCatImage
                      ? lang === 'ar'
                        ? 'جارٍ الرفع...'
                        : 'Uploading...'
                      : lang === 'ar'
                        ? 'رفع صورة'
                        : 'Upload'}
                  </button>
                </div>
                {editingCat.imageUrl && (
                  <img
                    src={editingCat.imageUrl}
                    alt="Track preview"
                    className="h-24 w-40 object-cover rounded-lg border border-slate-200 dark:border-slate-700"
                  />
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setEditingCat(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium cursor-pointer"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveCategory()}
                className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold cursor-pointer"
              >
                {saving ? t(lang, 'loading') : t(lang, 'save')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lesson, Attachments, Video & Quiz Editor Modal */}
      {editingLesson && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="w-full max-w-3xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 max-h-[92vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {editingLesson.id ? t(lang, 'edit') : t(lang, 'addLesson')}
              </h3>
              <button
                type="button"
                onClick={() => setEditingLesson(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-medium mb-1">المسار</label>
                  <select
                    value={editingLesson.categoryId || ''}
                    onChange={(e) => setEditingLesson({ ...editingLesson, categoryId: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {pickText(c.title, lang)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">رقم المحاضرة</label>
                  <input
                    type="number"
                    value={editingLesson.lectureNumber ?? 1}
                    onChange={(e) =>
                      setEditingLesson({
                        ...editingLesson,
                        lectureNumber: Number(e.target.value),
                        order: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">نسبة الفتح %</label>
                  <input
                    type="number"
                    min={10}
                    max={100}
                    value={editingLesson.watchThresholdPercent ?? 70}
                    onChange={(e) =>
                      setEditingLesson({ ...editingLesson, watchThresholdPercent: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium mb-1">عنوان الدرس (عربي)</label>
                <input
                  type="text"
                  value={editingLesson.title?.ar || ''}
                  onChange={(e) =>
                    setEditingLesson({
                      ...editingLesson,
                      title: { ...(editingLesson.title || { ar: '', en: '', es: '' }), ar: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="block font-medium mb-1">وصف الدرس (عربي)</label>
                <textarea
                  rows={2}
                  value={editingLesson.description?.ar || ''}
                  onChange={(e) =>
                    setEditingLesson({
                      ...editingLesson,
                      description: {
                        ...(editingLesson.description || { ar: '', en: '', es: '' }),
                        ar: e.target.value,
                      },
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              {/* Video Source: Direct Upload OR YouTube / Google Drive / Vimeo / MP4 */}
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <p className="font-display font-bold text-slate-900 dark:text-white">
                  مصدر الفيديو (رابط يوتيوب أو Google Drive أو Vimeo أو رفع ملف MP4)
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block font-medium mb-1 text-xs text-slate-600 dark:text-slate-400">
                      ضع الرابط مباشرة وسيتم تحويله تلقائياً ليشتغل داخل المنصة بدون خروج الطالب
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={editingLesson.videoUrl || ''}
                      onChange={(e) => setEditingLesson({ ...editingLesson, videoUrl: e.target.value })}
                      placeholder="https://youtube.com/watch?v=... أو https://drive.google.com/file/d/.../view"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
                    />
                    {detectedVideoInfo?.label && (
                      <p className="text-xs text-teal-700 dark:text-teal-400 mt-1">
                        تم التعرف على المصدر تلقائياً: <strong>{detectedVideoInfo.label}</strong> ({detectedVideoInfo.kind === 'embed' ? 'تشغيل مضمّن داخل المتصفح' : 'مشغّل MP4 مباشر'})
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block font-medium mb-1 text-xs text-slate-600 dark:text-slate-400">
                      المدة التقريبية (ثانية)
                    </label>
                    <input
                      type="number"
                      min={10}
                      value={editingLesson.durationSeconds ?? 180}
                      onChange={(e) =>
                        setEditingLesson({ ...editingLesson, durationSeconds: Number(e.target.value) })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={uploadingVideo}
                    onClick={() => videoUploadRef.current?.click()}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-teal-700 text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/50 text-xs font-semibold cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    {uploadingVideo ? 'جارٍ الرفع...' : 'رفع فيديو من الجهاز (MP4 / WebM)'}
                  </button>
                  <input
                    ref={videoUploadRef}
                    type="file"
                    accept="video/mp4,video/webm"
                    className="hidden"
                    onChange={(e) => void handleUploadVideoFile(e.target.files?.[0])}
                  />

                  <label className="inline-flex items-center gap-2 cursor-pointer text-xs">
                    <input
                      type="checkbox"
                      checked={editingLesson.downloadable !== false}
                      onChange={(e) => setEditingLesson({ ...editingLesson, downloadable: e.target.checked })}
                      className="accent-teal-700"
                    />
                    <span>السماح بتنزيل الفيديو</span>
                  </label>
                </div>
              </div>

              {/* PDF & Image Attachments */}
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-display font-bold text-slate-900 dark:text-white">
                    ملفات الدرس المرفقة (PDF أو صور)
                  </p>
                  <button
                    type="button"
                    disabled={uploadingFile}
                    onClick={() => attachUploadRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingFile ? 'جارٍ الرفع...' : 'رفع ملف PDF أو صورة'}
                  </button>
                  <input
                    ref={attachUploadRef}
                    type="file"
                    accept="application/pdf,image/png,image/jpeg,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => void handleUploadAttachment(e.target.files?.[0])}
                  />
                </div>

                {(editingLesson.attachments || []).length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    لا توجد مرفقات حالياً. ارفع ملف PDF أو صورة لتظهر للطالب داخل صفحة الدرس.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {(editingLesson.attachments || []).map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/50 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {att.type === 'image' ? (
                            <ImageIcon className="w-4 h-4 text-teal-600 shrink-0" />
                          ) : (
                            <FileText className="w-4 h-4 text-teal-600 shrink-0" />
                          )}
                          <span className="truncate font-medium">{att.name}</span>
                          {att.sizeBytes ? (
                            <span className="text-slate-500 shrink-0">({formatFileSize(att.sizeBytes)})</span>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          onClick={() => removeAttachment(att.id)}
                          className="text-rose-600 font-semibold cursor-pointer shrink-0"
                        >
                          {t(lang, 'delete')}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Quiz Builder */}
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <p className="font-display font-bold text-slate-900 dark:text-white">إعدادات الاختبار</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium mb-1">عنوان الاختبار (عربي)</label>
                    <input
                      type="text"
                      value={editingLesson.quizTitle?.ar || ''}
                      onChange={(e) =>
                        setEditingLesson({
                          ...editingLesson,
                          quizTitle: {
                            ...(editingLesson.quizTitle || { ar: '', en: '', es: '' }),
                            ar: e.target.value,
                          },
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">نوع الاختبار</label>
                    <select
                      value={editingLesson.quizType || 'internal'}
                      onChange={(e) =>
                        setEditingLesson({
                          ...editingLesson,
                          quizType: e.target.value === 'google_form' ? 'google_form' : 'internal',
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="internal">اختبار مكتوب داخل المنصة</option>
                      <option value="google_form">نموذج جوجل (Google Form)</option>
                    </select>
                  </div>
                </div>

                {editingLesson.quizType === 'google_form' ? (
                  <div>
                    <label className="block font-medium mb-1">رابط Google Form</label>
                    <input
                      type="url"
                      dir="ltr"
                      value={editingLesson.googleFormUrl || ''}
                      onChange={(e) => setEditingLesson({ ...editingLesson, googleFormUrl: e.target.value })}
                      placeholder="https://docs.google.com/forms/d/e/.../viewform?embedded=true"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
                    />
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-2">
                        <span>درجة الاجتياز %</span>
                        <input
                          type="number"
                          min={1}
                          max={100}
                          value={editingLesson.passScorePercent ?? 60}
                          onChange={(e) =>
                            setEditingLesson({ ...editingLesson, passScorePercent: Number(e.target.value) })
                          }
                          className="w-20 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                        />
                      </label>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => addQuestion('mcq')}
                          className="px-3 py-1.5 rounded-lg border border-teal-700 text-teal-700 dark:text-teal-400 text-xs font-semibold cursor-pointer"
                        >
                          + اختيار من متعدد
                        </button>
                        <button
                          type="button"
                          onClick={() => addQuestion('tf')}
                          className="px-3 py-1.5 rounded-lg border border-teal-700 text-teal-700 dark:text-teal-400 text-xs font-semibold cursor-pointer"
                        >
                          + صح / خطأ
                        </button>
                      </div>
                    </div>

                    {(editingLesson.questions || []).map((q, qIdx) => (
                      <div
                        key={q.id}
                        className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/40 space-y-2.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-xs font-semibold text-teal-700 dark:text-teal-400">
                            سؤال {qIdx + 1} ({q.type === 'tf' ? 'صح / خطأ' : 'اختيار من متعدد'})
                          </span>
                          <button
                            type="button"
                            onClick={() => removeQuestion(qIdx)}
                            className="text-rose-600 text-xs cursor-pointer"
                          >
                            {t(lang, 'delete')}
                          </button>
                        </div>
                        <input
                          type="text"
                          value={q.prompt.ar}
                          placeholder="اكتب نص السؤال..."
                          onChange={(e) =>
                            updateQuestion(qIdx, { prompt: { ...q.prompt, ar: e.target.value, en: q.prompt.en || e.target.value } })
                          }
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                        <div className="space-y-1.5">
                          {q.options.map((opt, oi) => (
                            <div key={oi} className="flex items-center gap-2">
                              <input
                                type="radio"
                                name={`correct-${q.id}`}
                                checked={q.correctIndex === oi}
                                onChange={() => updateQuestion(qIdx, { correctIndex: oi })}
                                className="accent-teal-700"
                              />
                              <input
                                type="text"
                                value={opt.ar}
                                readOnly={q.type === 'tf'}
                                placeholder={`خيار ${oi + 1}`}
                                onChange={(e) => {
                                  const nextOpts = [...q.options];
                                  nextOpts[oi] = { ...opt, ar: e.target.value, en: opt.en || e.target.value };
                                  updateQuestion(qIdx, { options: nextOpts });
                                }}
                                className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setEditingLesson(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium cursor-pointer"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveLesson()}
                className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold cursor-pointer"
              >
                {saving ? t(lang, 'loading') : t(lang, 'save')}
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {t(lang, 'confirmDelete')}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">{confirmDelete.label}</p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium cursor-pointer"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="button"
                onClick={() => void executeDelete()}
                className="px-4 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-sm font-semibold cursor-pointer"
              >
                {t(lang, 'delete')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
