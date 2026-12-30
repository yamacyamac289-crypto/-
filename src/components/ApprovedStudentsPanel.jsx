import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, FileSpreadsheet, Plus, Search, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { formatDateTime, t } from '../i18n.js';
import { apiFetch, downloadAuthenticatedCsv, readFileAsBase64 } from '../utils/api.js';

export function ApprovedStudentsPanel({ lang, triggerOpenNonce = 0 }) {
  const [students, setStudents] = useState([]);
  const [requireApproved, setRequireApproved] = useState(true);
  const [stats, setStats] = useState({ totalApproved: 0, registeredCount: 0, activatedCount: 0 });
  const [search, setSearch] = useState('');
  const [uploadMode, setUploadMode] = useState('merge'); // 'merge' | 'replace'
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);
  const [detectedCols, setDetectedCols] = useState(null);
  const [skippedRows, setSkippedRows] = useState([]);
  const [newCode, setNewCode] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const fileInputRef = useRef(null);

  const loadList = useCallback(async () => {
    try {
      const res = await apiFetch('/api/editor/approved-students');
      setStudents(res.students || []);
      setRequireApproved(res.requireApprovedStudentCode !== false);
      if (res.stats) setStats(res.stats);
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Unable to load roster' });
    }
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (triggerOpenNonce > 0) {
      fileInputRef.current?.click();
    }
  }, [triggerOpenNonce]);

  const handleUploadExcel = async (file) => {
    if (!file) return;
    setUploading(true);
    setNotice(null);
    setDetectedCols(null);
    setSkippedRows([]);
    try {
      const dataBase64 = await readFileAsBase64(file);
      const res = await apiFetch('/api/editor/approved-students/upload', {
        method: 'POST',
        body: JSON.stringify({
          filename: file.name,
          mode: uploadMode,
          dataBase64,
        }),
      });
      setDetectedCols(res.detectedColumns || null);
      setNotice({
        kind: 'ok',
        text:
          lang === 'ar'
            ? `تم رفع الشيت بنجاح: تمت إضافة ${res.added} طالب، وتحديث ${res.updated}، وتجاهل ${res.skipped?.length || 0} صف.`
            : `Sheet uploaded: ${res.added} added, ${res.updated} updated, ${res.skipped?.length || 0} skipped.`,
      });
      setSkippedRows(res.skipped || []);
      await loadList();
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : lang === 'ar' ? 'تعذّر رفع الملف.' : 'Upload failed',
      });
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleToggleLock = async () => {
    const nextVal = !requireApproved;
    setSaving(true);
    setNotice(null);
    try {
      const res = await apiFetch('/api/editor/approved-students/settings', {
        method: 'PUT',
        body: JSON.stringify({ requireApprovedStudentCode: nextVal }),
      });
      setRequireApproved(res.requireApprovedStudentCode);
      setNotice({
        kind: 'ok',
        text: res.requireApprovedStudentCode
          ? lang === 'ar'
            ? 'تم قفل المنصة: لا يدخل إلا الطالب المسجل في الشيت المعتمد.'
            : 'Allowlist enabled: only listed students can enter.'
          : lang === 'ar'
            ? 'تم إيقاف القفل المؤقت.'
            : 'Allowlist enforcement paused.',
      });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Update failed' });
    } finally {
      setSaving(false);
    }
  };

  const handleAddSingle = async (e) => {
    e.preventDefault();
    const cleanedCode = newCode
      .trim()
      .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
      .toUpperCase();
    const cleanedEmail = newEmail.trim().toLowerCase();
    if (!cleanedCode || !cleanedEmail) {
      setNotice({
        kind: 'error',
        text: lang === 'ar' ? 'يرجى إدخال كود الطالب والبريد الإلكتروني.' : 'Code and email are required.',
      });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      await apiFetch('/api/editor/approved-students', {
        method: 'POST',
        body: JSON.stringify({
          code: cleanedCode,
          email: cleanedEmail,
          name: newName.trim(),
        }),
      });
      setNewCode('');
      setNewEmail('');
      setNewName('');
      await loadList();
      setNotice({
        kind: 'ok',
        text: lang === 'ar' ? 'تم حفظ الطالب في قائمة الأكواد المعتمدة.' : 'Student saved to allowlist.',
      });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Save failed' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    setNotice(null);
    try {
      await apiFetch(`/api/editor/approved-students/${id}`, { method: 'DELETE' });
      await loadList();
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Delete failed' });
    }
  };

  const handleDownloadTemplate = async () => {
    try {
      await downloadAuthenticatedCsv(
        '/api/editor/approved-students/template.xlsx',
        'Miraj-Students-Template.xlsx'
      );
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Download failed' });
    }
  };

  const q = search.trim().toLowerCase();
  const filtered = q
    ? students.filter(
        (s) =>
          s.code.toLowerCase().includes(q) ||
          s.email.toLowerCase().includes(q) ||
          (s.name || '').toLowerCase().includes(q)
      )
    : students;

  return (
    <div className="space-y-6">
      {/* KPI summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {lang === 'ar' ? 'إجمالي الأكواد المعتمدة' : 'Approved codes'}
          </p>
          <p className="font-display text-2xl font-bold text-teal-700 dark:text-teal-400 mt-1 tabular-nums">
            {stats.totalApproved}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {lang === 'ar' ? 'طلاب دخلوا المنصة' : 'Logged in'}
          </p>
          <p className="font-display text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
            {stats.registeredCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {lang === 'ar' ? 'مفعّلون بكلمة سر خاصة' : 'Password activated'}
          </p>
          <p className="font-display text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
            {stats.activatedCount}
          </p>
        </div>
      </div>

      {/* Upload Excel Panel */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <FileSpreadsheet className="w-6 h-6 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {lang === 'ar'
                  ? 'رفع شيت الإكسل المعتمد لأكواد الطلاب'
                  : 'Upload Approved Student Excel Roster'}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 max-w-2xl">
                {lang === 'ar'
                  ? 'يدعم ملفات Excel (.xlsx و .xls) و CSV بالأعمدة: اسم الطالب، كود الطالب، البريد الإلكتروني، وكلمة السر (اختياري). عند رفع الشيت تُغلق المنصة أمام الجميع ما عدا الطلاب المسجلين في الشيت.'
                  : 'Supports .xlsx, .xls, and .csv with columns: Name, Code, Email, and optional Password. Once uploaded, only listed students can enter.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleDownloadTemplate()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <Download className="w-4 h-4" />
            {lang === 'ar' ? 'تحميل قالب Excel' : 'Download template'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-sm">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="radio"
              name="excel-mode"
              checked={uploadMode === 'merge'}
              onChange={() => setUploadMode('merge')}
              className="accent-teal-700"
            />
            <span>{lang === 'ar' ? 'دمج وتحديث القائمة الحالية' : 'Merge & update existing'}</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="radio"
              name="excel-mode"
              checked={uploadMode === 'replace'}
              onChange={() => setUploadMode('replace')}
              className="accent-teal-700"
            />
            <span>{lang === 'ar' ? 'استبدال القائمة بالكامل بالشيت الجديد' : 'Replace entire list'}</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              {uploading
                ? lang === 'ar'
                  ? 'جارٍ قراءة الشيت...'
                  : 'Importing...'
                : lang === 'ar'
                  ? 'اختيار ورفع ملف Excel / CSV'
                  : 'Upload Excel / CSV'}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
              className="hidden"
              onChange={(e) => void handleUploadExcel(e.target.files?.[0])}
            />
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleToggleLock()}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer ${
              requireApproved
                ? 'border-teal-700 bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-300'
                : 'border-amber-500 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            {requireApproved
              ? lang === 'ar'
                ? 'القفل مفعّل (دخول الأكواد المعتمدة فقط)'
                : 'Allowlist locked (ON)'
              : lang === 'ar'
                ? 'القفل موقوف (اضغط للتفعيل)'
                : 'Allowlist paused (OFF)'}
          </button>
        </div>

        {notice && (
          <div
            className={`rounded-lg border px-4 py-3 text-sm ${
              notice.kind === 'error'
                ? 'border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                : 'border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 text-teal-900 dark:text-teal-200'
            }`}
          >
            {notice.text}
          </div>
        )}

        {detectedCols && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/50 px-4 py-2.5 text-xs text-slate-700 dark:text-slate-300 flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-semibold text-teal-700 dark:text-teal-400">
              {lang === 'ar' ? 'تم التعرّف تلقائياً على الأعمدة:' : 'Auto-detected columns:'}
            </span>
            {detectedCols.nameColumn && (
              <span>{lang === 'ar' ? `الاسم: «${detectedCols.nameColumn}»` : `Name: ${detectedCols.nameColumn}`}</span>
            )}
            {detectedCols.codeColumn && (
              <span>{lang === 'ar' ? `الكود: «${detectedCols.codeColumn}»` : `Code: ${detectedCols.codeColumn}`}</span>
            )}
            {detectedCols.emailColumn && (
              <span>{lang === 'ar' ? `البريد: «${detectedCols.emailColumn}»` : `Email: ${detectedCols.emailColumn}`}</span>
            )}
            {detectedCols.passwordColumn && (
              <span>{lang === 'ar' ? `كلمة السر: «${detectedCols.passwordColumn}»` : `Password: ${detectedCols.passwordColumn}`}</span>
            )}
          </div>
        )}

        {skippedRows.length > 0 && (
          <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs space-y-1">
            <p className="font-semibold text-amber-900 dark:text-amber-200">
              {lang === 'ar' ? 'الصفوف التي تم تجاهلها:' : 'Skipped rows:'}
            </p>
            <ul className="list-disc ps-5 text-amber-800 dark:text-amber-300 space-y-0.5">
              {skippedRows.slice(0, 12).map((s, i) => (
                <li key={i}>
                  {lang === 'ar' ? `صف ${s.row}: ` : `Row ${s.row}: `}
                  {s.reason}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Add single approved student */}
      <form
        onSubmit={handleAddSingle}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
      >
        <p className="font-display font-bold text-sm text-slate-900 dark:text-white">
          {lang === 'ar' ? 'إضافة طالب واحد يدوياً للقائمة المعتمدة' : 'Add single approved student'}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-sm">
          <input
            type="text"
            dir="ltr"
            required
            placeholder="STU-2050"
            value={newCode}
            onChange={(e) => setNewCode(e.target.value.toUpperCase())}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
          />
          <input
            type="email"
            dir="ltr"
            required
            placeholder="student@gmail.com"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <input
            type="text"
            placeholder={t(lang, 'fullName')}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {lang === 'ar' ? 'إضافة' : 'Add'}
          </button>
        </div>
      </form>

      {/* Searchable table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(lang, 'searchStudentPlaceholder')}
              className="w-full ps-9 pe-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
            />
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {filtered.length} / {students.length}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                <th className="py-3 px-4 text-start font-semibold">{t(lang, 'accessCode')}</th>
                <th className="py-3 px-4 text-start font-semibold">{lang === 'ar' ? 'البريد الإلكتروني' : 'Email'}</th>
                <th className="py-3 px-4 text-start font-semibold">{t(lang, 'fullName')}</th>
                <th className="py-3 px-4 text-start font-semibold">{t(lang, 'colStatus')}</th>
                <th className="py-3 px-4 text-start font-semibold">{lang === 'ar' ? 'المصدر' : 'Source'}</th>
                <th className="py-3 px-4 text-end font-semibold" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 px-4 text-center text-slate-500 dark:text-slate-400">
                    {lang === 'ar' ? 'لا توجد نتائج مطابقة.' : 'No matching records.'}
                  </td>
                </tr>
              ) : (
                filtered.map((s) => (
                  <tr key={s.id}>
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-teal-700 dark:text-teal-400 whitespace-nowrap" dir="ltr">
                      {s.code}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700 dark:text-slate-300" dir="ltr">
                      {s.email}
                    </td>
                    <td className="py-3 px-4 text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {s.name}
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      {s.hasCustomPassword ? (
                        <span className="text-teal-700 dark:text-teal-400 font-semibold">
                          {lang === 'ar' ? 'مفعّل بكلمة سر' : 'Activated'}
                        </span>
                      ) : s.registered ? (
                        <span className="text-sky-700 dark:text-sky-400 font-medium">
                          {lang === 'ar' ? 'دخل بالكود' : 'Used code'}
                        </span>
                      ) : (
                        <span className="text-slate-500 dark:text-slate-400">
                          {lang === 'ar' ? 'لم يدخل بعد' : 'Pending'}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      <div>{s.sourceSheet}</div>
                      {s.lastLoginAt && (
                        <div className="text-[11px]">{formatDateTime(s.lastLoginAt, lang)}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-end">
                      <button
                        type="button"
                        onClick={() => void handleDelete(s.id)}
                        className="p-1.5 rounded text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        aria-label={t(lang, 'delete')}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
