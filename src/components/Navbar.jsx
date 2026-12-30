import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { t } from '../i18n.js';

export function Navbar({ lang, brandName, logoUrl, user, activePage, onNavigate, onLogout }) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { id: 'lessons', label: t(lang, 'navLessons') },
    { id: 'profile', label: t(lang, 'navProfile') },
  ];

  if (user.role === 'monitor' || user.role === 'admin') {
    navItems.push({ id: 'monitor', label: t(lang, 'navMonitor') });
  }
  if (user.role === 'editor' || user.role === 'admin') {
    navItems.push({ id: 'editor', label: t(lang, 'navEditor') });
  }
  if (user.role === 'admin') {
    navItems.push({ id: 'admin', label: t(lang, 'navAdmin') });
  }

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        <button
          type="button"
          onClick={() => onNavigate('lessons')}
          className="inline-flex items-center gap-2.5 font-display text-xl font-bold tracking-tight text-teal-700 dark:text-teal-400 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {logoUrl && (
            <img
              src={logoUrl}
              alt={brandName}
              className="h-9 w-auto max-w-[120px] object-contain rounded"
            />
          )}
          <span>{brandName}</span>
        </button>

        <nav className="hidden md:flex items-center gap-6">
          {navItems.map((item) => {
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`relative py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive
                    ? 'text-teal-700 dark:text-teal-400'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {item.label}
                {isActive && (
                  <span className="absolute inset-x-0 -bottom-[17px] h-0.5 bg-teal-700 dark:bg-teal-400" />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onLogout}
            className="hidden md:inline-flex items-center justify-center px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t(lang, 'logout')}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label="Toggle menu"
            className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-3 space-y-1">
          {navItems.map((item) => {
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavigate(item.id);
                  setMobileOpen(false);
                }}
                className={`w-full text-start px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onLogout();
            }}
            className="w-full text-start px-3 py-2.5 rounded-lg text-sm font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
          >
            {t(lang, 'logout')}
          </button>
        </div>
      )}
    </header>
  );
}
