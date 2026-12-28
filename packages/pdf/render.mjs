import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { readFile } from 'node:fs/promises';
export const templateVersion = 'documentation-extract.v1';
export async function render(snapshot) {
  const doc = await PDFDocument.create(); doc.registerFontkit(fontkit);
  const font = await doc.embedFont(await readFile(new URL('../../assets/fonts/DejaVuSans.ttf', import.meta.url)), { subset: true });
  const supported = new Set(font.getCharacterSet());
  const check = text => {
    for (const ch of text) if (ch !== '\n' && (!supported.has(ch.codePointAt(0)) || /[\p{Cc}\p{Cf}\p{Script=Arabic}\p{Script=Hebrew}]/u.test(ch))) {
      throw new Error('UNSUPPORTED_GLYPH');
    }
    return text;
  };
  doc.setTitle('Dokumentationsauszug'); doc.setAuthor(snapshot.author); doc.setCreator(templateVersion); doc.setProducer('pdf-lib 1.17.1');
  doc.setCreationDate(new Date(snapshot.capturedAt)); doc.setModificationDate(new Date(snapshot.capturedAt));
  const blue = rgb(.08, .20, .29), gray = rgb(.30, .34, .38);
  let page, y;
  const newPage = () => {
    if (doc.getPageCount() >= 200) throw new Error('PDF_LIMIT');
    page = doc.addPage([595.28, 841.89]); y = 748;
    page.drawText('DOKUMENTATION / TECHNIKVERSUCH 0.8', { x: 48, y: 792, font, size: 9, color: blue });
    page.drawLine({ start: { x: 48, y: 778 }, end: { x: 547, y: 778 }, thickness: .6, color: blue });
  };
  const line = (text, size, color) => {
    if (y < 72) newPage();
    if (text) page.drawText(text, { x: 48, y, font, size, color });
    y -= size * 1.5;
  };
  const block = (text, size = 10, color = blue) => {
    check(text);
    for (const paragraph of text.split('\n')) {
      let current = ''; const lines = [];
      // Preserve every character, including spaces and very long unbroken words.
      for (const token of paragraph.split(/(?<=\s)/u)) {
        if (current && font.widthOfTextAtSize(current + token, size) > 499) { lines.push(current); current = ''; }
        for (const char of token) {
          if (font.widthOfTextAtSize(current + char, size) > 499) { lines.push(current); current = ''; }
          current += char;
        }
      }
      lines.push(current);
      // Keep ordinary paragraphs together; very long paragraphs may span pages.
      const height = lines.length * size * 1.5;
      if (height < 676 && y - height < 72) newPage();
      for (const text of lines) line(text, size, color);
    }
  };
  newPage(); block('Dokumentationsauszug', 22); y -= 8;
  block(snapshot.title, 14); block(`Zeitraum: ${snapshot.from} bis ${snapshot.to}`, 10, gray);
  block(`Berichtsziel: ${snapshot.targetLabel}`, 10, gray);
  block('Ausschließlich künstliche Daten. Kein vollständiger Gerichtsbericht.', 9, gray); y -= 18;
  for (const entry of snapshot.entries) {
    if (y < 135) newPage();
    block(`${entry.date} / Revision ${entry.revision}`, 11); y -= 3;
    block(entry.text); y -= 7;
    block(`Quelle: ${entry.entryId}`, 8, gray); y -= 18;
  }
  newPage(); block('Nachweis zum Auszug', 20); y -= 12;
  block('Dieser Auszug hält den bestätigten Serverstand zum Erstellungszeitpunkt fest. Spätere Änderungen erzeugen einen neuen Auszug.', 10);
  y -= 16;
  for (const text of [`Auszug: ${snapshot.exportId}`, `Fall: ${snapshot.caseId}`, `Fallrevision: ${snapshot.caseRevision}`, `Erstellt durch: ${snapshot.author}`, `Datenstand (UTC): ${snapshot.capturedAt}`, `Auswahlregel: ${snapshot.selectionVersion}`, `Vorlage: ${templateVersion}`, `Ausgewählte Einträge: ${snapshot.entries.length}`]) block(text, 9, gray);
  y -= 16; block('Dateiprüfsumme, Schrift- und Rendererstand stehen im zugehörigen Nachweis. Interne Notizen und Anlagen sind nicht Bestandteil dieses Auszugs.', 10);
  const pages = doc.getPages();
  pages.forEach((p, i) => p.drawText(`Technikversuch - synthetische Daten | Seite ${i + 1} von ${pages.length}`, { x: 48, y: 40, font, size: 8, color: gray }));
  return Buffer.from(await doc.save());
}
