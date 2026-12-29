import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  XCircle,
} from 'lucide-react';
import { formatSeconds, pickText, t } from '../i18n.js';
import { apiFetch } from '../utils/api.js';
import { isValidGoogleFormUrl } from '../utils/videoUrl.js';

export function QuizView({
  lang,
  direction,
  lesson,
  onBackToLesson,
  onBackToRoadmap,
  onSubmitted,
}) {
  const [startedAt] = useState(() => new Date().toISOString());
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [answers, setAnswers] = useState(() => lesson.questions.map(() => -1));
  const [googleConfirmed, setGoogleConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  useEffect(() => {
    setAnswers(lesson.questions.map(() => -1));
    setGoogleConfirmed(false);
    setError(null);
    setResult(null);
    setElapsedSeconds(0);
  }, [lesson.id]);

  useEffect(() => {
    if (result) return;
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [result, lesson.id]);

  const handleSelectOption = (qIdx, optIdx) => {
    setAnswers((prev) => {
      const next = [...prev];
      next[qIdx] = optIdx;
      return next;
    });
  };

  const handleSubmitInternal = async () => {
    if (answers.some((a) => a < 0)) {
      setError(t(lang, 'answerAllPrompt'));
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/api/quiz/${lesson.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({
          answers,
          startedAt,
          durationSeconds: Math.max(1, elapsedSeconds),
        }),
      });
      setResult(res);
      onSubmitted(res.attempt, res.unlockedNextLessonId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitGoogleForm = async () => {
    if (!googleConfirmed) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/api/quiz/${lesson.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({
          startedAt,
          durationSeconds: Math.max(1, elapsedSeconds),
        }),
      });
      setResult(res);
      onSubmitted(res.attempt, res.unlockedNextLessonId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission error');
    } finally {
      setSubmitting(false);
    }
  };

  const BackIcon = direction === 'rtl' ? ArrowRight : ArrowLeft;
  const hasRealFormUrl = isValidGoogleFormUrl(lesson.googleFormUrl);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={onBackToLesson}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-400 cursor-pointer"
        >
          <BackIcon className="w-4 h-4" />
          {pickText(lesson.title, lang)}
        </button>

        <div className="inline-flex items-center gap-2 text-sm font-mono font-semibold text-slate-800 dark:text-slate-100 tabular-nums">
          <Clock className="w-4 h-4 text-teal-600 dark:text-teal-400" />
          <span>{t(lang, 'quizElapsed')}: {formatSeconds(result ? result.attempt.durationSeconds : elapsedSeconds)}</span>
        </div>
      </div>

      <div className="space-y-1.5">
        <p className="text-xs font-medium text-teal-700 dark:text-teal-400">
          {t(lang, 'lessonLabel')} {lesson.lectureNumber} · {t(lang, 'quizHeading')}
          {lesson.quizType === 'internal' && ` · ${t(lang, 'quizPassRequired')}: ${lesson.passScorePercent}%`}
        </p>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
          {pickText(lesson.quizTitle, lang)}
        </h1>
      </div>

      {result && (
        <div
          className={`rounded-2xl border p-6 space-y-4 ${
            result.attempt.passed
              ? 'bg-teal-50/70 dark:bg-teal-950/30 border-teal-200 dark:border-teal-800'
              : 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800'
          }`}
        >
          <div className="flex items-start gap-3">
            {result.attempt.passed ? (
              <CheckCircle2 className="w-7 h-7 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
            ) : (
              <XCircle className="w-7 h-7 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                {result.attempt.passed ? t(lang, 'passedTitle') : t(lang, 'failedTitle')}
              </h2>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-700 dark:text-slate-200 tabular-nums">
                <span>
                  {t(lang, 'scoreLabel')}: <strong>{result.attempt.scorePercent}%</strong>
                  {lesson.quizType === 'internal' && ` (${result.attempt.correctCount}/${result.attempt.totalQuestions})`}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {t(lang, 'timeTaken')}: <strong>{formatSeconds(result.attempt.durationSeconds)}</strong>
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            {result.attempt.passed ? (
              <button
                type="button"
                onClick={onBackToRoadmap}
                className="px-5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold cursor-pointer"
              >
                {t(lang, 'nextLessonBtn')}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setResult(null);
                  setAnswers(lesson.questions.map(() => -1));
                  setElapsedSeconds(0);
                }}
                className="px-5 py-2.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-semibold cursor-pointer"
              >
                {t(lang, 'retryQuiz')}
              </button>
            )}
          </div>
        </div>
      )}

      {lesson.quizType === 'google_form' ? (
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              {hasRealFormUrl ? t(lang, 'googleFormNotice') : t(lang, 'googleFormNotSet')}
            </p>
            {hasRealFormUrl && (
              <a
                href={lesson.googleFormUrl.replace('?embedded=true', '')}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 text-sm font-semibold text-teal-700 dark:text-teal-400 hover:underline"
              >
                <ExternalLink className="w-4 h-4" />
                {t(lang, 'openGoogleFormNew')}
              </a>
            )}
          </div>

          {hasRealFormUrl && (
            <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white min-h-[560px]">
              <iframe
                src={lesson.googleFormUrl}
                title={pickText(lesson.quizTitle, lang)}
                className="w-full h-[560px] border-0"
              />
            </div>
          )}

          {!result && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <label className="flex items-center gap-3 text-sm font-medium text-slate-800 dark:text-slate-100 cursor-pointer">
                <input
                  type="checkbox"
                  checked={googleConfirmed}
                  onChange={(e) => setGoogleConfirmed(e.target.checked)}
                  className="w-4 h-4 accent-teal-700 rounded cursor-pointer"
                />
                <span>{t(lang, 'confirmFormSent')}</span>
              </label>

              <button
                type="button"
                disabled={!googleConfirmed || submitting}
                onClick={handleSubmitGoogleForm}
                className="px-5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
              >
                {submitting ? t(lang, 'submitting') : t(lang, 'submitFormConfirm')}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {lesson.questions.map((question, qIdx) => {
            const rev = result?.review.find((r) => r.questionId === question.id);
            return (
              <div
                key={question.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4"
              >
                <div className="flex items-start gap-3">
                  <span className="font-mono text-sm font-semibold text-teal-700 dark:text-teal-400 tabular-nums mt-0.5">
                    {String(qIdx + 1).padStart(2, '0')}.
                  </span>
                  <h3 className="font-display text-base sm:text-lg font-semibold text-slate-900 dark:text-white leading-snug">
                    {pickText(question.prompt, lang)}
                  </h3>
                </div>

                <div className="space-y-2.5">
                  {question.options.map((opt, optIdx) => {
                    const selected = answers[qIdx] === optIdx;
                    const isRight = rev && rev.correctIndex === optIdx;
                    const isWrongChosen = rev && rev.chosenIndex === optIdx && !rev.isCorrect;

                    let styleClass =
                      'border-slate-200 dark:border-slate-700 hover:border-teal-500 text-slate-800 dark:text-slate-200 bg-slate-50/50 dark:bg-slate-950/40';
                    if (isRight) {
                      styleClass =
                        'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-900 dark:text-teal-200';
                    } else if (isWrongChosen) {
                      styleClass =
                        'border-rose-500 bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200';
                    } else if (selected) {
                      styleClass =
                        'border-teal-700 bg-teal-50/80 dark:bg-teal-950/40 text-teal-900 dark:text-teal-200';
                    }

                    return (
                      <button
                        key={optIdx}
                        type="button"
                        disabled={Boolean(result)}
                        onClick={() => handleSelectOption(qIdx, optIdx)}
                        className={`w-full text-start px-4 py-3 rounded-lg border text-sm font-medium transition-colors flex items-center justify-between gap-3 ${
                          result ? 'cursor-default' : 'cursor-pointer'
                        } ${styleClass}`}
                      >
                        <span>{pickText(opt, lang)}</span>
                        {isRight && <CheckCircle2 className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />}
                        {isWrongChosen && <XCircle className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0" />}
                      </button>
                    );
                  })}
                </div>

                {rev && pickText(rev.explanation, lang) && (
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 pt-2 border-t border-slate-100 dark:border-slate-800">
                    {pickText(rev.explanation, lang)}
                  </p>
                )}
              </div>
            );
          })}

          {error && (
            <p className="text-sm text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-lg px-4 py-3">
              {error}
            </p>
          )}

          {!result && lesson.questions.length > 0 && (
            <div className="flex justify-end pt-2">
              <button
                type="button"
                disabled={submitting}
                onClick={handleSubmitInternal}
                className="px-6 py-3 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
              >
                {submitting ? t(lang, 'submitting') : t(lang, 'submitQuiz')}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
