import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Database,
  Download,
  RefreshCw,
  Search,
  Sheet,
} from 'lucide-react';
import { formatDateTime, formatSeconds, pickText, t } from '../i18n.js';
import { apiFetch, downloadAuthenticatedCsv } from '../utils/api.js';

export function MonitorView({ lang }) {
  const [students, setStudents] = useState([]);
  const [logs, setLogs] = useState([]);
  const [sheetsConfig, setSheetsConfig] = useState(null);
  const [unsyncedCount, setUnsyncedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState(null);
  const [sqlLoading, setSqlLoading] = useState(false);
  const [sqlReport, setSqlReport] = useState(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/monitor/overview');
      setStudents(res.students);
      setLogs(res.activityLogs);
      setSheetsConfig(res.sheetsConfig);
      setUnsyncedCount(res.unsyncedCount);
      if (res.students.length > 0 && !expandedId) {
        setExpandedId(res.students[0].id);
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to load analytics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const filteredStudents = students.filter((s) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      s.name.toLowerCase().includes(q) ||
      s.email.toLowerCase().includes(q) ||
      s.accessCode.toLowerCase().includes(q)
    );
  });

  const avgCompletion =
    students.length > 0
      ? Math.round(students.reduce((acc, s) => acc + s.progressPercent, 0) / students.length)
      : 0;
  const totalPassedQuizzes = students.reduce((acc, s) => acc + s.completedCount, 0);
  const quizDurations = students.flatMap((s) =>
    s.lessons.map((l) => l.lastQuizDurationSeconds).filter((v) => v !== null)
  );
  const avgQuizSeconds =
    quizDurations.length > 0
      ? Math.round(quizDurations.reduce((a, b) => a + b, 0) / quizDurations.length)
      : 0;

  const handleExportCsv = async () => {
    try {
      await downloadAuthenticatedCsv('/api/monitor/export.csv', 'miraj-students-progress.csv');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Export failed');
    }
  };

  const handleSyncSheets = async () => {
    setSyncing(true);
    setNotice(null);
    try {
      const res = await apiFetch('/api/monitor/sheets/sync-all', { method: 'POST' });
      setNotice(res.message);
      await loadData();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setSyncing(false);
    }
  };

  const handleLoadSqlReport = async () => {
    if (sqlReport) {
      setSqlReport(null);
      return;
    }
    setSqlLoading(true);
    setNotice(null);
    try {
      const data = await apiFetch('/api/monitor/sql-report');
      setSqlReport(data);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to generate SQL report');
    } finally {
      setSqlLoading(false);
    }
  };

  const eventLabel = (eventType) => {
    switch (eventType) {
      case 'login': return t(lang, 'eventLogin');
      case 'video_started': return t(lang, 'eventVideoStart');
      case 'video_completed': return t(lang, 'eventVideoDone');
      case 'quiz_passed': return t(lang, 'eventQuizPass');
      case 'quiz_failed': return t(lang, 'eventQuizFail');
      case 'google_form_submitted': return t(lang, 'eventFormSubmit');
      default: return eventType;
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1.5 max-w-2xl">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
            {t(lang, 'monitorHeading')}
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300">
            {t(lang, 'monitorSub')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            {t(lang, 'exportCsv')}
          </button>

          {sheetsConfig?.configured && (
            <button
              type="button"
              disabled={syncing}
              onClick={handleSyncSheets}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-teal-700 dark:border-teal-500 text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/50 text-sm font-semibold cursor-pointer whitespace-nowrap"
            >
              <Sheet className="w-4 h-4" />
              {syncing ? t(lang, 'syncing') : `${t(lang, 'syncToSheets')} (${unsyncedCount})`}
            </button>
          )}

          <button
            type="button"
            disabled={sqlLoading}
            onClick={() => void handleLoadSqlReport()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-semibold cursor-pointer whitespace-nowrap"
          >
            <Database className="w-4 h-4" />
            {sqlLoading ? t(lang, 'loading') : lang === 'ar' ? 'تقرير Python + SQL' : 'Python + SQL Report'}
          </button>

          <button
            type="button"
            onClick={() => void loadData()}
            aria-label="Refresh"
            className="w-10 h-10 inline-flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {sqlReport && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-6 py-4 bg-slate-50 dark:bg-slate-950/50 border-b border-slate-200 dark:border-slate-800">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              {lang === 'ar' ? 'تقرير قاعدة البيانات العلائقية (Python + SQLite)' : 'Relational SQL Report (Python + SQLite)'}
            </h2>
            <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5" dir="ltr">
              {sqlReport.engine} · {sqlReport.databaseFile} · {sqlReport.totalEvents} rows
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                  <th className="py-2.5 px-4 text-start font-semibold">{t(lang, 'colLecture')}</th>
                  <th className="py-2.5 px-4 text-start font-semibold">{t(lang, 'colLesson')}</th>
                  <th className="py-2.5 px-4 text-start font-semibold">{lang === 'ar' ? 'المشاهدون' : 'Viewers'}</th>
                  <th className="py-2.5 px-4 text-start font-semibold">{lang === 'ar' ? 'أتموا الفيديو' : 'Videos Done'}</th>
                  <th className="py-2.5 px-4 text-start font-semibold">{lang === 'ar' ? 'اجتازوا الاختبار' : 'Quiz Passed'}</th>
                  <th className="py-2.5 px-4 text-start font-semibold">{lang === 'ar' ? 'متوسط الدرجة' : 'Avg Score'}</th>
                  <th className="py-2.5 px-4 text-start font-semibold">{lang === 'ar' ? 'متوسط الزمن' : 'Avg Time'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {sqlReport.lessonStats.map((row) => (
                  <tr key={row.lesson_id}>
                    <td className="py-2.5 px-4 font-mono tabular-nums">#{row.lecture_number}</td>
                    <td className="py-2.5 px-4 text-slate-800 dark:text-slate-200">{row.title_ar}</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">{row.viewers_count ?? 0}</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">{row.videos_completed ?? 0}</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">{row.quizzes_passed ?? 0}</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {row.avg_score_percent !== null ? `${row.avg_score_percent}%` : '—'}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums" dir="ltr">
                      {row.avg_quiz_seconds !== null ? formatSeconds(row.avg_quiz_seconds) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {notice && (
        <div className="rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 px-4 py-3 text-sm text-teal-900 dark:text-teal-200">
          {notice}
        </div>
      )}

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">{t(lang, 'totalStudents')}</p>
          <p className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
            {students.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">{t(lang, 'avgCompletion')}</p>
          <p className="font-display text-2xl sm:text-3xl font-bold text-teal-700 dark:text-teal-400 tabular-nums mt-1">
            {avgCompletion}%
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">{t(lang, 'passedQuizzes')}</p>
          <p className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
            {totalPassedQuizzes}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">{t(lang, 'avgQuizTime')}</p>
          <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums mt-1" dir="ltr">
            {formatSeconds(avgQuizSeconds)}
          </p>
        </div>
      </section>

      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3.5" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t(lang, 'searchStudentPlaceholder')}
          className="w-full ps-10 pe-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-600"
        />
      </div>

      <section className="space-y-3">
        {filteredStudents.map((student) => {
          const isOpen = expandedId === student.id;
          return (
            <div
              key={student.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
            >
              <button
                type="button"
                onClick={() => setExpandedId(isOpen ? null : student.id)}
                className="w-full px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-start hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-display text-base font-bold text-slate-900 dark:text-white">
                      {student.name}
                    </span>
                    <span className="font-mono text-xs font-semibold text-teal-700 dark:text-teal-400" dir="ltr">
                      {student.accessCode}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono" dir="ltr">
                    {student.email}
                  </p>
                </div>

                <div className="flex items-center gap-6 shrink-0 tabular-nums">
                  <div className="text-end">
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      {student.completedCount}/{student.totalLessons} ({student.progressPercent}%)
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {t(lang, 'quizScore')}: {student.avgScore !== null ? `${student.avgScore}%` : '—'}
                    </p>
                  </div>
                  {isOpen ? (
                    <ChevronUp className="w-5 h-5 text-slate-400" />
                  ) : (
                    <ChevronDown className="w-5 h-5 text-slate-400" />
                  )}
                </div>
              </button>

              {isOpen && (
                <div className="border-t border-slate-200 dark:border-slate-800 overflow-x-auto">
                  <table className="w-full text-xs sm:text-sm">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-950/50 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                        <th className="py-2.5 px-4 text-start font-semibold">{t(lang, 'colLecture')}</th>
                        <th className="py-2.5 px-4 text-start font-semibold">{t(lang, 'colLesson')}</th>
                        <th className="py-2.5 px-4 text-start font-semibold">{t(lang, 'colVideo')}</th>
                        <th className="py-2.5 px-4 text-start font-semibold">{t(lang, 'colStatus')}</th>
                        <th className="py-2.5 px-4 text-start font-semibold">{t(lang, 'colScore')}</th>
                        <th className="py-2.5 px-4 text-start font-semibold">{t(lang, 'colDuration')}</th>
                        <th className="py-2.5 px-4 text-start font-semibold">{t(lang, 'colDate')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {student.lessons.map((d) => (
                        <tr key={d.lessonId}>
                          <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500">
                            #{d.lectureNumber}
                          </td>
                          <td className="py-2.5 px-4 text-slate-800 dark:text-slate-200 min-w-[200px]">
                            {pickText(d.title, lang)}
                          </td>
                          <td className="py-2.5 px-4 font-mono tabular-nums">
                            {d.watchedPercent}% {d.videoCompleted ? '✓' : ''}
                          </td>
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            {d.quizPassed ? (
                              <span className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 font-medium">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {t(lang, 'statusCompleted')}
                              </span>
                            ) : d.quizAttempted ? (
                              <span className="text-rose-700 dark:text-rose-400 font-medium">
                                {t(lang, 'eventQuizFail')}
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 font-mono tabular-nums font-semibold">
                            {d.bestScore !== null ? `${d.bestScore}%` : '—'}
                          </td>
                          <td className="py-2.5 px-4 font-mono tabular-nums" dir="ltr">
                            {d.lastQuizDurationSeconds !== null ? (
                              <span className="inline-flex items-center gap-1">
                                <Clock className="w-3.5 h-3.5 text-slate-400" />
                                {formatSeconds(d.lastQuizDurationSeconds)}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                            {formatDateTime(d.lastQuizAt || d.lastWatchedAt, lang)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })}
      </section>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            {t(lang, 'activityLogTitle')}
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-950/50 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <th className="py-2.5 px-4 text-start font-semibold">{t(lang, 'colDate')}</th>
                <th className="py-2.5 px-4 text-start font-semibold">{t(lang, 'fullName')}</th>
                <th className="py-2.5 px-4 text-start font-semibold">{t(lang, 'accessCode')}</th>
                <th className="py-2.5 px-4 text-start font-semibold">{t(lang, 'colStatus')}</th>
                <th className="py-2.5 px-4 text-start font-semibold">{t(lang, 'colLesson')}</th>
                <th className="py-2.5 px-4 text-start font-semibold">{t(lang, 'colScore')}</th>
                <th className="py-2.5 px-4 text-start font-semibold">{t(lang, 'colDuration')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {logs.slice(0, 60).map((log) => (
                <tr key={log.id}>
                  <td className="py-2.5 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                    {formatDateTime(log.timestamp, lang)}
                  </td>
                  <td className="py-2.5 px-4 font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                    {log.userName}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-xs text-teal-700 dark:text-teal-400" dir="ltr">
                    {log.accessCode}
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap text-slate-700 dark:text-slate-300">
                    {eventLabel(log.eventType)}
                  </td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300 max-w-[260px] truncate">
                    {log.lessonTitle || '—'}
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums">
                    {log.scorePercent !== null ? `${log.scorePercent}%` : '—'}
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums" dir="ltr">
                    {log.durationSeconds !== null ? formatSeconds(log.durationSeconds) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
