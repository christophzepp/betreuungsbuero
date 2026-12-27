/* Nur die sechs Wertelisten der leeren Vorlage werden beim Build übernommen.
   Die Registry hält ihre Ausgangswerte getrennt von den Änderungen des Büros. */
const onlineDokuCatalog = __DOKU_CATALOG__;
for (const list of Object.values(onlineDokuCatalog)) Object.freeze(list);
window.__onlineDokuDefaults = Object.freeze(onlineDokuCatalog);

function onlineDokuSuggestions() {
  const values = {};
  for (const [field, defaults] of Object.entries(onlineDokuCatalog)) {
    const key = 'doku_' + field;
    // Eine bewusst geleerte Liste darf auch beim Öffnen des Editors leer bleiben.
    const override = window.__suggestionRegistry?.mayOverwrite?.(key) === false;
    values[field] = override ? (window.__dokuSuggestions?.[field] || []) : defaults.slice();
    if (!override && field !== 'year' && window.__finComboData) {
      window.__finComboData[key] = [['', values[field].slice()]];
    }
  }
  window.__dokuSuggestions = values;
  return values;
}
