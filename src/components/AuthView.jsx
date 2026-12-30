import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, KeyRound, Mail, Moon, ShieldCheck, Sun, UserPlus } from 'lucide-react';
import { t } from '../i18n.js';
import { apiFetch } from '../utils/api.js';
import { loadRememberedLogin, saveRememberedLogin } from '../utils/storage.js';
import { DEFAULT_BRANDING, pickBrandingText } from '../utils/theme.js';

function isValidEmailFormat(val) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(val || '').trim());
}

function GoogleIcon() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export function AuthView({
  lang,
  theme,
  direction,
  settings,
  sessionNotice,
  onChangeLang,
  onToggleTheme,
  onChangeDirection,
  onAuthenticated,
}) {
  const remembered = loadRememberedLogin();
  const [mode, setMode] = useState(remembered.mode || 'email');
  const [identifier, setIdentifier] = useState(remembered.identifier || '');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(remembered.rememberMe !== false);
  const [staffName, setStaffName] = useState('');
  const [staffPasscode, setStaffPasscode] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [infoMsg, setInfoMsg] = useState(null);
  const [imgFailed, setImgFailed] = useState(false);

  const [googleConfig, setGoogleConfig] = useState({ enabled: false, clientId: '' });
  const googleBtnRef = useRef(null);

  // Load public platform settings (including whether Google Sign-In Client ID is connected)
  useEffect(() => {
    let active = true;
    fetch('/api/public/settings')
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        setGoogleConfig({
          enabled: Boolean(data?.googleAuthEnabled && data?.googleClientId),
          clientId: String(data?.googleClientId || ''),
        });
      })
      .catch(() => {
        // Ignore silently
      });
    return () => {
      active = false;
    };
  }, []);

  // Dynamically load Google Identity Services when Client ID is configured by Admin
  useEffect(() => {
    if (!googleConfig.enabled || !googleConfig.clientId) return;
    let cancelled = false;

    const renderButton = () => {
      if (cancelled || !window.google?.accounts?.id || !googleBtnRef.current) return;
      try {
        window.google.accounts.id.initialize({
          client_id: googleConfig.clientId,
          callback: async (response) => {
            if (!response?.credential) return;
            setError(null);
            setInfoMsg(null);
            setLoading(true);
            try {
              const res = await apiFetch('/api/auth/google', {
                method: 'POST',
                body: JSON.stringify({ credential: response.credential }),
              });
              saveRememberedLogin({
                mode: 'email',
                identifier: res.user?.email || '',
                rememberMe,
              });
              await onAuthenticated(res.token, res.user, rememberMe);
            } catch (err) {
              setError(
                err instanceof Error
                  ? err.message
                  : lang === 'ar'
                    ? 'تعذّر تسجيل الدخول بحساب جوجل.'
                    : 'Google sign-in failed.'
              );
            } finally {
              setLoading(false);
            }
          },
        });
        googleBtnRef.current.innerHTML = '';
        window.google.accounts.id.renderButton(googleBtnRef.current, {
          theme: theme === 'dark' ? 'filled_black' : 'outline',
          size: 'large',
          width: 340,
          text: 'signin_with',
          locale: lang,
        });
      } catch {
        // Ignore GSI init error if blocked by browser extension
      }
    };

    if (window.google?.accounts?.id) {
      renderButton();
      return;
    }

    const existing = document.querySelector('script[data-google-gsi="true"]');
    if (existing) {
      existing.addEventListener('load', renderButton);
      return () => {
        cancelled = true;
        existing.removeEventListener('load', renderButton);
      };
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.setAttribute('data-google-gsi', 'true');
    script.addEventListener('load', renderButton);
    document.head.appendChild(script);

    return () => {
      cancelled = true;
      script.removeEventListener('load', renderButton);
    };
  }, [googleConfig.enabled, googleConfig.clientId, lang, theme, rememberMe, onAuthenticated]);

  const switchMode = (next) => {
    setMode(next);
    setError(null);
    setInfoMsg(null);
  };

  const handleGoogleNotConfigured = () => {
    setError(null);
    setInfoMsg(
      lang === 'ar'
        ? 'خيار تسجيل الدخول بحساب جوجل جاهز للربط! لتفعيله، يمكن للمدير إضافة Google Client ID من (الإدارة والربط ← إعدادات المنصة).'
        : lang === 'es'
          ? 'El inicio de sesión con Google está listo para vincularse. El administrador puede añadir el Google Client ID en Ajustes.'
          : 'Google Sign-In is ready to connect. An Admin can add the Google Client ID in Admin Settings.'
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);

    if (mode === 'email') {
      const trimmed = identifier.trim();
      if (!trimmed) {
        setError(lang === 'ar' ? 'يرجى إدخال البريد الإلكتروني أو كود الطالب.' : 'Please enter your email or code.');
        return;
      }
      if (trimmed.includes('@') && !isValidEmailFormat(trimmed)) {
        setError(
          lang === 'ar'
            ? 'صيغة البريد الإلكتروني غير صحيحة. مثال: name@gmail.com'
            : 'Invalid email format. Example: name@gmail.com'
        );
        return;
      }
      if (!password) {
        setError(
          lang === 'ar'
            ? 'يرجى إدخال كلمة السر (أو كود الطالب للدخول الأول).'
            : 'Please enter your password or student code.'
        );
        return;
      }
    } else if (mode === 'code') {
      if (!identifier.trim()) {
        setError(lang === 'ar' ? 'يرجى إدخال كود الطالب المعتمد.' : 'Please enter your approved access code.');
        return;
      }
    } else if (mode === 'register') {
      const trimmedEmail = email.trim().toLowerCase();
      if (!isValidEmailFormat(trimmedEmail)) {
        setError(
          lang === 'ar'
            ? 'يرجى إدخال بريد إلكتروني صحيح. مثال: name@gmail.com'
            : 'Please enter a valid email address.'
        );
        return;
      }
      if (!accessCode.trim()) {
        setError(
          lang === 'ar'
            ? 'يجب إدخال كود الطالب المعتمد المربوط ببريدك في شيت الإكسل.'
            : 'Your approved student access code is required.'
        );
        return;
      }
      if (password.length < 6) {
        setError(
          lang === 'ar'
            ? 'كلمة السر يجب ألا تقل عن 6 أحرف أو أرقام.'
            : 'Password must be at least 6 characters.'
        );
        return;
      }
    } else if (mode === 'staff') {
      if (!staffPasscode.trim()) {
        setError(lang === 'ar' ? 'يرجى إدخال كلمة مرور الصلاحية.' : 'Please enter the role password.');
        return;
      }
    }

    setLoading(true);
    try {
      let res;
      if (mode === 'register') {
        res = await apiFetch('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            email: email.trim().toLowerCase(),
            password,
            accessCode: accessCode.trim().toUpperCase(),
          }),
        });
        saveRememberedLogin({
          mode: 'email',
          identifier: email.trim().toLowerCase(),
          rememberMe,
        });
      } else if (mode === 'staff') {
        res = await apiFetch('/api/auth/staff-login', {
          method: 'POST',
          body: JSON.stringify({
            name: staffName.trim(),
            password: staffPasscode,
          }),
        });
      } else {
        res = await apiFetch('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({
            mode,
            identifier: identifier.trim(),
            password,
          }),
        });
        saveRememberedLogin({
          mode,
          identifier: identifier.trim(),
          rememberMe,
        });
      }
      await onAuthenticated(res.token, res.user, rememberMe);
    } catch (err) {
      setError(err instanceof Error ? err.message : lang === 'ar' ? 'تعذّر تسجيل الدخول.' : 'Unable to sign in');
    } finally {
      setLoading(false);
    }
  };

  const tabItems = [
    { id: 'email', icon: Mail, label: lang === 'ar' ? 'بالإيميل' : lang === 'es' ? 'Correo' : 'Email' },
    { id: 'code', icon: KeyRound, label: lang === 'ar' ? 'بالكود' : lang === 'es' ? 'Código' : 'Code' },
    { id: 'register', icon: UserPlus, label: lang === 'ar' ? 'تفعيل طالب' : lang === 'es' ? 'Activar' : 'Activate' },
    { id: 'staff', icon: ShieldCheck, label: lang === 'ar' ? 'إدارة ومراقبة' : lang === 'es' ? 'Equipo' : 'Staff' },
  ];

  const customLogoUrl = settings?.branding?.logoUrl || '';
  const customHeroUrl = settings?.branding?.heroImageUrl || DEFAULT_BRANDING.heroImageUrl;
  useEffect(() => {
    setImgFailed(false);
  }, [customHeroUrl]);
  const displayBrandName =
    lang === 'ar'
      ? settings?.platformNameAr || t(lang, 'brandFull')
      : lang === 'es'
        ? settings?.platformNameEs || t(lang, 'brandFull')
        : settings?.platformNameEn || t(lang, 'brandFull');
  const displayNonProfitNote = pickBrandingText(
    settings?.branding?.nonProfitNote,
    lang,
    t(lang, 'nonProfitNote')
  );
  const displayAuthTitle = pickBrandingText(
    settings?.branding?.authTitle,
    lang,
    t(lang, 'authTitle')
  );
  const displayAuthSubtitle = pickBrandingText(
    settings?.branding?.authSubtitle,
    lang,
    t(lang, 'authSubtitle')
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 flex flex-wrap items-center justify-between gap-4">
        <span className="inline-flex items-center gap-3 font-display text-2xl font-bold tracking-tight text-teal-700 dark:text-teal-400">
          {customLogoUrl && (
            <img
              src={customLogoUrl}
              alt={displayBrandName}
              className="h-10 w-auto max-w-[140px] object-contain rounded"
            />
          )}
          <span>{displayBrandName}</span>
        </span>

        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-0.5">
            {['ar', 'en', 'es'].map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => onChangeLang(code)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  lang === code
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {code === 'ar' ? 'العربية' : code === 'en' ? 'EN' : 'ES'}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => onChangeDirection(direction === 'rtl' ? 'ltr' : 'rtl')}
            className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            {direction.toUpperCase()}
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle dark mode"
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </div>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-sm font-medium text-teal-700 dark:text-teal-400 mb-3">
              {displayNonProfitNote}
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold leading-tight text-slate-900 dark:text-white [text-wrap:balance]">
              {displayAuthTitle}
            </h1>
            <p className="mt-3 text-base leading-relaxed text-slate-600 dark:text-slate-300 max-w-xl">
              {displayAuthSubtitle}
            </p>

            <div className="mt-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 shadow-sm">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 mb-6">
                {tabItems.map((tab) => {
                  const Icon = tab.icon;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => switchMode(tab.id)}
                      className={`flex items-center justify-center gap-1.5 px-2 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        mode === tab.id
                          ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-sm'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                {sessionNotice && !error && (
                  <p className="text-sm text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg px-3.5 py-2.5">
                    {sessionNotice}
                  </p>
                )}
                {mode === 'register' && (
                  <>
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg px-3.5 py-2.5">
                      {lang === 'ar'
                        ? 'يجب أن يكون بريدك الإلكتروني وكودك مسجلَين ومطابقَين في شيت الإكسل المعتمد لفتح المنصة.'
                        : 'Your email and access code must match an approved entry from the uploaded Excel sheet.'}
                    </p>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                        {lang === 'ar' ? 'الاسم الكامل (اختياري إن كان في الشيت)' : t(lang, 'fullName')}
                      </label>
                      <input
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:border-teal-600"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                        {lang === 'ar' ? 'كود الطالب المعتمد (مطلوب)' : t(lang, 'accessCode')}
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        required
                        value={accessCode}
                        onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
                        placeholder="STU-1001"
                        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono text-start focus:border-teal-600"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                        {lang === 'ar' ? 'البريد الإلكتروني المربوط بالكود' : 'Linked Email'}
                      </label>
                      <input
                        type="email"
                        dir="ltr"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@gmail.com"
                        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-start focus:border-teal-600"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                        {lang === 'ar' ? 'كلمة سر جديدة (6 أحرف فأكثر)' : t(lang, 'password')}
                      </label>
                      <div className="relative">
                        <input
                          type={showPass ? 'text' : 'password'}
                          dir="ltr"
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-start focus:border-teal-600"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPass((p) => !p)}
                          className="absolute inset-y-0 end-2 px-2 inline-flex items-center text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 cursor-pointer"
                        >
                          {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  </>
                )}

                {mode === 'code' && (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                        {t(lang, 'accessCode')}
                      </label>
                      <input
                        type="text"
                        required
                        dir="ltr"
                        autoComplete="username"
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value.toUpperCase())}
                        placeholder="STU-1001"
                        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono text-base tracking-wide text-start focus:border-teal-600"
                      />
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {lang === 'ar'
                        ? 'المنصة تتحقق تلقائياً من وجود الكود في شيت الإكسل المعتمد قبل فتح الدروس.'
                        : 'Your code is checked against the approved Excel roster before access is granted.'}
                    </p>
                  </div>
                )}

                {mode === 'email' && (
                  <>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                        {t(lang, 'emailOrCode')}
                      </label>
                      <input
                        type="text"
                        required
                        dir="ltr"
                        autoComplete="username"
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="student@miraj.edu"
                        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-start focus:border-teal-600"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                        {lang === 'ar' ? 'كلمة السر (أو الكود للدخول الأول)' : t(lang, 'password')}
                      </label>
                      <div className="relative">
                        <input
                          type={showPass ? 'text' : 'password'}
                          required
                          dir="ltr"
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-start focus:border-teal-600"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPass((p) => !p)}
                          className="absolute inset-y-0 end-2 px-2 inline-flex items-center text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 cursor-pointer"
                        >
                          {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  </>
                )}

                {mode === 'staff' && (
                  <div className="space-y-4">
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg px-3.5 py-2.5">
                      {lang === 'ar'
                        ? 'دخول الصلاحيات (مراقب الطلاب، معدل المحتوى، المدير العام): أدخل كلمة مرور الصلاحية هنا. يدعم أكثر من 50 جلسة في نفس الوقت.'
                        : 'Shared role login for Student Monitors, Content Editors, and Admins. Supports 50+ simultaneous sessions.'}
                    </p>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                        {lang === 'ar' ? 'اسمك (اختياري لتمييز جلستك في السجل)' : 'Display name (optional)'}
                      </label>
                      <input
                        type="text"
                        value={staffName}
                        onChange={(e) => setStaffName(e.target.value)}
                        placeholder={lang === 'ar' ? 'مثال: مراقب المجموعة أ' : 'e.g. Monitor Team A'}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:border-teal-600"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                        {lang === 'ar' ? 'كلمة مرور الصلاحية' : 'Role password'}
                      </label>
                      <div className="relative">
                        <input
                          key="staff-passcode"
                          name="staffPasscode"
                          type={showPass ? 'text' : 'password'}
                          dir="ltr"
                          required
                          autoComplete="off"
                          value={staffPasscode}
                          onChange={(e) => setStaffPasscode(e.target.value)}
                          placeholder="•••••"
                          className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono text-start focus:border-teal-600"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPass((p) => !p)}
                          className="absolute inset-y-0 end-2 px-2 inline-flex items-center text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 cursor-pointer"
                        >
                          {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {mode !== 'staff' && (
                  <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="accent-teal-700 rounded"
                    />
                    <span>
                      {lang === 'ar'
                        ? 'حفظ تسجيل الدخول تلقائياً على هذا المتصفح (لا تسجل الدخول كل مرة)'
                        : lang === 'es'
                          ? 'Mantener la sesión iniciada automáticamente en este navegador'
                          : 'Keep me signed in automatically on this browser'}
                    </span>
                  </label>
                )}

                {error && (
                  <p className="text-sm text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-lg px-3.5 py-2.5">
                    {error}
                  </p>
                )}

                {infoMsg && (
                  <p className="text-sm text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 rounded-lg px-3.5 py-2.5">
                    {infoMsg}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white font-semibold text-sm transition-colors cursor-pointer"
                >
                  {loading
                    ? t(lang, 'loading')
                    : mode === 'register'
                      ? lang === 'ar'
                        ? 'تفعيل الحساب وبدء التعلّم'
                        : t(lang, 'registerBtn')
                      : mode === 'staff'
                        ? lang === 'ar'
                          ? 'دخول الصلاحية'
                          : 'Enter workspace'
                        : t(lang, 'signInBtn')}
                </button>
              </form>

              {/* Google Sign-In option (live when Client ID configured, clean ready-to-connect otherwise) */}
              {mode !== 'staff' && (
                <div className="mt-5 pt-5 border-t border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>{lang === 'ar' ? 'أو الدخول عبر جوجل' : 'Or continue with Google'}</span>
                  </div>

                  {googleConfig.enabled ? (
                    <div ref={googleBtnRef} className="flex justify-center min-h-[42px]" />
                  ) : (
                    <button
                      type="button"
                      onClick={handleGoogleNotConfigured}
                      className="w-full py-2.5 px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-sm font-medium inline-flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
                    >
                      <GoogleIcon />
                      <span>
                        {lang === 'ar'
                          ? 'تسجيل الدخول بحساب جوجل (جاهز للربط)'
                          : lang === 'es'
                            ? 'Iniciar sesión con Google'
                            : 'Continue with Google'}
                      </span>
                    </button>
                  )}
                </div>
              )}

              <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800/70 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>
                  {lang === 'ar'
                    ? 'طالب جديد معك كود في شيت الإكسل؟'
                    : 'Have an approved code from the Excel roster?'}
                </span>
                <button
                  type="button"
                  onClick={() => switchMode(mode === 'code' ? 'email' : 'code')}
                  className="text-teal-700 dark:text-teal-400 font-semibold hover:underline cursor-pointer"
                >
                  {mode === 'code'
                    ? lang === 'ar'
                      ? 'الدخول بالإيميل وكلمة السر'
                      : 'Sign in with email'
                    : lang === 'ar'
                      ? 'الدخول السريع بالكود'
                      : 'Sign in with code'}
                </button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 flex items-stretch">
            <div className="w-full rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 flex items-center justify-center min-h-[320px] lg:min-h-[540px]">
              {!imgFailed ? (
                <img
                  src={customHeroUrl}
                  alt={displayBrandName}
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="p-10 text-center text-teal-700 dark:text-teal-400">
                  <p className="font-display text-2xl font-bold">{displayBrandName}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
