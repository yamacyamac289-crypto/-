import { CheckCircle2, Clock, Lock, Paperclip, PlayCircle } from 'lucide-react';
import { formatSeconds, pickText, t } from '../i18n.js';
import { pickBrandingText } from '../utils/theme.js';

export function RoadmapView({
  lang,
  settings,
  categories,
  lessons,
  videoProgress,
  quizAttempts,
  unlockMap,
  videoCache,
  onOpenLesson,
}) {
  const visibleCategories = categories.filter((c) => !c.hidden);
  const visibleLessons = lessons.filter((l) => !l.hidden);

  const completedLessonIds = new Set(
    quizAttempts.filter((a) => a.passed).map((a) => a.lessonId)
  );
  const completedCount = visibleLessons.filter((l) => completedLessonIds.has(l.id)).length;
  const totalCount = visibleLessons.length;
  const overallPercent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-12">
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-2xl">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white [text-wrap:balance]">
            {pickBrandingText(settings?.branding?.roadmapHeading, lang, t(lang, 'roadmapHeading'))}
          </h1>
          <p className="mt-2 text-base text-slate-600 dark:text-slate-300 leading-relaxed">
            {pickBrandingText(settings?.branding?.roadmapSub, lang, t(lang, 'roadmapSub'))}
          </p>
        </div>

        <div className="w-full md:w-72 shrink-0 space-y-2">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
              {t(lang, 'overallProgress')}
            </span>
            <span className="font-mono text-sm font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
              {overallPercent}% · {completedCount}/{totalCount}
            </span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-teal-700 dark:bg-teal-500 transition-all duration-300"
              style={{ width: `${overallPercent}%` }}
            />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {completedCount} / {totalCount} {t(lang, 'lessonsCompleted')}
          </p>
        </div>
      </section>

      <div className="space-y-14">
        {visibleCategories.map((category, catIdx) => {
          const trackLessons = visibleLessons
            .filter((l) => l.categoryId === category.id)
            .sort((a, b) => a.order - b.order);

          if (trackLessons.length === 0) return null;

          const trackCompleted = trackLessons.filter((l) => completedLessonIds.has(l.id)).length;

          return (
            <section
              key={category.id}
              className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start"
            >
              <div className="lg:col-span-8 space-y-5">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>{String(catIdx + 1).padStart(2, '0')}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {trackCompleted}/{trackLessons.length} {t(lang, 'lessonsCompleted')}
                    </span>
                  </div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                    {pickText(category.title, lang)}
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                    {pickText(category.description, lang)}
                  </p>
                </div>

                <div className="space-y-3 pt-1">
                  {trackLessons.map((lesson) => {
                    const isUnlocked = Boolean(unlockMap[lesson.id]);
                    const isCompleted = completedLessonIds.has(lesson.id);
                    const vp = videoProgress.find((p) => p.lessonId === lesson.id);
                    const cached = videoCache[lesson.id];
                    const bestAttempt = quizAttempts
                      .filter((a) => a.lessonId === lesson.id)
                      .sort((a, b) => b.scorePercent - a.scorePercent)[0];
                    const watchedPct = vp?.percent ?? 0;
                    const attachCount = Array.isArray(lesson.attachments) ? lesson.attachments.length : 0;

                    return (
                      <div
                        key={lesson.id}
                        className={`rounded-xl border transition-colors p-4 sm:p-5 ${
                          isCompleted
                            ? 'bg-white dark:bg-slate-900 border-teal-200 dark:border-teal-900/70'
                            : isUnlocked
                              ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-teal-500 dark:hover:border-teal-600'
                              : 'bg-slate-100/70 dark:bg-slate-900/40 border-slate-200/80 dark:border-slate-800/70 opacity-85'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                              <span className="font-semibold text-slate-700 dark:text-slate-300">
                                {t(lang, 'lessonLabel')} {lesson.lectureNumber}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1">
                                <Clock className="w-3.5 h-3.5" />
                                {formatSeconds(lesson.durationSeconds)}
                              </span>
                              {attachCount > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="inline-flex items-center gap-1">
                                    <Paperclip className="w-3.5 h-3.5" />
                                    {attachCount}
                                  </span>
                                </>
                              )}
                              <span aria-hidden="true">·</span>
                              {isCompleted ? (
                                <span className="inline-flex items-center gap-1 font-medium text-teal-700 dark:text-teal-400">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  {t(lang, 'statusCompleted')}
                                </span>
                              ) : isUnlocked ? (
                                <span className="inline-flex items-center gap-1 font-medium text-sky-700 dark:text-sky-400">
                                  <PlayCircle className="w-3.5 h-3.5" />
                                  {t(lang, 'statusOpen')}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                                  <Lock className="w-3.5 h-3.5" />
                                  {t(lang, 'statusLocked')}
                                </span>
                              )}
                            </div>

                            <h3 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-snug">
                              {pickText(lesson.title, lang)}
                            </h3>

                            <p className="text-sm text-slate-600 dark:text-slate-300 line-clamp-2 max-w-2xl">
                              {isUnlocked ? pickText(lesson.description, lang) : t(lang, 'lockedHint')}
                            </p>

                            {isUnlocked && (
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                <span>
                                  {t(lang, 'watchedPercent')}: {watchedPct}%
                                </span>
                                {cached && cached.currentTime > 2 && !isCompleted && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="text-teal-700 dark:text-teal-400 font-medium">
                                      {t(lang, 'resumeAt')} {formatSeconds(cached.currentTime)}
                                    </span>
                                  </>
                                )}
                                {bestAttempt && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="text-slate-700 dark:text-slate-300 font-medium">
                                      {t(lang, 'quizScore')}: {bestAttempt.scorePercent}%
                                    </span>
                                  </>
                                )}
                                {lesson.quizType === 'google_form' && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>Google Form</span>
                                  </>
                                )}
                              </div>
                            )}
                          </div>

                          <div className="shrink-0">
                            <button
                              type="button"
                              disabled={!isUnlocked}
                              onClick={() => onOpenLesson(lesson.id)}
                              className={`w-full sm:w-auto px-4 py-2 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors ${
                                !isUnlocked
                                  ? 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-not-allowed'
                                  : isCompleted
                                    ? 'border border-teal-700 dark:border-teal-500 text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/50 cursor-pointer'
                                    : 'bg-teal-700 hover:bg-teal-800 text-white cursor-pointer'
                              }`}
                            >
                              {!isUnlocked
                                ? t(lang, 'statusLocked')
                                : isCompleted
                                  ? t(lang, 'reviewLesson')
                                  : watchedPct > 0
                                    ? t(lang, 'continueLesson')
                                    : t(lang, 'startLesson')}
                            </button>
                          </div>
                        </div>

                        {isUnlocked && watchedPct > 0 && (
                          <div className="mt-3 h-1 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full bg-teal-600 dark:bg-teal-400"
                              style={{ width: `${watchedPct}%` }}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-4 lg:sticky lg:top-24">
                <div className="aspect-[4/3] w-full rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900">
                  <img
                    src={category.imageUrl}
                    alt={pickText(category.title, lang)}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
