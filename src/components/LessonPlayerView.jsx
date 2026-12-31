import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookmarkCheck,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  FileVideo,
  HardDrive,
  History,
  Image as ImageIcon,
  Link2,
  Maximize2,
  Minus,
  Pause,
  PictureInPicture2,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { formatFileSize, formatSeconds, pickText, t } from '../i18n.js';
import { loadToken, loadVideoCache, saveVideoCache } from '../utils/storage.js';
import { apiFetch } from '../utils/api.js';
import {
  isSameOriginAsset,
  parseTimeInput,
  resolveAttachmentDownloadUrl,
  resolveVideoSource,
} from '../utils/videoUrl.js';
import {
  cacheVideoInBrowser,
  getCachedVideoBlobUrl,
  isBrowserVideoCacheSupported,
  isVideoCachedInBrowser,
  removeCachedVideoFromBrowser,
} from '../utils/videoCache.js';
import { loadYouTubeIframeApi } from '../utils/youtubeApi.js';

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

function pickBestResumeSeconds(entry, progress) {
  const localSec = Number(entry?.currentTime);
  const localValid = Number.isFinite(localSec) && localSec > 0;
  const serverSec = Number(progress?.lastSeconds);
  const serverValid = Number.isFinite(serverSec) && serverSec > 0;
  if (localValid && serverValid) {
    const localTs = entry?.updatedAt ? new Date(entry.updatedAt).getTime() : 0;
    const serverTs = progress?.lastWatchedAt ? new Date(progress.lastWatchedAt).getTime() : 0;
    return localTs >= serverTs ? localSec : serverSec;
  }
  if (localValid) return localSec;
  if (serverValid) return serverSec;
  return 0;
}

