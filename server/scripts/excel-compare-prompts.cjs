'use strict';

// Für beide Ansichten der zentralen Promptbibliothek. Die persönlichen und
// büroweiten Änderungen verwaltet ausschließlich der vorhandene Editor.
const standard = [
  'Vergleiche für jedes Feld den bisherigen Wert in der Fallakte mit dem Wert aus Excel.',
  'Unterscheide Änderungen der Schreibweise von inhaltlichen Unterschieden. Gehe nicht davon aus, dass ein Wert aktueller ist, nur weil er aus Excel stammt.',
  'Empfiehl die vollständigere Angabe nur dann, wenn sie den anderen Wert eindeutig und ohne Widerspruch ergänzt. Bei Widersprüchen oder Zweifeln empfiehl eine manuelle Prüfung.'
].join('\n');

module.exports = function excelComparePrompts(html) {
  const start = html.indexOf('<script data-block="ai-prompt-library-v1">');
  const end = html.indexOf('</script>', start);
  const anchor = '  // ---------------- Override-Speicher ----------------';
  const pos = html.indexOf(anchor, start);
  if (start < 0 || pos < start || pos >= end) throw Error('Promptbibliothek fehlt.');
  const marker = '  /* excel-compare-prompt */';
  const finish = '  /* /excel-compare-prompt */\n';
  const library = html.slice(start, end);
  const old = library.indexOf(marker);
  const insert = old < 0 ? pos : start + old;
  if (old !== library.lastIndexOf(marker) || (old >= 0 && start + library.indexOf(finish) + finish.length !== pos)) {
    throw Error('Eintrag für Excel-Abgleich in der Promptbibliothek prüfen.');
  }
  const entry = [
    marker,
    "  LIB.push({id:'excel.compare', group:'Fallverwaltung', name:'Excel-Abgleich', where:'Excel-Abgleich → KI-Zweitmeinung',",
    "    func:'Vergleicht die ausgewählten Konflikte und gibt Empfehlungen zur manuellen Prüfung.', model:'gewähltes Analyse-Modell'});",
    "  DEF['excel.compare']=" + JSON.stringify(standard) + ";",
    "  TAIL['excel.compare']='die festen Regeln für Daten und Antworten sowie je Konflikt eine laufende Nummer, die Feldbezeichnung und die beiden kurzen Vergleichswerte';",
    finish
  ].join('\n');
  return html.slice(0, insert) + entry + html.slice(pos);
};
