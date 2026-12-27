'use strict';

const db = require('../../database/index');

const getPrefs = db.prepare(`
  SELECT data_json, updated_at
  FROM user_ui_prefs
  WHERE user_id = ? AND pref_key = ?
`);

function textEditorPrefsValid(prefs) {
  return !!prefs && typeof prefs === 'object' && !Array.isArray(prefs)
    && Object.keys(prefs).length === 2
    && Object.hasOwn(prefs, 'version') && prefs.version === 1
    && Object.hasOwn(prefs, 'mode') && (prefs.mode === 'markdown' || prefs.mode === 'rich');
}

function getUserPreference(userId, key) {
  const row = getPrefs.get(userId, key);
  if (!row) return { prefs: null, updatedAt: null };
  let prefs;
  try { prefs = JSON.parse(row.data_json); }
  catch (_error) { prefs = null; }
  // Auch Daten aus älteren oder beschädigten Sicherungen beim Lesen prüfen.
  if (key === 'text-editor' && !textEditorPrefsValid(prefs)) prefs = null;
  return { prefs, updatedAt: row.updated_at };
}

function getTextEditorMode(userId) {
  return getUserPreference(userId, 'text-editor').prefs?.mode ?? null;
}

module.exports = { getUserPreference, getTextEditorMode, textEditorPrefsValid };
