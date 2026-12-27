'use strict';

// Nur Verweise und Quittungen. Notizen bleiben in der Falldokumentation, persönliche
// Zugänge im verschlüsselten Bestand der Sicherung. Kein Anbieter erhält die Fall-ID.
function install(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS note_case_folders (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
      provider TEXT NOT NULL CHECK(provider IN ('joplin','nextcloud')),
      destination TEXT NOT NULL UNIQUE,
      folder_key TEXT, folder_encrypted TEXT,
      CHECK((folder_key IS NULL) = (folder_encrypted IS NULL)),
      PRIMARY KEY(user_id,case_id,provider),
      UNIQUE(user_id,provider,folder_key)
    );
    CREATE INDEX IF NOT EXISTS note_folders_by_case ON note_case_folders(case_id);
    CREATE TABLE IF NOT EXISTS note_backup_links (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      entry_id TEXT NOT NULL REFERENCES case_doku_entries(id) ON DELETE CASCADE,
      provider TEXT NOT NULL CHECK(provider IN ('joplin','nextcloud')),
      destination TEXT NOT NULL, binding TEXT NOT NULL UNIQUE,
      receipt TEXT, last_ok TEXT, error_code TEXT,
      auto INTEGER NOT NULL DEFAULT 0, due INTEGER, attempts INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(user_id,entry_id,provider)
    );
    CREATE INDEX IF NOT EXISTS note_backup_due ON note_backup_links(due) WHERE due IS NOT NULL;
    CREATE INDEX IF NOT EXISTS note_backup_by_entry ON note_backup_links(entry_id);
    CREATE TRIGGER IF NOT EXISTS note_backup_case_changed AFTER UPDATE OF case_id ON case_doku_entries
    WHEN OLD.case_id IS NOT NEW.case_id
    BEGIN
      DELETE FROM note_backup_links WHERE entry_id=NEW.id;
    END;
    CREATE TRIGGER IF NOT EXISTS note_backup_changed AFTER UPDATE OF data_json ON case_doku_entries
    WHEN OLD.data_json IS NOT NEW.data_json AND EXISTS (
      SELECT 1 FROM note_backup_links WHERE entry_id=NEW.id AND auto=1
    ) AND CASE WHEN json_valid(OLD.data_json) AND json_valid(NEW.data_json)
      THEN json_extract(OLD.data_json,'$.freeDetail','$.noteMarkup.freeDetail.markdown','$.date')
        IS NOT json_extract(NEW.data_json,'$.freeDetail','$.noteMarkup.freeDetail.markdown','$.date')
      ELSE 1 END
    BEGIN
      UPDATE note_backup_links SET
        auto=(user_id IS NEW.updated_by),
        due=CASE WHEN user_id IS NEW.updated_by THEN unixepoch()+5 END,
        attempts=0,
        error_code=CASE WHEN user_id IS NOT NEW.updated_by THEN 'REVIEW' END
      WHERE entry_id=NEW.id AND auto=1;
    END;
  `);
}
module.exports = {install};
