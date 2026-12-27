'use strict';

function install(db) {
  db.exec(String.raw`
    CREATE TABLE IF NOT EXISTS calendar_reminder_settings (
      id INTEGER PRIMARY KEY CHECK(id=1), data_json TEXT NOT NULL, revision INTEGER NOT NULL,
      updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS calendar_reminder_ack (
      id TEXT PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
      deadline_id TEXT NOT NULL, due_date TEXT NOT NULL, warning_day TEXT NOT NULL,
      warning_time TEXT NOT NULL, acknowledged_at TEXT NOT NULL,
      UNIQUE (case_id,deadline_id,due_date,warning_day,warning_time,user_id)
    );
    CREATE INDEX IF NOT EXISTS reminder_ack_by_day ON calendar_reminder_ack(warning_day,case_id);
    -- Geräte und Versandhistorie gehören ausschließlich zur lokalen Installation.
    CREATE TABLE IF NOT EXISTS calendar_reminder_keys (
      id INTEGER PRIMARY KEY CHECK(id=1), public_key TEXT NOT NULL, private_encrypted TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS calendar_reminder_devices (
      id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      subscription_encrypted TEXT NOT NULL, created_at INTEGER NOT NULL,
      last_ok INTEGER, last_error INTEGER, error_status INTEGER,
      UNIQUE (id,user_id)
    );
    CREATE TABLE IF NOT EXISTS calendar_reminder_sent (
      device_id TEXT NOT NULL, user_id INTEGER NOT NULL, case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
      deadline_id TEXT NOT NULL, due_date TEXT NOT NULL, warning_day TEXT NOT NULL,
      warning_time TEXT NOT NULL, token_hash TEXT UNIQUE, started_at INTEGER NOT NULL,
      accepted_at INTEGER, displayed_at INTEGER, attempts INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (device_id,case_id,deadline_id,due_date,warning_day,warning_time),
      FOREIGN KEY (device_id,user_id) REFERENCES calendar_reminder_devices(id,user_id) ON DELETE CASCADE
    );
  `);
}
module.exports = { install };
