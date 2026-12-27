'use strict';
// Im portablen Import niemals alte Freigaben wiederbeleben.
function create(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS calendar_cleanup_runs (
      id TEXT PRIMARY KEY, actor INTEGER NOT NULL, preview TEXT NOT NULL,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL, phase TEXT NOT NULL,
      backup_sha256 TEXT NOT NULL, encrypted TEXT NOT NULL,
      selection TEXT NOT NULL, UNIQUE(actor,preview,selection)
    );
    CREATE INDEX IF NOT EXISTS idx_calendar_cleanup_actor ON calendar_cleanup_runs(actor,created_at);
  `);
}
module.exports = { create };
