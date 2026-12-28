import { topicOptions, targetOptions, type DocumentationFields } from '@betreuungsbuero/contracts/documentation';
import { NativeNote } from './native-note.tsx';
export const emptyDocumentation: DocumentationFields = { freeDetail: '', note: '', reportRelevant: false, topicCodes: [], reportTargets: [] };
export function DocumentationFieldsForm({ fields, draftKey, disabled }: { fields: DocumentationFields; draftKey: string; disabled: boolean }) {
  const choices = (name: 'topicCodes' | 'reportTargets', label: string, known: readonly (readonly [string, string])[]) => {
    const historical = fields[name].filter(value => !known.some(([key]) => key === value));
    return <fieldset><legend>{label}</legend>{[...known, ...historical.map(value => [value, `Bisherige Zuordnung: ${value}`])].map(([value, title]) =>
      <label className="choice" key={value}><input type="checkbox" name={name} value={value} defaultChecked={fields[name].includes(value)} /> {title}</label>)}</fieldset>;
  };
  return <fieldset disabled={disabled} className="documentation-fields">
    <legend>Inhalt und Berichtsverwendung</legend>
    <label htmlFor="freeDetail">Vorgangstext</label><NativeNote id="freeDetail" name="freeDetail" draftKey={draftKey} initialNote={fields.freeDetail} readOnly={disabled} />
    <label htmlFor="internalNote">Interne Notiz</label><NativeNote id="internalNote" name="note" draftKey={draftKey} initialNote={fields.note} readOnly={disabled} />
    <p>Nur der Vorgangstext wird bei Freigabe zur Berichtszusammenfassung. Die interne Notiz bleibt davon getrennt.</p>
    <label className="choice"><input type="checkbox" name="reportRelevant" value="yes" defaultChecked={fields.reportRelevant} /> In Berichten verwenden</label>
    {choices('topicCodes', 'Lebensbereiche / Themen', topicOptions)}
    {choices('reportTargets', 'Berichtsziele', targetOptions)}
    <p>Ohne ausdrückliches Berichtsziel bleibt die thematische Zuordnung erhalten. Dieser Versuch speichert die Freigabe; fertige Berichte werden hier noch nicht erzeugt.</p>
  </fieldset>;
}
