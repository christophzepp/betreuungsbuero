import {careDisplay,careOriginLabel,type CareField} from '@betreuungsbuero/contracts/care';
export function CareFieldInput({field,value,origin,disabled}:{field:CareField;value:unknown;origin?:string;disabled:boolean}){
  const shown=careDisplay(value),id=`field.${field.key}`,props={id,name:id,defaultValue:shown,disabled};
  const structured=value!==null&&typeof value==='object'&&(!Array.isArray(value)||value.some(x=>typeof x!=='string')); 
  if(field.kind==='modules'&&!structured)return <fieldset disabled={disabled} className="care-field"><legend>{field.label}</legend><input type="hidden" name={id} value=""/>{field.choices!.map(module=><label key={module}><input type="checkbox" name={id} value={module} defaultChecked={shown.split('\n').includes(module)}/>{field.labels?.[module]??module}</label>)}<small>Die Auswahl legt Schnellzugriffe fest. Sie erzeugt keine Aufgaben, Termine oder Genehmigungen. Unbekannte alte Verknüpfungen bleiben erhalten.</small></fieldset>;
  return <div className="care-field"><label htmlFor={id}>{field.label}</label>
    {structured?<p>{shown}</p>:field.kind==='flag'?<select {...props}><option value="">Nicht erfasst</option><option value="true">Ja</option><option value="false">Nein</option>{shown&&!['true','false'].includes(shown)&&<option value={shown}>{shown} (Bestand)</option>}</select>
    :field.kind==='long'||field.kind==='list'?<textarea {...props} rows={field.kind==='long'?5:3} maxLength={field.kind==='list'?50000:field.max}/>
    :field.choices?<select {...props}><option value="">Nicht erfasst</option>{field.choices.map(v=><option key={v} value={v}>{v}</option>)}{shown&&!field.choices.includes(shown)&&<option value={shown}>{shown} (Bestand)</option>}</select>
    :<input {...props} maxLength={field.max} inputMode={field.kind==='money'?'decimal':field.kind==='integer'?'numeric':undefined} placeholder={field.kind==='date'?'JJJJ-MM-TT':undefined}/>}
    {field.kind==='list'&&<small>Ein Eintrag pro Zeile. Vorhandene Kennungen bleiben erhalten.</small>}
    {origin&&<small>{careOriginLabel(origin)}</small>}
  </div>;
}
