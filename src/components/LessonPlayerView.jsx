import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  FileText,
  FileVideo,
  Image as ImageIcon,
  Maximize2,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { formatFileSize, formatSeconds, pickText, t } from '../i18n.js';
import { loadVideoCache, saveVideoCache } from '../utils/storage.js';
import { apiFetch } from '../utils/api.js';
import { resolveVideoSource } from '../utils/videoUrl.js';

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

export function LessonPlayerView({
  lang,
  direction,
  lesson,
  category,
  initialProgress,
  alreadyPassedQuiz,
  onBack,
  onGoToQuiz,
  onProgressUpdated,
  onLocalCacheUpdated,
}) {
  const videoRef = useRef(null);
  const containerRef = useRef(null);
  const localFileInputRef = useRef(null);
  const lastServerSyncRef = useRef(0);

  const cached = loadVideoCache(lesson.id);
  const initialStartSeconds = cached?.currentTime ?? initialProgress?.lastSeconds ?? 0;

  const [isPlaying, setIsPlaying] = useState(false);
  const [embedTimerRunning, setEmbedTimerRunning] = useState(true);
  const [currentTime, setCurrentTime] = useState(initialStartSeconds);
  const [duration, setDuration] = useState(cached?.duration || lesson.durationSeconds || 45);
  const [maxReached, setMaxReached] = useState(
    Math.max(cached?.maxReached || 0, initialProgress?.maxSeconds || 0)
  );
  const [playbackRate, setPlaybackRate] = useState(cached?.playbackRate || 1);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [videoError, setVideoError] = useState(false);
  const [localBlobUrl, setLocalBlobUrl] = useState(null);
  const [savedNotice, setSavedNotice] = useState(initialStartSeconds);
  const [serverCompleted, setServerCompleted] = useState(Boolean(initialProgress?.completed || alreadyPassedQuiz));
  const [syncingMark, setSyncingMark] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState(null);

  const resolvedVideo = useMemo(
    () => resolveVideoSource(lesson.videoUrl, initialStartSeconds),
    // Freeze startSeconds on lesson switch so YouTube iframe doesn't reload every second
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lesson.id, lesson.videoUrl]
  );

  const isEmbedMode = resolvedVideo.kind === 'embed' && !localBlobUrl;
  const activeVideoSrc = localBlobUrl || resolvedVideo.src;

  const watchedPercent = serverCompleted
    ? 100
    : Math.min(100, Math.max(initialProgress?.percent || 0, Math.round((maxReached / Math.max(1, duration)) * 100)));
  const quizUnlocked = serverCompleted || alreadyPassedQuiz || watchedPercent >= lesson.watchThresholdPercent;

  useEffect(() => {
    return () => {
      if (localBlobUrl) URL.revokeObjectURL(localBlobUrl);
    };
  }, [localBlobUrl]);

  useEffect(() => {
    const entry = loadVideoCache(lesson.id);
    const startSec = entry?.currentTime ?? initialProgress?.lastSeconds ?? 0;
    setCurrentTime(startSec);
    setDuration(entry?.duration || lesson.durationSeconds || 45);
    setMaxReached(Math.max(entry?.maxReached || 0, initialProgress?.maxSeconds || 0));
    setPlaybackRate(entry?.playbackRate || 1);
    setSavedNotice(startSec);
    setServerCompleted(Boolean(initialProgress?.completed || alreadyPassedQuiz));
    setVideoError(false);
    setIsPlaying(false);
    setPreviewAttachment(null);
    setEmbedTimerRunning(true);
  }, [lesson.id]);

  const persistLocalPosition = (timeSec, durSec, maxSec, rate) => {
    const entry = {
      currentTime: timeSec,
      duration: durSec,
      maxReached: maxSec,
      playbackRate: rate,
      updatedAt: new Date().toISOString(),
    };
    saveVideoCache(lesson.id, entry);
    onLocalCacheUpdated(lesson.id, entry);
    setSavedNotice(timeSec);
  };

  const syncServerProgress = async (timeSec, durSec, force = false, markComplete = false) => {
    const now = Date.now();
    if (!force && !markComplete && now - lastServerSyncRef.current < 5000) return;
    lastServerSyncRef.current = now;
    try {
      const res = await apiFetch('/api/progress/video', {
        method: 'POST',
        body: JSON.stringify({
          lessonId: lesson.id,
          currentSeconds: Math.max(timeSec, maxReached),
          durationSeconds: durSec,
          markComplete,
        }),
      });
      if (res.progress.completed) setServerCompleted(true);
      onProgressUpdated(res.progress);
    } catch {
      // Preserve local progress even if offline
    }
  };

  // Active in-browser progress timer for YouTube / Google Drive / Vimeo embeds
  useEffect(() => {
    if (!isEmbedMode || !embedTimerRunning || serverCompleted) return;
    const interval = window.setInterval(() => {
      setCurrentTime((prev) => {
        const next = Math.min(duration, prev + 1);
        setMaxReached((m) => {
          const nextMax = Math.max(m, next);
          persistLocalPosition(next, duration, nextMax, playbackRate);
          void syncServerProgress(nextMax, duration, false, nextMax >= duration);
          return nextMax;
        });
        return next;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isEmbedMode, embedTimerRunning, serverCompleted, duration, playbackRate, lesson.id]);

  const handleLoadedMetadata = () => {
    const el = videoRef.current;
    if (!el) return;
    const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
    setDuration(dur);
    el.playbackRate = playbackRate;
    const entry = loadVideoCache(lesson.id);
    const resumeAt = entry?.currentTime ?? initialProgress?.lastSeconds ?? 0;
    if (resumeAt > 1 && resumeAt < dur - 2) {
      el.currentTime = resumeAt;
      setCurrentTime(resumeAt);
      setSavedNotice(resumeAt);
    }
    setVideoError(false);
  };

  const handleTimeUpdate = () => {
    const el = videoRef.current;
    if (!el) return;
    const curr = el.currentTime;
    const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
    const nextMax = Math.max(maxReached, curr);
    setCurrentTime(curr);
    setDuration(dur);
    setMaxReached(nextMax);
    persistLocalPosition(curr, dur, nextMax, playbackRate);
    void syncServerProgress(nextMax, dur, false, false);
  };

  const handlePause = () => {
    setIsPlaying(false);
    const el = videoRef.current;
    if (!el) return;
    const curr = el.currentTime;
    const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
    const nextMax = Math.max(maxReached, curr);
    persistLocalPosition(curr, dur, nextMax, playbackRate);
    void syncServerProgress(nextMax, dur, true, false);
  };

  const handleEnded = () => {
    setIsPlaying(false);
    setMaxReached(duration);
    setCurrentTime(duration);
    persistLocalPosition(duration, duration, duration, playbackRate);
    void syncServerProgress(duration, duration, true, true);
  };

  const togglePlay = async () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      try {
        await el.play();
        setIsPlaying(true);
      } catch {
        setVideoError(true);
      }
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const seekBy = (delta) => {
    const el = videoRef.current;
    if (!el) return;
    const target = Math.max(0, Math.min(duration, el.currentTime + delta));
    el.currentTime = target;
    setCurrentTime(target);
    persistLocalPosition(target, duration, Math.max(maxReached, target), playbackRate);
  };

  const handleSeekSlider = (val) => {
    const el = videoRef.current;
    if (!el) return;
    el.currentTime = val;
    setCurrentTime(val);
    persistLocalPosition(val, duration, Math.max(maxReached, val), playbackRate);
  };

  const handleSpeedChange = (rate) => {
    setPlaybackRate(rate);
    if (videoRef.current) videoRef.current.playbackRate = rate;
    persistLocalPosition(currentTime, duration, maxReached, rate);
  };

  const handleVolumeChange = (val) => {
    setVolume(val);
    setMuted(val === 0);
    if (videoRef.current) {
      videoRef.current.volume = val;
      videoRef.current.muted = val === 0;
    }
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    if (videoRef.current) videoRef.current.muted = next;
  };

  const handleFullscreen = async () => {
    const node = containerRef.current;
    if (!node) return;
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
    } else {
      await node.requestFullscreen?.().catch(() => {});
    }
  };

  const handlePiP = async () => {
    const el = videoRef.current;
    if (!el || !('pictureInPictureEnabled' in document)) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await el.requestPictureInPicture();
      }
    } catch {
      // PiP unavailable
    }
  };

  const handleDownload = () => {
    if (!activeVideoSrc) return;
    const link = document.createElement('a');
    link.href = activeVideoSrc;
    link.download = `lecture-${lesson.lectureNumber}.mp4`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handlePickLocalVideo = (file) => {
    if (!file) return;
    if (localBlobUrl) URL.revokeObjectURL(localBlobUrl);
    setLocalBlobUrl(URL.createObjectURL(file));
    setVideoError(false);
  };

  const handleMarkWatched = async () => {
    setSyncingMark(true);
    setMaxReached(duration);
    setCurrentTime(duration);
    persistLocalPosition(duration, duration, duration, playbackRate);
    await syncServerProgress(duration, duration, true, true);
    setSyncingMark(false);
  };

  const attachments = Array.isArray(lesson.attachments) ? lesson.attachments : [];
  const BackIcon = direction === 'rtl' ? ArrowRight : ArrowLeft;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-400 transition-colors cursor-pointer"
        >
          <BackIcon className="w-4 h-4" />
          {t(lang, 'backToRoadmap')}
        </button>

        {category && (
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {pickText(category.title, lang)} · {t(lang, 'lessonLabel')} {lesson.lectureNumber}
            {resolvedVideo.label ? ` · ${resolvedVideo.label}` : ''}
          </span>
        )}
      </div>

      {/* Centered Title Directly Above Video */}
      <div className="text-center max-w-3xl mx-auto space-y-2 pt-2">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white leading-snug [text-wrap:balance]">
          {pickText(lesson.title, lang)}
        </h1>
        <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
          {pickText(lesson.description, lang)}
        </p>
      </div>

      {/* Centered Player Stage */}
      <div className="max-w-4xl mx-auto space-y-6">
        {isEmbedMode ? (
          <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950 shadow-sm">
            <div className="aspect-video bg-black">
              <iframe
                src={resolvedVideo.src}
                title={pickText(lesson.title, lang)}
                className="w-full h-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                allowFullScreen
              />
            </div>
            <div className="bg-slate-900 text-slate-100 px-4 py-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 text-xs">
              <span className="font-mono tabular-nums text-slate-300" dir="ltr">
                {embedTimerRunning ? t(lang, 'embedTimerActive') : t(lang, 'embedTimerPaused')} · {formatSeconds(currentTime)} / {formatSeconds(duration)}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEmbedTimerRunning((r) => !r)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-medium cursor-pointer"
                >
                  {embedTimerRunning ? t(lang, 'pauseTimer') : t(lang, 'startTimer')}
                </button>
                <span className="font-mono text-teal-400">
                  {t(lang, 'videoSavedBrowser')}: {formatSeconds(savedNotice)}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div
            ref={containerRef}
            className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950 shadow-sm"
          >
            <div className="relative aspect-video bg-slate-950 flex items-center justify-center">
              {!videoError && activeVideoSrc ? (
                <video
                  ref={videoRef}
                  src={activeVideoSrc}
                  playsInline
                  preload="metadata"
                  onClick={togglePlay}
                  onLoadedMetadata={handleLoadedMetadata}
                  onTimeUpdate={handleTimeUpdate}
                  onPlay={() => setIsPlaying(true)}
                  onPause={handlePause}
                  onEnded={handleEnded}
                  onError={() => setVideoError(true)}
                  className="w-full h-full object-contain cursor-pointer"
                />
              ) : (
                <div className="p-8 text-center text-slate-200 max-w-md space-y-4">
                  <FileVideo className="w-10 h-10 mx-auto text-teal-400" />
                  <h2 className="font-display text-lg font-bold">{t(lang, 'videoFallbackTitle')}</h2>
                  <p className="text-sm text-slate-400 leading-relaxed">{t(lang, 'videoFallbackDesc')}</p>
                  <button
                    type="button"
                    onClick={() => localFileInputRef.current?.click()}
                    className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-medium cursor-pointer"
                  >
                    {t(lang, 'chooseLocalVideo')}
                  </button>
                </div>
              )}

              <input
                ref={localFileInputRef}
                type="file"
                accept="video/*"
                className="hidden"
                onChange={(e) => handlePickLocalVideo(e.target.files?.[0])}
              />
            </div>

            <div className="bg-slate-900 text-slate-100 px-4 py-3 space-y-3 border-t border-slate-800">
              <div className="space-y-1">
                <div className="relative flex items-center" dir="ltr">
                  <input
                    type="range"
                    min={0}
                    max={Math.max(1, duration)}
                    step={0.5}
                    value={Math.min(currentTime, duration)}
                    onChange={(e) => handleSeekSlider(Number(e.target.value))}
                    aria-label="Seek video"
                    className="w-full accent-teal-500 h-1.5 cursor-pointer"
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 tabular-nums" dir="ltr">
                  <span>{formatSeconds(currentTime)}</span>
                  <span>
                    {t(lang, 'videoSavedBrowser')}: {formatSeconds(savedNotice)}
                  </span>
                  <span>{formatSeconds(duration)}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1.5" dir="ltr">
                  <button
                    type="button"
                    onClick={togglePlay}
                    aria-label={isPlaying ? 'Pause' : 'Play'}
                    className="w-10 h-10 inline-flex items-center justify-center rounded-lg bg-teal-600 hover:bg-teal-500 text-white transition-colors cursor-pointer"
                  >
                    {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => seekBy(-10)}
                    title={t(lang, 'back10')}
                    className="px-2.5 h-10 inline-flex items-center gap-1 rounded-lg hover:bg-slate-800 text-slate-200 text-xs font-mono transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>10</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => seekBy(10)}
                    title={t(lang, 'fwd10')}
                    className="px-2.5 h-10 inline-flex items-center gap-1 rounded-lg hover:bg-slate-800 text-slate-200 text-xs font-mono transition-colors cursor-pointer"
                  >
                    <RotateCw className="w-4 h-4" />
                    <span>10</span>
                  </button>

                  <div className="hidden sm:flex items-center gap-1.5 ms-2">
                    <button
                      type="button"
                      onClick={toggleMute}
                      aria-label="Toggle mute"
                      className="w-8 h-8 inline-flex items-center justify-center rounded-md hover:bg-slate-800 text-slate-300 cursor-pointer"
                    >
                      {muted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={muted ? 0 : volume}
                      onChange={(e) => handleVolumeChange(Number(e.target.value))}
                      aria-label="Volume"
                      className="w-20 accent-teal-500 h-1 cursor-pointer"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                    <span className="hidden sm:inline">{t(lang, 'speed')}</span>
                    <select
                      value={playbackRate}
                      onChange={(e) => handleSpeedChange(Number(e.target.value))}
                      dir="ltr"
                      className="h-9 px-2 rounded-lg bg-slate-800 border border-slate-700 text-slate-100 text-xs font-mono cursor-pointer"
                    >
                      {SPEED_OPTIONS.map((rate) => (
                        <option key={rate} value={rate}>
                          {rate}x
                        </option>
                      ))}
                    </select>
                  </label>

                  <button
                    type="button"
                    onClick={() => localFileInputRef.current?.click()}
                    className="h-9 px-2.5 inline-flex items-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium cursor-pointer"
                  >
                    <FileVideo className="w-4 h-4" />
                    <span className="hidden md:inline">{t(lang, 'chooseLocalVideo')}</span>
                  </button>

                  {lesson.downloadable && activeVideoSrc && (
                    <button
                      type="button"
                      onClick={handleDownload}
                      className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-4 h-4" />
                      <span>{t(lang, 'downloadVideo')}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handlePiP}
                    title="Picture in Picture"
                    className="hidden sm:inline-flex w-9 h-9 items-center justify-center rounded-lg hover:bg-slate-800 text-slate-300 cursor-pointer"
                  >
                    <PictureInPicture2 className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={handleFullscreen}
                    title="Fullscreen"
                    className="w-9 h-9 inline-flex items-center justify-center rounded-lg hover:bg-slate-800 text-slate-300 cursor-pointer"
                  >
                    <Maximize2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Watch Progress & Quiz Gate */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="flex-1 space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-2">
                {quizUnlocked && <CheckCircle2 className="w-4 h-4 text-teal-600 dark:text-teal-400" />}
                {quizUnlocked
                  ? t(lang, 'quizUnlockedReady')
                  : `${t(lang, 'watchToUnlockQuiz')} ${lesson.watchThresholdPercent}% ${t(lang, 'ofVideoToUnlockQuiz')}`}
              </span>
              <span className="font-mono text-xs font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
                {watchedPercent}%
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-teal-700 dark:bg-teal-500 transition-all duration-300"
                style={{ width: `${watchedPercent}%` }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {!quizUnlocked && (
              <button
                type="button"
                disabled={syncingMark}
                onClick={handleMarkWatched}
                className="px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                {syncingMark ? t(lang, 'loading') : t(lang, 'markWatched')}
              </button>
            )}

            <button
              type="button"
              disabled={!quizUnlocked}
              onClick={onGoToQuiz}
              className={`px-5 py-2.5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                quizUnlocked
                  ? 'bg-teal-700 hover:bg-teal-800 text-white cursor-pointer'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-not-allowed'
              }`}
            >
              {t(lang, 'takeQuiz')}
            </button>
          </div>
        </div>

        {/* Lesson PDF & Image Attachments (Inline In-Browser Viewer) */}
        {attachments.length > 0 && (
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {t(lang, 'attachmentsTitle')}
            </h2>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {att.type === 'image' ? (
                      <ImageIcon className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0" />
                    ) : (
                      <FileText className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {att.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {att.type.toUpperCase()} {att.sizeBytes ? `· ${formatFileSize(att.sizeBytes)}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewAttachment(previewAttachment?.id === att.id ? null : att)
                      }
                      className="px-3 py-1.5 rounded-lg border border-teal-700 dark:border-teal-500 text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/50 text-xs font-semibold cursor-pointer"
                    >
                      {previewAttachment?.id === att.id ? t(lang, 'closePreview') : t(lang, 'previewFile')}
                    </button>
                    <a
                      href={att.url}
                      download={att.name}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {t(lang, 'downloadFile')}
                    </a>
                  </div>
                </div>
              ))}
            </div>

            {previewAttachment && (
              <div className="mt-3 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950">
                <div className="px-4 py-2.5 bg-slate-200/60 dark:bg-slate-900 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                    {previewAttachment.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPreviewAttachment(null)}
                    className="p-1 rounded hover:bg-slate-300/60 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                {previewAttachment.type === 'image' ? (
                  <div className="p-4 flex justify-center">
                    <img
                      src={previewAttachment.url}
                      alt={previewAttachment.name}
                      referrerPolicy="no-referrer"
                      className="max-h-[540px] w-auto rounded-lg object-contain"
                    />
                  </div>
                ) : (
                  <iframe
                    src={previewAttachment.url}
                    title={previewAttachment.name}
                    className="w-full h-[560px] border-0 bg-white"
                  />
                )}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
