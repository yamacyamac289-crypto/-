import { CheckCircle2, Clock, Lock, Moon, PlayCircle, Sun, Trash2 } from 'lucide-react';
import { ROLE_LABELS, formatDateTime, formatSeconds, pickText, t } from '../i18n.js';

export function ProfileView({
  user,
  prefs,
  lessons,
  videoProgress,
  quizAttempts,
  unlockMap,
  videoCache,
  onUpdatePrefs,
  onClearVideoCache,
  onOpenLesson,
}) {
  const lang = prefs.language;
  const visibleLessons = lessons.filter((l) => !l.hidden).sort((a, b) => a.order - b.order);
  const completedIds = new Set(quizAttempts.filter((a) => a.passed).map((a) => a.lessonId));
  const completedCount = visibleLessons.filter((l) => completedIds.has(l.id)).length;
  const overallPercent =
    visibleLessons.length > 0 ? Math.round((completedCount / visibleLessons.length) * 100) : 0;

  const passedAttempts = quizAttempts.filter((a) => a.passed);
  const avgScore =
    passedAttempts.length > 0
      ? Math.round(passedAttempts.reduce((sum, a) => sum + a.scorePercent, 0) / passedAttempts.length)
      : null;
  const totalQuizSeconds = quizAttempts.reduce((sum, a) => sum + a.durationSeconds, 0);

  const cachedEntries = Object.entries(videoCache).filter(([, entry]) => entry.currentTime > 1);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-10">
      <div className="space-y-2 pb-6 border-b border-slate-200 dark:border-slate-800">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
          {t(lang, 'profileHeading')}
        </h1>
        <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-2xl">
          {t(lang, 'profileSub')}
        </p>
      </div>

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-teal-700 dark:text-teal-400">
              {pickText(ROLE_LABELS[user.role], lang)}
            </p>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              {user.name}
            </h2>
          </div>

          <dl className="space-y-2.5 text-sm pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400">{t(lang, 'emailOrCode')}</dt>
              <dd className="font-mono text-slate-800 dark:text-slate-200 text-xs" dir="ltr">
                {user.email}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400">{t(lang, 'accessCode')}</dt>
              <dd className="font-mono font-semibold text-teal-700 dark:text-teal-400 tabular-nums" dir="ltr">
                {user.accessCode}
              </dd>
            </div>
          </dl>
        </div>

        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-4">
              <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                {t(lang, 'overallProgress')}
              </span>
              <span className="font-mono text-sm font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                {overallPercent}%
              </span>
            </div>
            <div className="h-3 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-teal-700 dark:bg-teal-500 transition-all duration-300"
                style={{ width: `${overallPercent}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t(lang, 'lessonsCompleted')}</p>
              <p className="font-display text-2xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
                {completedCount}/{visibleLessons.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t(lang, 'quizScore')}</p>
              <p className="font-display text-2xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
                {avgScore !== null ? `${avgScore}%` : '—'}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t(lang, 'colDuration')}</p>
              <p className="font-mono text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tabular-nums mt-1" dir="ltr">
                {formatSeconds(totalQuizSeconds)}
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-6">
        <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
          {t(lang, 'controlsTitle')}
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <div className="space-y-2">
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
              {t(lang, 'langLabel')}
            </label>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              {[
                { code: 'ar', label: 'العربية' },
                { code: 'en', label: 'English' },
                { code: 'es', label: 'Español' },
              ].map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() =>
                    onUpdatePrefs({
                      language: opt.code,
                      direction: opt.code === 'ar' ? 'rtl' : 'ltr',
                    })
                  }
                  className={`py-2 px-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    prefs.language === opt.code
                      ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
              {t(lang, 'themeLabel')}
            </label>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              {[
                { id: 'light', label: t(lang, 'themeLight'), icon: Sun },
                { id: 'dark', label: t(lang, 'themeDark'), icon: Moon },
              ].map((opt) => {
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdatePrefs({ theme: opt.id })}
                    className={`py-2 px-2 inline-flex items-center justify-center gap-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      prefs.theme === opt.id
                        ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
              {t(lang, 'dirLabel')}
            </label>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              {[
                { id: 'rtl', label: t(lang, 'dirRtl') },
                { id: 'ltr', label: t(lang, 'dirLtr') },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdatePrefs({ direction: opt.id })}
                  className={`py-2 px-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    prefs.direction === opt.id
                      ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
              {t(lang, 'fontSizeLabel')}
            </label>
            <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              {[
                { id: 'sm', label: t(lang, 'fontSm') },
                { id: 'md', label: t(lang, 'fontMd') },
                { id: 'lg', label: t(lang, 'fontLg') },
                { id: 'xl', label: t(lang, 'fontXl') },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdatePrefs({ fontSize: opt.id })}
                  className={`py-2 px-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer truncate ${
                    prefs.fontSize === opt.id
                      ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 dark:border-slate-800">
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            {t(lang, 'myRecordsTitle')}
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-950/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <th className="py-3 px-4 text-start font-semibold whitespace-nowrap">{t(lang, 'colLecture')}</th>
                <th className="py-3 px-4 text-start font-semibold whitespace-nowrap">{t(lang, 'colLesson')}</th>
                <th className="py-3 px-4 text-start font-semibold whitespace-nowrap">{t(lang, 'colVideo')}</th>
                <th className="py-3 px-4 text-start font-semibold whitespace-nowrap">{t(lang, 'colQuiz')}</th>
                <th className="py-3 px-4 text-start font-semibold whitespace-nowrap">{t(lang, 'colStatus')}</th>
                <th className="py-3 px-4 text-start font-semibold whitespace-nowrap">{t(lang, 'colScore')}</th>
                <th className="py-3 px-4 text-start font-semibold whitespace-nowrap">{t(lang, 'colDuration')}</th>
                <th className="py-3 px-4 text-start font-semibold whitespace-nowrap">{t(lang, 'colDate')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {visibleLessons.map((lesson) => {
                const vp = videoProgress.find((p) => p.lessonId === lesson.id);
                const attempts = quizAttempts
                  .filter((a) => a.lessonId === lesson.id)
                  .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
                const latest = attempts[0];
                const passed = attempts.some((a) => a.passed);
                const unlocked = Boolean(unlockMap[lesson.id]);

                return (
                  <tr
                    key={lesson.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      #{lesson.lectureNumber}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 min-w-[200px]">
                      {unlocked ? (
                        <button
                          type="button"
                          onClick={() => onOpenLesson(lesson.id)}
                          className="text-start hover:text-teal-700 dark:hover:text-teal-400 cursor-pointer"
                        >
                          {pickText(lesson.title, lang)}
                        </button>
                      ) : (
                        <span className="text-slate-500 dark:text-slate-400">
                          {pickText(lesson.title, lang)}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {vp?.percent ?? 0}%
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300 min-w-[180px]">
                      {pickText(lesson.quizTitle, lang)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {passed ? (
                        <span className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 font-medium text-xs">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {t(lang, 'statusCompleted')}
                        </span>
                      ) : unlocked ? (
                        <span className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-400 font-medium text-xs">
                          <PlayCircle className="w-3.5 h-3.5" />
                          {t(lang, 'statusOpen')}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium text-xs">
                          <Lock className="w-3.5 h-3.5" />
                          {t(lang, 'statusLocked')}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                      {attempts.length > 0 ? `${Math.max(...attempts.map((a) => a.scorePercent))}%` : '—'}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300" dir="ltr">
                      {latest ? formatSeconds(latest.durationSeconds) : '—'}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                      {latest ? formatDateTime(latest.submittedAt, lang) : vp ? formatDateTime(vp.lastWatchedAt, lang) : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {t(lang, 'browserCacheTitle')}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              {t(lang, 'browserCacheDesc')}
            </p>
          </div>
          {cachedEntries.length > 0 && (
            <button
              type="button"
              onClick={() => onClearVideoCache()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-semibold cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {t(lang, 'clearCache')}
            </button>
          )}
        </div>

        {cachedEntries.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">{t(lang, 'noCachedVideos')}</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {cachedEntries.map(([lessonId, entry]) => {
              const lesson = lessons.find((l) => l.id === lessonId);
              return (
                <div key={lessonId} className="py-3 flex items-center justify-between gap-4 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-800 dark:text-slate-100 truncate">
                      {lesson ? pickText(lesson.title, lang) : lessonId}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5 mt-0.5 tabular-nums">
                      <Clock className="w-3.5 h-3.5" />
                      <span>
                        {t(lang, 'resumeAt')} {formatSeconds(entry.currentTime)} / {formatSeconds(entry.duration)} ({entry.playbackRate}x)
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onClearVideoCache(lessonId)}
                    className="p-2 rounded-lg text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                    aria-label="Remove cached position"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
