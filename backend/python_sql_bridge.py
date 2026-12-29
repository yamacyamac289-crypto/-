#!/usr/bin/env python3
"""
Miraj Open Academy — Python 3 + SQLite Analytics & Sync Bridge.
Called safely by the Node.js / Express JavaScript backend to sync platform
state into a relational SQLite database (data/miraj.db) and execute SQL reports.
"""

import json
import sqlite3
import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
JSON_DB_PATH = DATA_DIR / "platform-db.json"
SQLITE_DB_PATH = DATA_DIR / "miraj.db"
SCHEMA_PATH = Path(__file__).resolve().parent / "schema.sql"


def connect_and_init():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(SQLITE_DB_PATH))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    schema_sql = SCHEMA_PATH.read_text(encoding="utf-8")
    conn.executescript(schema_sql)
    return conn


def sync_from_json(conn):
    if not JSON_DB_PATH.exists():
        return {"synced": False, "error": "platform-db.json not found"}

    raw = json.loads(JSON_DB_PATH.read_text(encoding="utf-8"))

    with conn:
        conn.execute("DELETE FROM activity_logs")
        conn.execute("DELETE FROM quiz_attempts")
        conn.execute("DELETE FROM video_progress")
        conn.execute("DELETE FROM lessons")
        conn.execute("DELETE FROM categories")
        conn.execute("DELETE FROM users")

        for u in raw.get("users", []):
            conn.execute(
                """
                INSERT INTO users (id, name, email, access_code, role, active, created_at, last_login_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    u["id"],
                    u["name"],
                    u["email"],
                    u["accessCode"],
                    u["role"],
                    1 if u.get("active", True) else 0,
                    u["createdAt"],
                    u.get("lastLoginAt"),
                ),
            )

        for c in raw.get("categories", []):
            title = c.get("title", {})
            desc = c.get("description", {})
            conn.execute(
                """
                INSERT INTO categories (id, sort_order, title_ar, title_en, title_es, description_ar, image_url, hidden)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    c["id"],
                    c.get("order", 1),
                    title.get("ar", ""),
                    title.get("en", ""),
                    title.get("es", ""),
                    desc.get("ar", ""),
                    c.get("imageUrl", ""),
                    1 if c.get("hidden") else 0,
                ),
            )

        for l in raw.get("lessons", []):
            title = l.get("title", {})
            qt = l.get("quizTitle", {})
            conn.execute(
                """
                INSERT INTO lessons (
                  id, category_id, sort_order, lecture_number, title_ar, title_en, title_es,
                  duration_seconds, video_type, video_url, downloadable, watch_threshold_percent,
                  hidden, quiz_title_ar, quiz_type, google_form_url, pass_score_percent
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    l["id"],
                    l["categoryId"],
                    l.get("order", 1),
                    l.get("lectureNumber", 1),
                    title.get("ar", ""),
                    title.get("en", ""),
                    title.get("es", ""),
                    l.get("durationSeconds", 45),
                    l.get("videoType", "direct"),
                    l.get("videoUrl", ""),
                    1 if l.get("downloadable", True) else 0,
                    l.get("watchThresholdPercent", 75),
                    1 if l.get("hidden") else 0,
                    qt.get("ar", ""),
                    l.get("quizType", "internal"),
                    l.get("googleFormUrl", ""),
                    l.get("passScorePercent", 60),
                ),
            )

        for vp in raw.get("videoProgress", []):
            conn.execute(
                """
                INSERT INTO video_progress (
                  user_id, lesson_id, max_seconds, last_seconds, duration_seconds,
                  percent, completed, first_watched_at, last_watched_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    vp["userId"],
                    vp["lessonId"],
                    vp.get("maxSeconds", 0),
                    vp.get("lastSeconds", 0),
                    vp.get("durationSeconds", 45),
                    vp.get("percent", 0),
                    1 if vp.get("completed") else 0,
                    vp["firstWatchedAt"],
                    vp["lastWatchedAt"],
                ),
            )

        for qa in raw.get("quizAttempts", []):
            conn.execute(
                """
                INSERT INTO quiz_attempts (
                  id, user_id, lesson_id, quiz_type, quiz_title, score_percent,
                  correct_count, total_questions, passed, started_at, submitted_at, duration_seconds
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    qa["id"],
                    qa["userId"],
                    qa["lessonId"],
                    qa.get("quizType", "internal"),
                    qa.get("quizTitle", ""),
                    qa.get("scorePercent", 0),
                    qa.get("correctCount", 0),
                    qa.get("totalQuestions", 0),
                    1 if qa.get("passed") else 0,
                    qa["startedAt"],
                    qa["submittedAt"],
                    qa.get("durationSeconds", 0),
                ),
            )

        for log in raw.get("activityLogs", []):
            conn.execute(
                """
                INSERT INTO activity_logs (
                  id, user_id, user_name, user_email, access_code, event_type,
                  lesson_id, lesson_title, quiz_title, score_percent,
                  duration_seconds, timestamp, day_label, synced_to_sheet
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    log["id"],
                    log["userId"],
                    log["userName"],
                    log["userEmail"],
                    log["accessCode"],
                    log["eventType"],
                    log.get("lessonId"),
                    log.get("lessonTitle"),
                    log.get("quizTitle"),
                    log.get("scorePercent"),
                    log.get("durationSeconds"),
                    log["timestamp"],
                    log.get("dayLabel", ""),
                    1 if log.get("syncedToSheet") else 0,
                ),
            )

    return {"synced": True, "databasePath": "data/miraj.db"}