function localized(lang, ar, en, es) {
  if (lang === 'en') return en;
  if (lang === 'es') return es;
  return ar;
}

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
  const ytWrapperRef = useRef(null);
  const ytPlayerRef = useRef(null);
  const ytPollRef = useRef(null);
  const lastServerSyncRef = useRef(0);
  const resumeTargetRef = useRef(0);
  const latestPosRef = useRef(0);
  const latestMaxRef = useRef(0);
  const latestDurRef = useRef(lesson.durationSeconds || 45);
  const latestRateRef = useRef(1);
  const lessonIdRef = useRef(lesson.id);

  const cachedInit = loadVideoCache(lesson.id);
  const initialStartSeconds = pickBestResumeSeconds(cachedInit, initialProgress);
  const initialDur = Math.max(
    1,
    cachedInit?.duration || initialProgress?.durationSeconds || lesson.durationSeconds || 45
  );
  const initialMax = Math.max(
    cachedInit?.maxReached || 0,
    initialProgress?.maxSeconds || 0,
    initialStartSeconds
  );

  const [isPlaying, setIsPlaying] = useState(false);
  const [embedTimerRunning, setEmbedTimerRunning] = useState(false);
  const [currentTime, setCurrentTime] = useState(initialStartSeconds);
  const [duration, setDuration] = useState(initialDur);
  const [maxReached, setMaxReached] = useState(initialMax);
  const [playbackRate, setPlaybackRate] = useState(cachedInit?.playbackRate || 1);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [videoError, setVideoError] = useState(false);
  const [pickedLocalBlobUrl, setPickedLocalBlobUrl] = useState(null);
  const [cachedBlobUrl, setCachedBlobUrl] = useState(null);
  const [browserCachedInfo, setBrowserCachedInfo] = useState({ cached: false, sizeBytes: 0 });
  const [cachingProgress, setCachingProgress] = useState(null);
  const [cacheMessage, setCacheMessage] = useState('');
  const [savedNotice, setSavedNotice] = useState(initialStartSeconds);
  const [resumeBannerSec, setResumeBannerSec] = useState(initialStartSeconds > 2 ? initialStartSeconds : 0);
  const [serverCompleted, setServerCompleted] = useState(
    Boolean(initialProgress?.completed || alreadyPassedQuiz)
  );
  const [syncingMark, setSyncingMark] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState(null);
  const [bookmarkInput, setBookmarkInput] = useState(formatSeconds(initialStartSeconds));
  const [bookmarkSavedMsg, setBookmarkSavedMsg] = useState('');
  const [ytApiReady, setYtApiReady] = useState(false);
  const [ytApiFailed, setYtApiFailed] = useState(false);
  const [ytStateLabel, setYtStateLabel] = useState('idle');
  const [copiedLink, setCopiedLink] = useState(false);

  const resolvedVideo = useMemo(
    () => resolveVideoSource(lesson.videoUrl, initialStartSeconds),
    // Freeze startSeconds per lesson so iframe URL doesn't churn every second
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lesson.id, lesson.videoUrl]
  );

  const isYouTube = resolvedVideo.provider === 'youtube' && !pickedLocalBlobUrl;
  const isDrive = resolvedVideo.provider === 'gdrive' && !pickedLocalBlobUrl;
  const isEmbedMode = resolvedVideo.kind === 'embed' && !pickedLocalBlobUrl;
  const activeVideoSrc = pickedLocalBlobUrl || cachedBlobUrl || resolvedVideo.src;
  const canCacheInBrowser =
    !isEmbedMode &&
    !pickedLocalBlobUrl &&
    Boolean(resolvedVideo.src) &&
    isBrowserVideoCacheSupported();

  // Keep refs synchronized for exit flush handlers
  useEffect(() => {
    lessonIdRef.current = lesson.id;
  }, [lesson.id]);

  useEffect(() => {
    latestPosRef.current = currentTime;
  }, [currentTime]);

  useEffect(() => {
    latestMaxRef.current = maxReached;
  }, [maxReached]);

  useEffect(() => {
    latestDurRef.current = duration;
  }, [duration]);

  useEffect(() => {
    latestRateRef.current = playbackRate;
  }, [playbackRate]);

  const watchedPercent = serverCompleted
    ? 100
    : Math.min(
        100,
        Math.max(initialProgress?.percent || 0, Math.round((maxReached / Math.max(1, duration)) * 100))
      );
  const quizUnlocked =
    serverCompleted || alreadyPassedQuiz || watchedPercent >= lesson.watchThresholdPercent;

  // Revoke blob URLs on unmount/change
  useEffect(() => {
    return () => {
      if (pickedLocalBlobUrl) URL.revokeObjectURL(pickedLocalBlobUrl);
    };
  }, [pickedLocalBlobUrl]);

  useEffect(() => {
    return () => {
      if (cachedBlobUrl) URL.revokeObjectURL(cachedBlobUrl);
    };
  }, [cachedBlobUrl]);

  // Reset state cleanly when switching lessons
  useEffect(() => {
    const entry = loadVideoCache(lesson.id);
    const startSec = pickBestResumeSeconds(entry, initialProgress);
    const nextDur = Math.max(
      1,
      entry?.duration || initialProgress?.durationSeconds || lesson.durationSeconds || 45
    );
    const nextMax = Math.max(entry?.maxReached || 0, initialProgress?.maxSeconds || 0, startSec);

    resumeTargetRef.current = startSec;
    latestPosRef.current = startSec;
    latestMaxRef.current = nextMax;
    latestDurRef.current = nextDur;
    latestRateRef.current = entry?.playbackRate || 1;

    setCurrentTime(startSec);
    setDuration(nextDur);
    setMaxReached(nextMax);
    setPlaybackRate(entry?.playbackRate || 1);
    setSavedNotice(startSec);
    setResumeBannerSec(startSec > 2 ? startSec : 0);
    setBookmarkInput(formatSeconds(startSec));
    setBookmarkSavedMsg('');
    setServerCompleted(Boolean(initialProgress?.completed || alreadyPassedQuiz));
    setVideoError(false);
    setIsPlaying(false);
    setPreviewAttachment(null);
    setCacheMessage('');
    setCachingProgress(null);
    setYtApiReady(false);
    setYtApiFailed(false);
    setYtStateLabel('idle');
    // For Drive/opaque embeds start paused until learner watches inside Drive; fallback YT timer starts paused until toggled
    setEmbedTimerRunning(false);
    setPickedLocalBlobUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setCachedBlobUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson.id]);

  // Check if direct video bytes are already saved in the browser Cache API
  useEffect(() => {
    if (isEmbedMode || !resolvedVideo.src) {
      setBrowserCachedInfo({ cached: false, sizeBytes: 0 });
      return;
    }
    let cancelled = false;
    (async () => {
      const info = await isVideoCachedInBrowser(resolvedVideo.src);
      if (cancelled) return;
      setBrowserCachedInfo(info);
      if (info.cached) {
        const blobUrl = await getCachedVideoBlobUrl(resolvedVideo.src);
        if (cancelled) {
          if (blobUrl) URL.revokeObjectURL(blobUrl);
          return;
        }
        if (blobUrl) {
          setCachedBlobUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return blobUrl;
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isEmbedMode, resolvedVideo.src, lesson.id]);

  const persistLocalPosition = useCallback(
    (timeSec, durSec, maxSec, rate) => {
      const safeTime = Math.max(0, Number(timeSec) || 0);
      const safeDur = Math.max(1, Number(durSec) || 1);
      const safeMax = Math.max(safeTime, Number(maxSec) || 0);
      const entry = {
        currentTime: safeTime,
        duration: safeDur,
        maxReached: Math.min(safeDur, safeMax),
        playbackRate: rate || 1,
        provider: resolvedVideo.provider,
        updatedAt: new Date().toISOString(),
      };
      latestPosRef.current = safeTime;
      latestDurRef.current = safeDur;
      latestMaxRef.current = Math.min(safeDur, safeMax);
      latestRateRef.current = rate || 1;
      saveVideoCache(lesson.id, entry);
      onLocalCacheUpdated(lesson.id, entry);
      setSavedNotice(safeTime);
    },
    [lesson.id, onLocalCacheUpdated, resolvedVideo.provider]
  );

  const syncServerProgress = useCallback(
    async (timeSec, maxSec, durSec, { force = false, markComplete = false, resetPosition = false } = {}) => {
      const now = Date.now();
      if (!force && !markComplete && !resetPosition && now - lastServerSyncRef.current < 5000) return;
      lastServerSyncRef.current = now;
      try {
        const res = await apiFetch('/api/progress/video', {
          method: 'POST',
          body: JSON.stringify({
            lessonId: lesson.id,
            currentSeconds: Math.max(0, Number(timeSec) || 0),
            maxSeconds: Math.max(0, Number(maxSec) || 0),
            durationSeconds: Math.max(1, Number(durSec) || 1),
            markComplete,
            resetPosition,
          }),
        });
        if (res?.progress?.completed) setServerCompleted(true);
        if (res?.progress) onProgressUpdated(res.progress);
      } catch {
        // Local cache remains intact when offline
      }
    },
    [lesson.id, onProgressUpdated]
  );

  // Flush exact current position on tab close, visibility change, pagehide, or unmount
  const flushCurrentPositionNow = useCallback(() => {
    let livePos = latestPosRef.current;
    let liveDur = latestDurRef.current;

    if (ytPlayerRef.current && typeof ytPlayerRef.current.getCurrentTime === 'function') {
      try {
        const tVal = Number(ytPlayerRef.current.getCurrentTime());
        const dVal = Number(ytPlayerRef.current.getDuration());
        if (Number.isFinite(tVal) && tVal >= 0) livePos = tVal;
        if (Number.isFinite(dVal) && dVal > 1) liveDur = dVal;
      } catch {
        // Player may already be tearing down
      }
    } else if (videoRef.current && videoRef.current.readyState >= 1) {
      const tVal = Number(videoRef.current.currentTime);
      const dVal = Number(videoRef.current.duration);
      if (Number.isFinite(tVal) && tVal >= 0) livePos = tVal;
      if (Number.isFinite(dVal) && dVal > 1) liveDur = dVal;
    }

    const safeMax = Math.max(latestMaxRef.current, livePos);
    const id = lessonIdRef.current;
    const entry = {
      currentTime: livePos,
      duration: Math.max(1, liveDur),
      maxReached: Math.min(Math.max(1, liveDur), safeMax),
      playbackRate: latestRateRef.current || 1,
      provider: resolvedVideo.provider,
      updatedAt: new Date().toISOString(),
    };
    saveVideoCache(id, entry);

    const token = loadToken();
    if (token && livePos > 0) {
      try {
        fetch('/api/progress/video', {
          method: 'POST',
          keepalive: true,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            lessonId: id,
            currentSeconds: livePos,
            maxSeconds: Math.min(Math.max(1, liveDur), safeMax),
            durationSeconds: Math.max(1, liveDur),
          }),
        }).catch(() => {
          // Ignore network errors during unload
        });
      } catch {
        // Ignore keepalive errors
      }
    }
  }, [resolvedVideo.provider]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushCurrentPositionNow();
    };
    const onPageHide = () => flushCurrentPositionNow();

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onPageHide);
    return () => {
      flushCurrentPositionNow();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onPageHide);
    };
  }, [flushCurrentPositionNow]);

  // Real YouTube IFrame Player API tracking & exact minute resume
  useEffect(() => {
    if (!isYouTube || !resolvedVideo.videoId) return undefined;
    let disposed = false;

    const clearPoll = () => {
      if (ytPollRef.current) {
        window.clearInterval(ytPollRef.current);
        ytPollRef.current = null;
      }
    };

    const startPoll = (player) => {
      clearPoll();
      ytPollRef.current = window.setInterval(() => {
        if (disposed || !player) return;
        try {
          const curr = Number(player.getCurrentTime?.() || 0);
          const dur = Number(player.getDuration?.() || 0);
          if (!Number.isFinite(curr) || curr < 0) return;
          const nextDur = Number.isFinite(dur) && dur > 1 ? dur : latestDurRef.current;
          const nextMax = Math.max(latestMaxRef.current, curr);
          setCurrentTime(curr);
          setDuration(nextDur);
          setMaxReached(nextMax);
          setBookmarkInput(formatSeconds(curr));
          persistLocalPosition(curr, nextDur, nextMax, latestRateRef.current);
          void syncServerProgress(curr, nextMax, nextDur, {
            markComplete: nextDur > 5 && curr >= nextDur - 2,
          });
        } catch {
          // Ignore transient player state reads
        }
      }, 1000);
    };

    (async () => {
      try {
        const YT = await loadYouTubeIframeApi();
        if (disposed || !ytWrapperRef.current) return;

        ytWrapperRef.current.innerHTML = '';
        const hostEl = document.createElement('div');
        hostEl.className = 'w-full h-full';
        ytWrapperRef.current.appendChild(hostEl);

        const startInt = Math.max(0, Math.floor(resumeTargetRef.current || 0));
        const player = new YT.Player(hostEl, {
          host: 'https://www.youtube-nocookie.com',
          videoId: resolvedVideo.videoId,
          width: '100%',
          height: '100%',
          playerVars: {
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            enablejsapi: 1,
            origin: window.location.origin,
            ...(startInt > 2 ? { start: startInt } : {}),
          },
          events: {
            onReady: (ev) => {
              if (disposed) return;
              setYtApiReady(true);
              setYtApiFailed(false);
              try {
                const realDur = Number(ev.target.getDuration?.() || 0);
                if (Number.isFinite(realDur) && realDur > 1) {
                  setDuration(realDur);
                  latestDurRef.current = realDur;
                }
                const target = resumeTargetRef.current;
                if (target > 2 && (!realDur || target < realDur - 2)) {
                  ev.target.seekTo(target, true);
                  setCurrentTime(target);
                  setSavedNotice(target);
                  setResumeBannerSec(target);
                }
              } catch {
                // Ignore seek timing issue
              }
            },
            onStateChange: (ev) => {
              if (disposed) return;
              const state = ev.data;
              if (state === YT.PlayerState.PLAYING) {
                setIsPlaying(true);
                setYtStateLabel('playing');
                startPoll(ev.target);
              } else if (state === YT.PlayerState.PAUSED) {
                setIsPlaying(false);
                setYtStateLabel('paused');
                clearPoll();
                try {
                  const curr = Number(ev.target.getCurrentTime?.() || latestPosRef.current);
                  const realDur = Number(ev.target.getDuration?.() || latestDurRef.current);
                  const nextDur = realDur > 1 ? realDur : latestDurRef.current;
                  const nextMax = Math.max(latestMaxRef.current, curr);
                  setCurrentTime(curr);
                  setDuration(nextDur);
                  setMaxReached(nextMax);
                  setBookmarkInput(formatSeconds(curr));
                  persistLocalPosition(curr, nextDur, nextMax, latestRateRef.current);
                  void syncServerProgress(curr, nextMax, nextDur, { force: true });
                } catch {
                  // Ignore
                }
              } else if (state === YT.PlayerState.ENDED) {
                setIsPlaying(false);
                setYtStateLabel('ended');
                clearPoll();
                const realDur = Number(ev.target.getDuration?.() || latestDurRef.current);
                const nextDur = realDur > 1 ? realDur : latestDurRef.current;
                setCurrentTime(nextDur);
                setMaxReached(nextDur);
                setDuration(nextDur);
                persistLocalPosition(nextDur, nextDur, nextDur, latestRateRef.current);
                void syncServerProgress(nextDur, nextDur, nextDur, {
                  force: true,
                  markComplete: true,
                });
              } else if (state === YT.PlayerState.BUFFERING) {
                setYtStateLabel('buffering');
              }
            },
            onError: () => {
              if (!disposed) setYtApiFailed(true);
            },
          },
        });

        ytPlayerRef.current = player;
      } catch {
        if (!disposed) setYtApiFailed(true);
      }
    })();

    return () => {
      disposed = true;
      clearPoll();
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy?.();
        } catch {
          // Ignore destroy errors
        }
        ytPlayerRef.current = null;
      }
    };
  }, [isYouTube, resolvedVideo.videoId, lesson.id, persistLocalPosition, syncServerProgress]);

  // Manual fallback watching timer for Google Drive / Vimeo / blocked YouTube API embeds
  useEffect(() => {
    const usesManualTimer = isEmbedMode && (!isYouTube || ytApiFailed);
    if (!usesManualTimer || !embedTimerRunning || serverCompleted) return;
    const interval = window.setInterval(() => {
      const next = Math.min(latestDurRef.current, latestPosRef.current + 1);
      const nextMax = Math.max(latestMaxRef.current, next);
      setCurrentTime(next);
      setMaxReached(nextMax);
      setBookmarkInput(formatSeconds(next));
      persistLocalPosition(next, latestDurRef.current, nextMax, latestRateRef.current);
      void syncServerProgress(next, nextMax, latestDurRef.current, {
        markComplete: next >= latestDurRef.current,
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isEmbedMode, isYouTube, ytApiFailed, embedTimerRunning, serverCompleted, persistLocalPosition, syncServerProgress]);

  const handleLoadedMetadata = () => {
    const el = videoRef.current;
    if (!el) return;
    const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
    setDuration(dur);
    latestDurRef.current = dur;
    el.playbackRate = playbackRate;
    const resumeAt = resumeTargetRef.current;
    if (resumeAt > 1 && resumeAt < dur - 1.5) {
      el.currentTime = resumeAt;
      setCurrentTime(resumeAt);
      setSavedNotice(resumeAt);
      setResumeBannerSec(resumeAt);
    }
    setVideoError(false);
  };

  const handleTimeUpdate = () => {
    const el = videoRef.current;
    if (!el) return;
    const curr = el.currentTime;
    const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
    const nextMax = Math.max(latestMaxRef.current, curr);
    setCurrentTime(curr);
    setDuration(dur);
    setMaxReached(nextMax);
    setBookmarkInput(formatSeconds(curr));
    persistLocalPosition(curr, dur, nextMax, playbackRate);
    void syncServerProgress(curr, nextMax, dur);
  };

  const handlePause = () => {
    setIsPlaying(false);
    const el = videoRef.current;
    if (!el) return;
    const curr = el.currentTime;
    const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
    const nextMax = Math.max(latestMaxRef.current, curr);
    persistLocalPosition(curr, dur, nextMax, playbackRate);
    void syncServerProgress(curr, nextMax, dur, { force: true });
  };

  const handleEnded = () => {
    setIsPlaying(false);
    setMaxReached(duration);
    setCurrentTime(duration);
    persistLocalPosition(duration, duration, duration, playbackRate);
    void syncServerProgress(duration, duration, duration, { force: true, markComplete: true });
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
    const nextMax = Math.max(latestMaxRef.current, target);
    setCurrentTime(target);
    setMaxReached(nextMax);
    setBookmarkInput(formatSeconds(target));
    persistLocalPosition(target, duration, nextMax, playbackRate);
    void syncServerProgress(target, nextMax, duration, { force: true });
  };

  const handleSeekSlider = (val) => {
    const el = videoRef.current;
    if (!el) return;
    el.currentTime = val;
    const nextMax = Math.max(latestMaxRef.current, val);
    setCurrentTime(val);
    setMaxReached(nextMax);
    setBookmarkInput(formatSeconds(val));
    persistLocalPosition(val, duration, nextMax, playbackRate);
  };

  const handleRestartFromBeginning = async () => {
    resumeTargetRef.current = 0;
    setCurrentTime(0);
    setResumeBannerSec(0);
    setBookmarkInput('00:00');
    if (ytPlayerRef.current && typeof ytPlayerRef.current.seekTo === 'function') {
      try {
        ytPlayerRef.current.seekTo(0, true);
      } catch {
        // Ignore
      }
    } else if (videoRef.current) {
      videoRef.current.currentTime = 0;
    }
    persistLocalPosition(0, duration, maxReached, playbackRate);
    await syncServerProgress(0, maxReached, duration, { force: true, resetPosition: true });
  };

  const applyManualBookmark = async (targetSec) => {
    const safeSec = Math.max(0, Math.min(Math.max(duration, targetSec), Math.floor(targetSec)));
    const nextDur = Math.max(duration, safeSec);
    const nextMax = Math.max(latestMaxRef.current, safeSec);
    resumeTargetRef.current = safeSec;
    setDuration(nextDur);
    setCurrentTime(safeSec);
    setMaxReached(nextMax);
    setResumeBannerSec(safeSec > 2 ? safeSec : 0);
    setBookmarkInput(formatSeconds(safeSec));
    if (ytPlayerRef.current && typeof ytPlayerRef.current.seekTo === 'function') {
      try {
        ytPlayerRef.current.seekTo(safeSec, true);
      } catch {
        // Ignore
      }
    }
    persistLocalPosition(safeSec, nextDur, nextMax, playbackRate);
    await syncServerProgress(safeSec, nextMax, nextDur, { force: true });
    setBookmarkSavedMsg(
      localized(
        lang,
        `تم حفظ الموضع عند ${formatSeconds(safeSec)}`,
        `Saved at ${formatSeconds(safeSec)}`,
        `Guardado en ${formatSeconds(safeSec)}`
      )
    );
    window.setTimeout(() => setBookmarkSavedMsg(''), 3000);
  };

  const handleBookmarkFormSubmit = (e) => {
    e.preventDefault();
    const parsed = parseTimeInput(bookmarkInput);
    if (parsed === null) {
      setBookmarkSavedMsg(
        localized(
          lang,
          'أدخل الوقت بصيغة دقيقة:ثانية مثل 06:00',
          'Enter time as MM:SS, e.g. 06:00',
          'Usa el formato MM:SS, ej. 06:00'
        )
      );
      return;
    }
    void applyManualBookmark(parsed);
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

  const handleCacheInBrowser = async () => {
    if (!resolvedVideo.src || cachingProgress !== null) return;
    setCacheMessage('');
    setCachingProgress(1);
    const result = await cacheVideoInBrowser(resolvedVideo.src, (pct) => {
      setCachingProgress(pct);
    });
    setCachingProgress(null);

    if (result.ok) {
      setBrowserCachedInfo({ cached: true, sizeBytes: result.sizeBytes || 0 });
      if (result.blobUrl) {
        const resumeAt = videoRef.current?.currentTime ?? currentTime;
        resumeTargetRef.current = resumeAt;
        setCachedBlobUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return result.blobUrl;
        });
      }
      setCacheMessage(
        localized(
          lang,
          'تم حفظ الفيديو داخل المتصفح — سيُفتح مباشرة دون إعادة تحميل عند عودتك.',
          'Video saved in browser — it will load instantly on return.',
          'Video guardado en el navegador.'
        )
      );
    } else if (result.reason === 'quota') {
      setCacheMessage(
        localized(
          lang,
          'المساحة المتاحة في المتصفح غير كافية لحفظ الفيديو.',
          'Browser storage quota exceeded.',
          'Espacio insuficiente en el navegador.'
        )
      );
    } else {
      setCacheMessage(
        localized(
          lang,
          'تعذّر حفظ هذا الرابط داخل ذاكرة المتصفح بسبب قيود المصدر؛ يمكنك تنزيله مباشرة أو حفظ الدقيقة.',
          'Source restricts browser caching; you can still download it directly or save your timestamp.',
          'No se pudo almacenar este enlace; puedes descargarlo directamente.'
        )
      );
    }
  };

  const handleRemoveCachedVideo = async () => {
    await removeCachedVideoFromBrowser(resolvedVideo.src);
    setBrowserCachedInfo({ cached: false, sizeBytes: 0 });
    const resumeAt = videoRef.current?.currentTime ?? currentTime;
    resumeTargetRef.current = resumeAt;
    setCachedBlobUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setCacheMessage(
      localized(
        lang,
        'تم حذف نسخة الفيديو المحفوظة من المتصفح (الدقيقة المحفوظة ما زالت موجودة).',
        'Removed cached video copy (saved timestamp kept).',
        'Copia local eliminada (se mantiene el minuto guardado).'
      )
    );
  };

  const handleDownloadVideo = () => {
    const filename = `lecture-${lesson.lectureNumber}.mp4`;
    if (pickedLocalBlobUrl || cachedBlobUrl) {
      const link = document.createElement('a');
      link.href = pickedLocalBlobUrl || cachedBlobUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      return;
    }

    const dlUrl = resolvedVideo.downloadUrl || resolvedVideo.src;
    if (!dlUrl) return;
    const link = document.createElement('a');
    link.href = dlUrl;
    if (isSameOriginAsset(dlUrl)) {
      link.download = filename;
    } else {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handlePickLocalVideo = (file) => {
    if (!file) return;
    setPickedLocalBlobUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
    setVideoError(false);
  };

  const handleMarkWatched = async () => {
    setSyncingMark(true);
    setMaxReached(duration);
    setCurrentTime(duration);
    persistLocalPosition(duration, duration, duration, playbackRate);
    await syncServerProgress(duration, duration, duration, { force: true, markComplete: true });
    setSyncingMark(false);
  };

  const attachments = Array.isArray(lesson.attachments) ? lesson.attachments : [];
  const BackIcon = direction === 'rtl' ? ArrowRight : ArrowLeft;
  const allowDownload = lesson.downloadable !== false;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => {
            flushCurrentPositionNow();
            onBack();
          }}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-400 transition-colors cursor-pointer"
        >
          <BackIcon className="w-4 h-4" />
          {t(lang, 'backToRoadmap')}
        </button>

        <div className="flex flex-wrap items-center gap-3">
          {category && (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {pickText(category.title, lang)} · {t(lang, 'lessonLabel')} {lesson.lectureNumber}
              {resolvedVideo.label ? ` · ${resolvedVideo.label}` : ''}
            </span>
          )}
          <button
            type="button"
            onClick={async () => {
              const link = `${window.location.origin}/?lesson=${encodeURIComponent(lesson.id)}`;
              try {
                if (navigator.clipboard && window.isSecureContext) {
                  await navigator.clipboard.writeText(link);
                } else {
                  const ta = document.createElement('textarea');
                  ta.value = link;
                  ta.style.position = 'fixed';
                  ta.style.opacity = '0';
                  document.body.appendChild(ta);
                  ta.select();
                  document.execCommand('copy');
                  ta.remove();
                }
                setCopiedLink(true);
                window.setTimeout(() => setCopiedLink(false), 2200);
              } catch {
                // Ignore clipboard denial
              }
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5 text-teal-600" /> : <Link2 className="w-3.5 h-3.5" />}
            <span>
              {copiedLink
                ? localized(lang, 'تم نسخ الرابط', 'Link copied', 'Enlace copiado')
                : localized(lang, 'مشاركة الرابط', 'Share link', 'Compartir')}
            </span>
          </button>
        </div>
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
      <div className="max-w-4xl mx-auto space-y-5">
        {/* Saved Resume Strip */}
        {resumeBannerSec > 2 && (
          <div className="rounded-xl border border-teal-200 dark:border-teal-900/80 bg-teal-50/80 dark:bg-teal-950/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
            <div className="inline-flex items-center gap-2 text-teal-900 dark:text-teal-200">
              <History className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
              <span>
                {isDrive
                  ? localized(
                      lang,
                      `آخر دقيقة محفوظة لك: ${formatSeconds(resumeBannerSec)} — اسحب مؤشر جوجل درايف إليها لمتابعة الشرح.`,
                      `Last saved spot: ${formatSeconds(resumeBannerSec)} — scrub the Drive player to continue.`,
                      `Último minuto guardado: ${formatSeconds(resumeBannerSec)}.`
                    )
                  : localized(
                      lang,
                      `تم استكمال الفيديو من الدقيقة ${formatSeconds(resumeBannerSec)} تلقائياً.`,
                      `Resumed automatically at ${formatSeconds(resumeBannerSec)}.`,
                      `Reanudado automáticamente en ${formatSeconds(resumeBannerSec)}.`
                    )}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleRestartFromBeginning()}
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-teal-300 dark:border-teal-800 text-teal-800 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/40 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              {localized(lang, 'ابدأ من البداية', 'Start from beginning', 'Desde el inicio')}
            </button>
          </div>
        )}

        {isEmbedMode ? (
          <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950 shadow-sm">
            <div className="aspect-video bg-black">
              {isYouTube && !ytApiFailed ? (
                <div ref={ytWrapperRef} className="w-full h-full" />
              ) : (
                <iframe
                  src={resolvedVideo.src}
                  title={pickText(lesson.title, lang)}
                  className="w-full h-full border-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                  allowFullScreen
                />
              )}
            </div>

            <div className="bg-slate-900 text-slate-100 px-4 py-3.5 space-y-3 border-t border-slate-800 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums text-slate-200" dir="ltr">
                  {isYouTube && ytApiReady && !ytApiFailed ? (
                    <span className="text-teal-400">
                      {ytStateLabel === 'playing'
                        ? localized(lang, 'يعمل الآن', 'Playing', 'Reproduciendo')
                        : ytStateLabel === 'paused'
                          ? localized(lang, 'متوقف مؤقتاً', 'Paused', 'Pausado')
                          : ytStateLabel === 'ended'
                            ? localized(lang, 'مكتمل', 'Ended', 'Finalizado')
                            : localized(lang, 'جاهز للاستكمال', 'Ready', 'Listo')}
                    </span>
                  ) : (
                    <span>
                      {embedTimerRunning ? t(lang, 'embedTimerActive') : t(lang, 'embedTimerPaused')}
                    </span>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>
                    {formatSeconds(currentTime)} / {formatSeconds(duration)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {(!isYouTube || ytApiFailed) && (
                    <button
                      type="button"
                      onClick={() => setEmbedTimerRunning((r) => !r)}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-medium cursor-pointer"
                    >
                      {embedTimerRunning ? t(lang, 'pauseTimer') : t(lang, 'startTimer')}
                    </button>
                  )}

                  {allowDownload && resolvedVideo.canDirectDownload && resolvedVideo.downloadUrl && (
                    <button
                      type="button"
                      onClick={handleDownloadVideo}
                      className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>
                        {isDrive
                          ? localized(lang, 'تنزيل الفيديو من درايف', 'Download from Drive', 'Descargar de Drive')
                          : t(lang, 'downloadVideo')}
                      </span>
                    </button>
                  )}

                  {resolvedVideo.originalUrl && (
                    <a
                      href={resolvedVideo.originalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>
                        {isYouTube
                          ? localized(lang, 'فتح في يوتيوب', 'Open on YouTube', 'Abrir en YouTube')
                          : isDrive
                            ? localized(lang, 'فتح في درايف', 'Open on Drive', 'Abrir en Drive')
                            : localized(lang, 'فتح المصدر', 'Open source', 'Abrir enlace')}
                      </span>
                    </a>
                  )}
                </div>
              </div>

              {/* Manual MM:SS bookmark bar (especially essential for Google Drive, also handy for YouTube) */}
              <div className="pt-2.5 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <form onSubmit={handleBookmarkFormSubmit} className="flex flex-wrap items-center gap-2">
                  <span className="text-slate-300 inline-flex items-center gap-1.5">
                    <BookmarkCheck className="w-3.5 h-3.5 text-teal-400" />
                    {isDrive
                      ? localized(
                          lang,
                          'احفظ الدقيقة التي وصلت إليها:',
                          'Save current Drive minute:',
                          'Guardar minuto actual:'
                        )
                      : localized(
                          lang,
                          'انتقل / احفظ دقيقة محددة:',
                          'Jump / save minute:',
                          'Ir / guardar minuto:'
                        )}
                  </span>

                  <div className="inline-flex items-center gap-1" dir="ltr">
                    <button
                      type="button"
                      onClick={() => void applyManualBookmark(Math.max(0, currentTime - 60))}
                      title="-1 min"
                      className="w-7 h-7 inline-flex items-center justify-center rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="text"
                      value={bookmarkInput}
                      onChange={(e) => setBookmarkInput(e.target.value)}
                      placeholder="06:00"
                      dir="ltr"
                      aria-label="Timestamp MM:SS"
                      className="w-20 h-7 px-2 rounded-md bg-slate-800 border border-slate-700 text-slate-100 text-center font-mono text-xs tabular-nums focus:outline-none focus:border-teal-500"
                    />
                    <button
                      type="button"
                      onClick={() => void applyManualBookmark(currentTime + 60)}
                      title="+1 min"
                      className="w-7 h-7 inline-flex items-center justify-center rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    type="submit"
                    className="h-7 px-2.5 rounded-md bg-teal-600 hover:bg-teal-500 text-white font-semibold text-xs cursor-pointer"
                  >
                    {localized(lang, 'حفظ الدقيقة', 'Save time', 'Guardar')}
                  </button>

                  {bookmarkSavedMsg && (
                    <span className="text-teal-400 font-medium">{bookmarkSavedMsg}</span>
                  )}
                </form>

                <span className="font-mono text-teal-400 tabular-nums">
                  {t(lang, 'videoSavedBrowser')}: {formatSeconds(savedNotice)}
                </span>
              </div>

              {isDrive && (
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {localized(
                    lang,
                    'ملاحظة: متصفحات الويب لا تستطيع قراءة الثانية تلقائياً من داخل مشغّل Google Drive لحماية الخصوصية، لذا استخدم زر "حفظ الدقيقة" أو المؤقت قبل المغادرة وستبقى محفوظة لك عند العودة.',
                    'Note: Browsers cannot automatically read the exact second inside a Google Drive embed, so click "Save time" before leaving to keep your exact spot.',
                    'Nota: Los navegadores no pueden leer el segundo exacto dentro de Google Drive; usa "Guardar" antes de salir.'
                  )}
                </p>
              )}
              {isYouTube && allowDownload && (
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {localized(
                    lang,
                    'يتم حفظ الدقيقة تلقائياً من يوتيوب عند الإيقاف أو مغادرة الصفحة ويُستأنف من نفس النقطة. يوتيوب لا يسمح بتنزيل الملف مباشرة من المتصفح.',
                    'Your exact YouTube timestamp saves automatically when you pause or leave. YouTube restricts direct MP4 downloads from browsers.',
                    'El minuto exacto de YouTube se guarda automáticamente al pausar o salir.'
                  )}
                </p>
              )}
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
                <div
                  className="flex items-center justify-between text-[11px] font-mono text-slate-400 tabular-nums"
                  dir="ltr"
                >
                  <span>{formatSeconds(currentTime)}</span>
                  <span className="text-teal-400">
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

                  {canCacheInBrowser && !browserCachedInfo.cached && (
                    <button
                      type="button"
                      disabled={cachingProgress !== null}
                      onClick={() => void handleCacheInBrowser()}
                      className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-teal-300 text-xs font-medium cursor-pointer whitespace-nowrap"
                    >
                      <HardDrive className="w-4 h-4" />
                      <span>
                        {cachingProgress !== null
                          ? localized(
                              lang,
                              `جارٍ الحفظ ${cachingProgress}%`,
                              `Saving ${cachingProgress}%`,
                              `Guardando ${cachingProgress}%`
                            )
                          : localized(lang, 'حفظ في المتصفح', 'Keep in browser', 'Guardar en navegador')}
                      </span>
                    </button>
                  )}

                  {canCacheInBrowser && browserCachedInfo.cached && (
                    <button
                      type="button"
                      onClick={() => void handleRemoveCachedVideo()}
                      title={localized(lang, 'إزالة النسخة المحفوظة', 'Remove cached copy', 'Quitar copia local')}
                      className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg bg-teal-950/70 border border-teal-700 text-teal-300 hover:bg-teal-900/60 text-xs font-medium cursor-pointer whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>
                        {localized(lang, 'محفوظ بالمتصفح', 'Saved in browser', 'Guardado')}
                        {browserCachedInfo.sizeBytes > 0 ? ` (${formatFileSize(browserCachedInfo.sizeBytes)})` : ''}
                      </span>
                      <Trash2 className="w-3 h-3 opacity-70" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => localFileInputRef.current?.click()}
                    className="h-9 px-2.5 inline-flex items-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium cursor-pointer"
                  >
                    <FileVideo className="w-4 h-4" />
                    <span className="hidden md:inline">{t(lang, 'chooseLocalVideo')}</span>
                  </button>

                  {allowDownload && activeVideoSrc && (
                    <button
                      type="button"
                      onClick={handleDownloadVideo}
                      className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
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

              {cacheMessage && (
                <p className="text-xs text-teal-300 pt-1 border-t border-slate-800">{cacheMessage}</p>
              )}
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
              onClick={() => {
                flushCurrentPositionNow();
                onGoToQuiz();
              }}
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

        {/* Lesson PDF & Image Attachments (Inline In-Browser Viewer + Reliable Download) */}
        {attachments.length > 0 && (
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {t(lang, 'attachmentsTitle')}
            </h2>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {attachments.map((att) => {
                const dlUrl = resolveAttachmentDownloadUrl(att.url);
                const sameOrigin = isSameOriginAsset(dlUrl);
                return (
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
                        href={dlUrl}
                        download={sameOrigin ? att.name : undefined}
                        target={sameOrigin ? undefined : '_blank'}
                        rel={sameOrigin ? undefined : 'noopener noreferrer'}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" />
                        {t(lang, 'downloadFile')}
                      </a>
                    </div>
                  </div>
                );
              })}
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
