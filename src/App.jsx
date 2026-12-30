import { useCallback, useEffect, useState } from 'react';
import { t } from './i18n.js';
import {
  loadAllVideoCache,
  loadPreferences,
  loadToken,
  removeVideoCache,
  savePreferences,
  saveToken,
} from './utils/storage.js';
import { apiFetch, setUnauthorizedHandler } from './utils/api.js';
import { applyBrandingToDocument, pickBrandingText } from './utils/theme.js';
import {
  clearAllCachedVideosFromBrowser,
  removeCachedVideoFromBrowser,
} from './utils/videoCache.js';
import { Navbar } from './components/Navbar.jsx';
import { AuthView } from './components/AuthView.jsx';
import { RoadmapView } from './components/RoadmapView.jsx';
import { LessonPlayerView } from './components/LessonPlayerView.jsx';
import { QuizView } from './components/QuizView.jsx';
import { ProfileView } from './components/ProfileView.jsx';
import { MonitorView } from './components/MonitorView.jsx';
import { EditorView } from './components/EditorView.jsx';
import { AdminView } from './components/AdminView.jsx';

export default function App() {
  const [prefs, setPrefs] = useState(() => loadPreferences());
  const [user, setUser] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [sessionNotice, setSessionNotice] = useState('');
  const [activePage, setActivePage] = useState('lessons');
  const [activeLessonId, setActiveLessonId] = useState(null);
  const [inQuizMode, setInQuizMode] = useState(false);

  const [categories, setCategories] = useState([]);
  const [lessons, setLessons] = useState([]);
  const [settings, setSettings] = useState(null);
  const [videoProgress, setVideoProgress] = useState([]);
  const [quizAttempts, setQuizAttempts] = useState([]);
  const [unlockMap, setUnlockMap] = useState({});
  const [videoCache, setVideoCache] = useState(() => loadAllVideoCache());

  useEffect(() => {
    const html = document.documentElement;
    html.lang = prefs.language;
    html.dir = prefs.direction;
    html.setAttribute('data-font-size', prefs.fontSize);
    if (prefs.theme === 'dark') {
      html.classList.add('dark');
    } else {
      html.classList.remove('dark');
    }
    savePreferences(prefs);
  }, [prefs]);

  useEffect(() => {
    applyBrandingToDocument(settings, prefs.language);
  }, [settings, prefs.language]);

  useEffect(() => {
    setUnauthorizedHandler((msg) => {
      saveToken(null);
      setUser(null);
      setActiveLessonId(null);
      setInQuizMode(false);
      setSessionNotice(msg || (prefs.language === 'ar' ? 'انتهت صلاحية الجلسة، يرجى إعادة تسجيل الدخول.' : 'Session expired. Please sign in again.'));
    });
    return () => setUnauthorizedHandler(null);
  }, [prefs.language]);

  useEffect(() => {
    let active = true;
    fetch('/api/public/settings')
      .then((r) => r.json())
      .then((data) => {
        if (active && data?.settings) {
          setSettings((prev) => prev || data.settings);
        }
      })
      .catch(() => {
        // Ignore silently
      });
    return () => {
      active = false;
    };
  }, []);

  const updatePrefs = useCallback((patch) => {
    setPrefs((prev) => ({ ...prev, ...patch }));
  }, []);

  const loadCurriculumAndProgress = useCallback(async () => {
    const [currRes, progRes] = await Promise.all([
      apiFetch('/api/curriculum'),
      apiFetch('/api/progress/me'),
    ]);
    setCategories(currRes.categories);
    setLessons(currRes.lessons);
    setSettings(currRes.settings);
    setVideoProgress(progRes.videoProgress);
    setQuizAttempts(progRes.quizAttempts);
    setUnlockMap(progRes.unlockMap);
  }, []);

  useEffect(() => {
    const token = loadToken();
    if (!token) {
      setCheckingAuth(false);
      return;
    }
    apiFetch('/api/auth/me')
      .then(async (res) => {
        setUser(res.user);
        setSettings(res.settings);
        await loadCurriculumAndProgress();
      })
      .catch((err) => {
        // Only clear session token on explicit auth rejection (401/403), keep on offline/restart glitches
        if (err && (err.status === 401 || err.status === 403)) {
          saveToken(null);
          setUser(null);
        }
      })
      .finally(() => {
        setCheckingAuth(false);
      });
  }, [loadCurriculumAndProgress]);

  const handleAuthenticated = async (token, nextUser, persist = true) => {
    saveToken(token, persist);
    setSessionNotice('');
    try {
      await loadCurriculumAndProgress();
      setUser(nextUser);
      setActivePage('lessons');
      setActiveLessonId(null);
      setInQuizMode(false);
    } catch (err) {
      saveToken(null);
      setUser(null);
      throw err;
    }
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore logout network failure
    }
    saveToken(null);
    setUser(null);
    setActiveLessonId(null);
    setInQuizMode(false);
  };

  const handleNavigate = (page) => {
    setActivePage(page);
    setActiveLessonId(null);
    setInQuizMode(false);
  };

  const handleOpenLesson = (lessonId) => {
    setActivePage('lessons');
    setActiveLessonId(lessonId);
    setInQuizMode(false);
    updatePrefs({ lastLessonId: lessonId });
  };

  const handleProgressUpdated = (updated) => {
    setVideoProgress((prev) => {
      const idx = prev.findIndex((p) => p.lessonId === updated.lessonId);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = updated;
        return next;
      }
      return [...prev, updated];
    });
  };

  const handleLocalCacheUpdated = (lessonId, entry) => {
    setVideoCache((prev) => ({ ...prev, [lessonId]: entry }));
  };

  const handleClearVideoCache = (lessonId) => {
    removeVideoCache(lessonId);
    if (!lessonId) {
      setVideoCache({});
      void clearAllCachedVideosFromBrowser();
    } else {
      const targetLesson = lessons.find((l) => l.id === lessonId);
      if (targetLesson?.videoUrl) {
        void removeCachedVideoFromBrowser(targetLesson.videoUrl);
      }
      setVideoCache((prev) => {
        const next = { ...prev };
        delete next[lessonId];
        return next;
      });
    }
  };

  const handleQuizSubmitted = async () => {
    await loadCurriculumAndProgress();
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300">
        <p className="text-sm font-medium">{t(prefs.language, 'loading')}</p>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthView
        lang={prefs.language}
        theme={prefs.theme}
        direction={prefs.direction}
        settings={settings}
        sessionNotice={sessionNotice}
        onChangeLang={(language) =>
          updatePrefs({ language, direction: language === 'ar' ? 'rtl' : 'ltr' })
        }
        onToggleTheme={() =>
          updatePrefs({ theme: prefs.theme === 'dark' ? 'light' : 'dark' })
        }
        onChangeDirection={(direction) => updatePrefs({ direction })}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const brandName =
    prefs.language === 'ar'
      ? settings?.platformNameAr || t(prefs.language, 'brandFull')
      : prefs.language === 'es'
        ? settings?.platformNameEs || t(prefs.language, 'brandFull')
        : settings?.platformNameEn || t(prefs.language, 'brandFull');

  const activeLesson = activeLessonId ? lessons.find((l) => l.id === activeLessonId) : undefined;
  const activeCategory = activeLesson
    ? categories.find((c) => c.id === activeLesson.categoryId)
    : undefined;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Navbar
        lang={prefs.language}
        brandName={brandName}
        logoUrl={settings?.branding?.logoUrl || ''}
        user={user}
        activePage={activePage}
        onNavigate={handleNavigate}
        onLogout={() => void handleLogout()}
      />

      <main className="flex-1">
        {activePage === 'lessons' && activeLesson && inQuizMode && (
          <QuizView
            lang={prefs.language}
            direction={prefs.direction}
            lesson={activeLesson}
            onBackToLesson={() => setInQuizMode(false)}
            onBackToRoadmap={() => {
              setInQuizMode(false);
              setActiveLessonId(null);
            }}
            onSubmitted={handleQuizSubmitted}
          />
        )}

        {activePage === 'lessons' && activeLesson && !inQuizMode && (
          <LessonPlayerView
            lang={prefs.language}
            direction={prefs.direction}
            lesson={activeLesson}
            category={activeCategory}
            initialProgress={videoProgress.find((vp) => vp.lessonId === activeLesson.id)}
            alreadyPassedQuiz={quizAttempts.some(
              (a) => a.lessonId === activeLesson.id && a.passed
            )}
            onBack={() => setActiveLessonId(null)}
            onGoToQuiz={() => setInQuizMode(true)}
            onProgressUpdated={handleProgressUpdated}
            onLocalCacheUpdated={handleLocalCacheUpdated}
          />
        )}

        {activePage === 'lessons' && !activeLesson && (
          <RoadmapView
            lang={prefs.language}
            settings={settings}
            categories={categories}
            lessons={lessons}
            videoProgress={videoProgress}
            quizAttempts={quizAttempts}
            unlockMap={unlockMap}
            videoCache={videoCache}
            lastLessonId={prefs.lastLessonId}
            onOpenLesson={handleOpenLesson}
          />
        )}

        {activePage === 'profile' && (
          <ProfileView
            user={user}
            prefs={prefs}
            lessons={lessons}
            videoProgress={videoProgress}
            quizAttempts={quizAttempts}
            unlockMap={unlockMap}
            videoCache={videoCache}
            onUpdatePrefs={updatePrefs}
            onClearVideoCache={handleClearVideoCache}
            onOpenLesson={handleOpenLesson}
          />
        )}

        {activePage === 'monitor' && (user.role === 'monitor' || user.role === 'admin') && (
          <MonitorView lang={prefs.language} />
        )}

        {activePage === 'editor' && (user.role === 'editor' || user.role === 'admin') && (
          <EditorView
            lang={prefs.language}
            categories={categories}
            lessons={lessons}
            settings={settings}
            onSettingsUpdated={setSettings}
            onCurriculumChanged={loadCurriculumAndProgress}
          />
        )}

        {activePage === 'admin' && user.role === 'admin' && (
          <AdminView
            lang={prefs.language}
            currentUserId={user.id}
            onSettingsUpdated={setSettings}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 py-6 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <span>{brandName}</span>
          <span>
            {pickBrandingText(
              settings?.branding?.footerNote,
              prefs.language,
              t(prefs.language, 'nonProfitNote')
            )}
          </span>
        </div>
      </footer>
    </div>
  );
}
