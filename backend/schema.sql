-- Miraj Open Academy — Relational SQL Schema (SQLite 3)
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  access_code TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('student', 'monitor', 'editor', 'admin')),
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  sort_order INTEGER NOT NULL DEFAULT 1,
  title_ar TEXT NOT NULL,
  title_en TEXT NOT NULL,
  title_es TEXT NOT NULL,
  description_ar TEXT,
  image_url TEXT,
  hidden INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS lessons (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 1,
  lecture_number INTEGER NOT NULL DEFAULT 1,
  title_ar TEXT NOT NULL,
  title_en TEXT NOT NULL,
  title_es TEXT NOT NULL,
  duration_seconds INTEGER NOT NULL DEFAULT 180,
  video_type TEXT NOT NULL CHECK (video_type IN ('direct', 'embed')),
  video_url TEXT,
  downloadable INTEGER NOT NULL DEFAULT 1,
  watch_threshold_percent INTEGER NOT NULL DEFAULT 75,
  hidden INTEGER NOT NULL DEFAULT 0,
  quiz_title_ar TEXT,
  quiz_type TEXT NOT NULL CHECK (quiz_type IN ('internal', 'google_form')),
  google_form_url TEXT,
  pass_score_percent INTEGER NOT NULL DEFAULT 60,
  FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS video_progress (
  user_id TEXT NOT NULL,
  lesson_id TEXT NOT NULL,
  max_seconds REAL NOT NULL DEFAULT 0,
  last_seconds REAL NOT NULL DEFAULT 0,
  duration_seconds REAL NOT NULL DEFAULT 180,
  percent INTEGER NOT NULL DEFAULT 0,
  completed INTEGER NOT NULL DEFAULT 0,
  first_watched_at TEXT NOT NULL,
  last_watched_at TEXT NOT NULL,
  PRIMARY KEY (user_id, lesson_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (lesson_id) REFERENCES lessons(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS quiz_attempts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  lesson_id TEXT NOT NULL,
  quiz_type TEXT NOT NULL,
  quiz_title TEXT,
  score_percent INTEGER NOT NULL DEFAULT 0,
  correct_count INTEGER NOT NULL DEFAULT 0,
  total_questions INTEGER NOT NULL DEFAULT 0,
  passed INTEGER NOT NULL DEFAULT 0,
  started_at TEXT NOT NULL,
  submitted_at TEXT NOT NULL,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (lesson_id) REFERENCES lessons(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS activity_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  user_email TEXT NOT NULL,
  access_code TEXT NOT NULL,
  event_type TEXT NOT NULL,
  lesson_id TEXT,
  lesson_title TEXT,
  quiz_title TEXT,
  score_percent INTEGER,
  duration_seconds INTEGER,
  timestamp TEXT NOT NULL,
  day_label TEXT NOT NULL,
  synced_to_sheet INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_video_progress_user ON video_progress(user_id);
CREATE INDEX IF NOT EXISTS idx_quiz_attempts_user_lesson ON quiz_attempts(user_id, lesson_id);
CREATE INDEX IF NOT EXISTS idx_activity_logs_timestamp ON activity_logs(timestamp DESC);
