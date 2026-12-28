import {careSection,careDisplay,type CarePage} from '@betreuungsbuero/contracts/care';
export function CareReportPreview({page,disabled}:{page:CarePage;disabled:boolean}){
 const values=page.record?.values,approval='meta.approvalId',source=careDisplay(values?.[approval]);
 const wrap={whiteSpace:'pre-wrap',overflowWrap:'anywhere'} as const;
 const span=page.periodProposal,displayDay=(value:string)=>value.split('-').reverse().join('.');
 const proposals=page.proposals??[],changed=proposals.filter(p=>p.value!==careDisplay(values?.[p.key])),eligible=changed.filter(p=>!p.protected),limited=eligible.some(p=>p.tooLong);
 return <aside aria-label="Berichtsvorbelegung"><h2>Vorbelegung vergleichen</h2>
  {span&&<div className="care-field">
    <strong>Zeitraum aus den Stammdaten</strong>
    <p>{displayDay(span.from)} – {displayDay(span.to)} · {span.reason}</p>
    {page.canWrite&&(values?.['meta.periodFrom']!==span.from||values?.['meta.periodTo']!==span.to)&&<>
      <input type="hidden" name="periodRange" value={span.from+'/'+span.to}/>
      <button name="period" value="prefill" disabled={disabled}>Beide Datumsfelder durch Vorschlag ersetzen</button>
    </>}
  </div>}
  <p>Speichern Sie zuerst Zeitraum und Texte. Prüfen Sie die Vorschläge aus Akte und freigegebener Dokumentation. Eigene, geleerte und geprüfte Felder bleiben geschützt. Unklare Daten blockieren die Übernahme im Zeitraum.</p>
  {page.reportSources&&<div className="care-field"><label htmlFor="field.meta.approvalId">Genehmigung als Quelle</label><select id="field.meta.approvalId" name="field.meta.approvalId" defaultValue={source} disabled={!page.canWrite}><option value="">Bitte wählen</option>{!!source&&!page.reportSources.some(s=>s.id===source)&&<option value={source}>Bisherige Quelle nicht verfügbar – bleibt erhalten</option>}{page.reportSources.map(s=><option key={s.id} value={s.id}>{s.label||s.id}</option>)}</select></div>}
  <input type="hidden" name="preview" value={page.proposalToken??''}/>
  {page.proposalError&&<p role="alert">Vorbelegung nicht verfügbar: {page.proposalError} Gespeicherte Berichtsfelder bleiben bearbeitbar.</p>}
  {changed.length?<ul>{changed.map(p=><li key={p.key}><details><summary>{careSection(page.section).fields.find(f=>f.key===p.key)?.label??p.key} · {p.protected?'Eigener / geprüfter Wert geschützt':p.tooLong?'Zu lang – keine Übernahme':'Änderung vorgeschlagen'}</summary><p>Bisher:</p><pre style={wrap}>{careDisplay(values?.[p.key])||'(leer)'}</pre><p>Vorschlag:</p><pre style={wrap}>{p.value||'(leer)'}</pre></details></li>)}</ul>:!page.proposalError&&<p>Keine abweichende Vorbelegung vorhanden.</p>}
  {limited&&<p role="alert">Vorschlag zu lang. Prüfen Sie Quellen und Zeitraum. Es wird nichts gekürzt.</p>}
  {page.canWrite&&<button name="action" value="prefill" disabled={disabled||!eligible.length||limited}>Vorbelegung übernehmen</button>}
 </aside>;
}
