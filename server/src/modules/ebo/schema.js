'use strict';

// Private Originale bleiben auch bei einer Fallzuordnung im Postfach. Der Bezug
// ist keine Freigabe und darf bei Falllöschung nicht auf "ohne Fall" zurückfallen.
function install(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ebo_profiles (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      revision TEXT NOT NULL, payload BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS ebo_messages (
      id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      case_id TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL CHECK(kind IN ('inbox','draft','prepared')),
      revision TEXT NOT NULL, updated TEXT NOT NULL, dedup TEXT, payload BLOB NOT NULL,
      UNIQUE(user_id, dedup)
    );
    CREATE INDEX IF NOT EXISTS ebo_by_owner ON ebo_messages(user_id, updated DESC);
    CREATE TABLE IF NOT EXISTS ebo_files (
      id TEXT PRIMARY KEY, message_id TEXT NOT NULL REFERENCES ebo_messages(id) ON DELETE CASCADE,
      payload BLOB NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ebo_by_message ON ebo_files(message_id);
    CREATE TABLE IF NOT EXISTS ebo_control (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      revision TEXT NOT NULL, payload BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS ebo_jobs (
      message_id TEXT PRIMARY KEY REFERENCES ebo_messages(id) ON DELETE RESTRICT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      state TEXT NOT NULL, due INTEGER NOT NULL, revision TEXT NOT NULL, payload BLOB NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ebo_due ON ebo_jobs(state,due);
    CREATE INDEX IF NOT EXISTS ebo_personal_jobs ON ebo_jobs(user_id,state);
  `);
}
module.exports = {install};
