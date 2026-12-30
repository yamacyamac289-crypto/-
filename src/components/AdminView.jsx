import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Eye, EyeOff, FileSpreadsheet, KeyRound, Plus, Sheet, Trash2, X } from 'lucide-react';
import { ROLE_LABELS, pickText, t } from '../i18n.js';
import { apiFetch } from '../utils/api.js';
import { ApprovedStudentsPanel } from './ApprovedStudentsPanel.jsx';

const APPS_SCRIPT_CODE = `function doPost(e) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  if (sheet.getLastRow() === 0) {
    sheet.appendRow([
      "اسم الطالب", "كود الطالب", "البريد الإلكتروني",
      "رقم المحاضرة", "اسم الدرس", "اسم الاختبار",
      "الحدث", "الدرجة %", "مدة الحل", "اليوم", "التاريخ والوقت"
    ]);
  }
  var data = JSON.parse(e.postData.contents);
  (data.rows || []).forEach(function(r) {
    sheet.appendRow([
      r.studentName, r.accessCode, r.email,
      r.lectureNumber, r.lessonTitle, r.quizTitle,
      r.eventType, r.scorePercent, r.durationFormatted,
      r.dayLabel, r.timestamp
    ]);
  });
  return ContentService.createTextOutput(JSON.stringify({ ok: true }))
    .setMimeType(ContentService.MimeType.JSON);
}`;