def build_sql_report(conn):
    # Use independent subqueries to prevent Cartesian product double-counting
    lesson_stats_rows = conn.execute(
        """
        SELECT
          l.id AS lesson_id,
          l.lecture_number,
          l.title_ar,
          COALESCE((
            SELECT COUNT(DISTINCT vp.user_id)
            FROM video_progress vp
            WHERE vp.lesson_id = l.id
          ), 0) AS viewers_count,
          COALESCE((
            SELECT COUNT(DISTINCT vp.user_id)
            FROM video_progress vp
            WHERE vp.lesson_id = l.id AND vp.completed = 1
          ), 0) AS videos_completed,
          COALESCE((
            SELECT COUNT(DISTINCT qa.user_id)
            FROM quiz_attempts qa
            WHERE qa.lesson_id = l.id AND qa.passed = 1
          ), 0) AS quizzes_passed,
          (
            SELECT ROUND(AVG(qa.score_percent), 1)
            FROM quiz_attempts qa
            WHERE qa.lesson_id = l.id
          ) AS avg_score_percent,
          (
            SELECT ROUND(AVG(qa.duration_seconds), 0)
            FROM quiz_attempts qa
            WHERE qa.lesson_id = l.id
          ) AS avg_quiz_seconds
        FROM lessons l
        WHERE l.hidden = 0
        ORDER BY l.sort_order ASC;
        """
    ).fetchall()

    role_counts_rows = conn.execute(
        """
        SELECT role, COUNT(*) AS count
        FROM users
        GROUP BY role;
        """
    ).fetchall()

    total_events = conn.execute("SELECT COUNT(*) AS total FROM activity_logs;").fetchone()["total"]

    return {
        "engine": f"Python {sys.version.split()[0]} + SQLite {sqlite3.sqlite_version}",
        "databaseFile": "data/miraj.db",
        "totalEvents": total_events,
        "roleBreakdown": {row["role"]: row["count"] for row in role_counts_rows},
        "lessonStats": [dict(r) for r in lesson_stats_rows],
    }


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "report"
    conn = connect_and_init()
    try:
        sync_result = sync_from_json(conn)
        if mode == "sync":
            print(json.dumps(sync_result, ensure_ascii=False))
        else:
            report = build_sql_report(conn)
            report["sync"] = sync_result
            print(json.dumps(report, ensure_ascii=False))
    finally:
        conn.close()


if __name__ == "__main__":
    main()