export function AdminView({ lang, currentUserId, onSettingsUpdated }) {
  const [tab, setTab] = useState('users');
  const [users, setUsers] = useState([]);
  const [sheetsConfig, setSheetsConfig] = useState({
    webhookUrl: '',
    spreadsheetUrl: '',
    autoSync: true,
    lastSyncAt: null,
    lastSyncStatus: 'idle',
    lastSyncMessage: '',
  });
  const [settings, setSettings] = useState({
    platformNameAr: 'منصة مِعراج للتعلّم المفتوح',
    platformNameEn: 'Miraj Open Academy',
    platformNameEs: 'Academia Abierta Miraj',
    defaultWatchThresholdPercent: 70,
    allowSelfRegistration: true,
    allowCodeOnlyLogin: true,
    requireApprovedStudentCode: true,
    googleClientId: '',
  });
  const [excelTriggerNonce, setExcelTriggerNonce] = useState(0);
  const [rolePasscodes, setRolePasscodes] = useState({
    monitor: '',
    editor: '',
    admin: '',
  });
  const [showRolePass, setShowRolePass] = useState(false);
  const [resetTarget, setResetTarget] = useState(null);
  const [resetPassValue, setResetPassValue] = useState('');
  const [showResetPass, setShowResetPass] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState('student');
  const [newCode, setNewCode] = useState('');
  const [newPassword, setNewPassword] = useState('123456');
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(false);

  const loadAll = async () => {
    try {
      const [uRes, sRes] = await Promise.all([
        apiFetch('/api/admin/users'),
        apiFetch('/api/admin/sheets'),
      ]);
      setUsers(uRes.users);
      setSheetsConfig(sRes.sheetsConfig);
      setSettings(sRes.settings);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to load admin data');
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleAddUser = async () => {
    if (!newName.trim() || !newEmail.trim()) return;
    setSaving(true);
    setNotice(null);
    try {
      await apiFetch('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          name: newName,
          email: newEmail,
          role: newRole,
          accessCode: newCode || undefined,
          password: newPassword,
        }),
      });
      setNewName('');
      setNewEmail('');
      setNewCode('');
      setNewPassword('123456');
      await loadAll();
      setNotice(lang === 'ar' ? 'تمت إضافة المستخدم وتوليد الكود بنجاح.' : 'User created successfully.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Error creating user');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateUser = async (user, patch) => {
    try {
      await apiFetch(`/api/admin/users/${user.id}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      await loadAll();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const handleDeleteUser = async (id) => {
    try {
      await apiFetch(`/api/admin/users/${id}`, { method: 'DELETE' });
      await loadAll();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const handleSaveSheets = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const res = await apiFetch('/api/admin/sheets', {
        method: 'PUT',
        body: JSON.stringify({
          webhookUrl: sheetsConfig.webhookUrl || '',
          spreadsheetUrl: sheetsConfig.spreadsheetUrl || '',
          autoSync: sheetsConfig.autoSync,
          settings,
        }),
      });
      setSheetsConfig(res.sheetsConfig);
      setSettings(res.settings);
      onSettingsUpdated(res.settings);
      setNotice(lang === 'ar' ? 'تم حفظ الإعدادات بنجاح.' : 'Settings saved.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateRolePasscodes = async () => {
    setSaving(true);
    setNotice(null);
    try {
      await apiFetch('/api/admin/role-passcodes', {
        method: 'PUT',
        body: JSON.stringify(rolePasscodes),
      });
      setRolePasscodes({ monitor: '', editor: '', admin: '' });
      setNotice(
        lang === 'ar'
          ? 'تم تحديث كلمات مرور الصلاحيات المشتركة وتشفيرها بنجاح.'
          : 'Shared role passcodes updated securely.'
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to update passcodes');
    } finally {
      setSaving(false);
    }
  };

  const handleResetUserPassword = async (e) => {
    e.preventDefault();
    if (!resetTarget) return;
    const trimmed = resetPassValue.trim();
    if (trimmed.length < 3) {
      setNotice(
        lang === 'ar'
          ? 'كلمة السر الجديدة يجب ألا تقل عن 3 أحرف أو أرقام.'
          : 'Password must be at least 3 characters.'
      );
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      await apiFetch(`/api/admin/users/${resetTarget.id}`, {
        method: 'PUT',
        body: JSON.stringify({ newPassword: trimmed }),
      });
      setNotice(
        lang === 'ar'
          ? `تم تغيير كلمة سر (${resetTarget.name}) وحفظها مشفّرة بنجاح.`
          : `Password updated for ${resetTarget.name}.`
      );
      setResetTarget(null);
      setResetPassValue('');
      await loadAll();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to update password');
    } finally {
      setSaving(false);
    }
  };

  const handleTestSheets = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const res = await apiFetch('/api/admin/sheets/test', { method: 'POST' });
      setNotice(res.message);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Connection failed');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_CODE);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
            {t(lang, 'adminHeading')}
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-2xl">
            {t(lang, 'adminSub')}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setTab('allowlist');
            setExcelTriggerNonce((n) => n + 1);
          }}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold cursor-pointer whitespace-nowrap shrink-0"
        >
          <FileSpreadsheet className="w-4 h-4" />
          {lang === 'ar'
            ? 'رفع شيت الإكسل (الاسم + الكود + الإيميل)'
            : 'Upload Student Excel Sheet'}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 w-fit">
        {[
          { id: 'users', label: t(lang, 'tabUsers') },
          { id: 'allowlist', label: lang === 'ar' ? 'شيت الأكواد (Excel)' : 'Student Excel' },
          { id: 'sheets', label: t(lang, 'tabSheets') },
          { id: 'settings', label: t(lang, 'tabSettings') },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-4 py-2 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              tab === item.id
                ? 'bg-white dark:bg-slate-800 text-teal-700 dark:text-teal-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {notice && (
        <div className="rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 px-4 py-3 text-sm text-teal-900 dark:text-teal-200">
          {notice}
        </div>
      )}

      {tab === 'allowlist' && (
        <ApprovedStudentsPanel lang={lang} triggerOpenNonce={excelTriggerNonce} />
      )}

      {tab === 'users' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {t(lang, 'addUser')}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-sm">
              <input
                type="text"
                placeholder={t(lang, 'fullName')}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                type="email"
                dir="ltr"
                placeholder="email@example.com"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {['student', 'monitor', 'editor', 'admin'].map((r) => (
                  <option key={r} value={r}>
                    {pickText(ROLE_LABELS[r], lang)}
                  </option>
                ))}
              </select>
              <input
                type="text"
                dir="ltr"
                placeholder="STU-4020"
                value={newCode}
                onChange={(e) => setNewCode(e.target.value.toUpperCase())}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleAddUser()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {t(lang, 'addUser')}
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                  <th className="py-3 px-4 text-start font-semibold">{t(lang, 'fullName')}</th>
                  <th className="py-3 px-4 text-start font-semibold">{t(lang, 'emailOrCode')}</th>
                  <th className="py-3 px-4 text-start font-semibold">{t(lang, 'accessCode')}</th>
                  <th className="py-3 px-4 text-start font-semibold">Role</th>
                  <th className="py-3 px-4 text-start font-semibold">{t(lang, 'colStatus')}</th>
                  <th className="py-3 px-4 text-end font-semibold" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {u.name}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-300" dir="ltr">
                      {u.email}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-teal-700 dark:text-teal-400" dir="ltr">
                      {u.accessCode}
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={u.role}
                        onChange={(e) => void handleUpdateUser(u, { role: e.target.value })}
                        className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                      >
                        {['student', 'monitor', 'editor', 'admin'].map((r) => (
                          <option key={r} value={r}>
                            {pickText(ROLE_LABELS[r], lang)}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => void handleUpdateUser(u, { active: !u.active })}
                        className={`text-xs font-semibold cursor-pointer ${
                          u.active ? 'text-teal-700 dark:text-teal-400' : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {u.active ? t(lang, 'activeLabel') : t(lang, 'disabledLabel')}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-end whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setResetTarget(u);
                            setResetPassValue('');
                            setShowResetPass(false);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>{lang === 'ar' ? 'كلمة السر' : 'Password'}</span>
                        </button>
                        {u.id !== currentUserId && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteUser(u.id)}
                            className="p-1.5 rounded text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            aria-label={t(lang, 'delete')}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'sheets' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
            <div className="flex items-start gap-3">
              <Sheet className="w-6 h-6 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {t(lang, 'tabSheets')}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {lang === 'ar'
                    ? 'اربط المنصة مباشرة بجدول Google Sheets مجاناً عبر Google Apps Script لإرسال اسم الطالب وكوده وبريده واسم المحاضرة ودرجة الاختبار وزمن الحل تلقائياً بعد كل نشاط.'
                    : 'Connect directly to Google Sheets via Google Apps Script Web App to append every student name, code, email, lecture, quiz score, and duration automatically.'}
                </p>
              </div>
            </div>

            <div className="space-y-4 text-sm">
              <div>
                <label className="block font-medium mb-1">Google Apps Script Web App URL</label>
                <input
                  type="url"
                  dir="ltr"
                  value={sheetsConfig.webhookUrl || ''}
                  onChange={(e) => setSheetsConfig({ ...sheetsConfig, webhookUrl: e.target.value })}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">رابط جدول Google Sheet</label>
                <div className="flex gap-2">
                  <input
                    type="url"
                    dir="ltr"
                    value={sheetsConfig.spreadsheetUrl || ''}
                    onChange={(e) => setSheetsConfig({ ...sheetsConfig, spreadsheetUrl: e.target.value })}
                    placeholder="https://docs.google.com/spreadsheets/d/..."
                    className="flex-1 px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
                  />
                  {sheetsConfig.spreadsheetUrl && (
                    <a
                      href={sheetsConfig.spreadsheetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3.5 inline-flex items-center rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  )}
                </div>
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sheetsConfig.autoSync}
                  onChange={(e) => setSheetsConfig({ ...sheetsConfig, autoSync: e.target.checked })}
                  className="accent-teal-700"
                />
                <span>إرسال السجلات الجديدة تلقائياً فور إتمام الفيديو أو الاختبار</span>
              </label>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveSheets()}
                  className="px-5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold cursor-pointer"
                >
                  {t(lang, 'save')}
                </button>
                <button
                  type="button"
                  disabled={saving || !sheetsConfig.webhookUrl}
                  onClick={() => void handleTestSheets()}
                  className="px-5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 font-medium cursor-pointer"
                >
                  {t(lang, 'testConnection')}
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100 overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-800 flex items-center justify-between gap-4">
              <span className="text-xs font-mono text-slate-400">Apps Script · Extensions → Apps Script → Deploy as Web App</span>
              <button
                type="button"
                onClick={() => void handleCopyScript()}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-teal-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? t(lang, 'copied') : t(lang, 'copyScript')}
              </button>
            </div>
            <pre className="p-5 text-xs font-mono leading-relaxed overflow-x-auto" dir="ltr">
              {APPS_SCRIPT_CODE}
            </pre>
          </div>
        </div>
      )}

      {tab === 'settings' && (
        <div className="space-y-6 max-w-2xl">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 text-sm">
            <div>
              <label className="block font-medium mb-1">اسم المنصة (عربي)</label>
              <input
                type="text"
                value={settings.platformNameAr}
                onChange={(e) => setSettings({ ...settings, platformNameAr: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">Platform Name (EN)</label>
                <input
                  type="text"
                  dir="ltr"
                  value={settings.platformNameEn}
                  onChange={(e) => setSettings({ ...settings, platformNameEn: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Nombre (ES)</label>
                <input
                  type="text"
                  dir="ltr"
                  value={settings.platformNameEs}
                  onChange={(e) => setSettings({ ...settings, platformNameEs: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
            <div>
              <label className="block font-medium mb-1">نسبة المشاهدة الافتراضية لفتح الاختبار %</label>
              <input
                type="number"
                min={10}
                max={100}
                value={settings.defaultWatchThresholdPercent}
                onChange={(e) =>
                  setSettings({ ...settings, defaultWatchThresholdPercent: Number(e.target.value) })
                }
                className="w-32 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div className="space-y-2.5">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.requireApprovedStudentCode !== false}
                  onChange={(e) =>
                    setSettings({ ...settings, requireApprovedStudentCode: e.target.checked })
                  }
                  className="accent-teal-700"
                />
                <span>إغلاق المنصة للطلاب غير المدرجين في شيت الإكسل المعتمد (موصى به)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.allowSelfRegistration}
                  onChange={(e) => setSettings({ ...settings, allowSelfRegistration: e.target.checked })}
                  className="accent-teal-700"
                />
                <span>السماح للطلاب المعتمدين بتفعيل حسابهم وتعيين كلمة سر</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.allowCodeOnlyLogin}
                  onChange={(e) => setSettings({ ...settings, allowCodeOnlyLogin: e.target.checked })}
                  className="accent-teal-700"
                />
                <span>السماح بتسجيل الدخول السريع بالكود فقط</span>
              </label>
            </div>
            <div>
              <label className="block font-medium mb-1">
                {lang === 'ar'
                  ? 'ربط تسجيل الدخول بحساب جوجل — Google OAuth Client ID (اختياري)'
                  : 'Google Sign-In OAuth Web Client ID (optional)'}
              </label>
              <input
                type="text"
                dir="ltr"
                value={settings.googleClientId || ''}
                onChange={(e) => setSettings({ ...settings, googleClientId: e.target.value })}
                placeholder="123456789-abcdef.apps.googleusercontent.com"
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
              />
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {lang === 'ar'
                  ? 'بمجرد لصق Client ID وحفظ الإعدادات، يتفعّل زر الدخول بحساب جوجل مباشرة مع التحقق من وجود الإيميل في شيت الإكسل المعتمد.'
                  : 'Once saved, the live Google Sign-In button activates while still enforcing the approved Excel roster.'}
              </p>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveSheets()}
              className="px-5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold cursor-pointer"
            >
              {t(lang, 'save')}
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 text-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {lang === 'ar'
                    ? 'كلمات مرور الصلاحيات المشتركة (جلسات غير محدودة / 50+ شخص)'
                    : 'Shared Role Passcodes (50+ simultaneous sessions)'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {lang === 'ar'
                    ? 'كلمات المرور الحالية محفوظة ومفعّلة وتُحفظ مشفّرة على الخادم؛ تبقى الحقول فارغة للخصوصية، ولن تتغير أي كلمة مرور إلا إذا كتبت قيمة جديدة ثم حفظت.'
                    : 'Current passcodes remain saved and active (hashed on the server). Fields stay blank for security and only change when you enter a new value.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRolePass((v) => !v)}
                className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                aria-label="Toggle password visibility"
              >
                {showRolePass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">
                  {lang === 'ar' ? 'مراقب الطلاب' : 'Monitor'}
                </label>
                <input
                  type={showRolePass ? 'text' : 'password'}
                  dir="ltr"
                  placeholder="•••"
                  value={rolePasscodes.monitor}
                  onChange={(e) => setRolePasscodes({ ...rolePasscodes, monitor: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  {lang === 'ar' ? 'معدل المحتوى' : 'Editor'}
                </label>
                <input
                  type={showRolePass ? 'text' : 'password'}
                  dir="ltr"
                  placeholder="••••"
                  value={rolePasscodes.editor}
                  onChange={(e) => setRolePasscodes({ ...rolePasscodes, editor: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  {lang === 'ar' ? 'المدير العام' : 'Admin'}
                </label>
                <input
                  type={showRolePass ? 'text' : 'password'}
                  dir="ltr"
                  placeholder="•••••"
                  value={rolePasscodes.admin}
                  onChange={(e) => setRolePasscodes({ ...rolePasscodes, admin: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleUpdateRolePasscodes()}
              className="px-5 py-2.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-semibold cursor-pointer"
            >
              {lang === 'ar' ? 'تحديث كلمات المرور' : 'Update passcodes'}
            </button>
          </div>
        </div>
      )}

      {/* Individual User Password Reset Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleResetUserPassword}
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {lang === 'ar' ? 'تغيير كلمة السر' : 'Change password'}
              </h3>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {resetTarget.name}{' '}
              <span className="font-mono text-xs text-teal-700 dark:text-teal-400">
                ({resetTarget.accessCode})
              </span>
            </p>
            <div className="relative">
              <input
                type={showResetPass ? 'text' : 'password'}
                dir="ltr"
                required
                minLength={3}
                autoFocus
                placeholder={lang === 'ar' ? 'كلمة السر الجديدة (3 أحرف فأكثر)' : 'New password'}
                value={resetPassValue}
                onChange={(e) => setResetPassValue(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
              <button
                type="button"
                onClick={() => setShowResetPass((v) => !v)}
                className="absolute inset-y-0 end-2 px-2 inline-flex items-center text-slate-500 cursor-pointer"
              >
                {showResetPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium cursor-pointer"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold cursor-pointer"
              >
                {saving ? t(lang, 'loading') : t(lang, 'save')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
