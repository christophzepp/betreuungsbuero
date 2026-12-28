import {parsePortableForm,type PortableForm} from '@betreuungsbuero/offline/portable';
import {requireValue} from '@betreuungsbuero/offline/vault-model';
import {fields,formLabel} from './forms.ts';

export function formPdf(input:PortableForm,selected:string[]){
  const work=parsePortableForm(input),definitions=fields(work);
  requireValue(Array.isArray(selected)&&selected.length>0&&selected.length<=definitions.length&&new Set(selected).size===selected.length,
    'Bitte die gewünschten Formularfelder einzeln auswählen.');
  const values:Record<string,string|string[]|boolean>=work.values;
  const sections:[string,string][]=[];
  for(const spec of definitions){
    if(!selected.includes(spec.key))continue;
    const value=values[spec.key],options=new Map(spec.options);
    const label=(v:string)=>options.get(v)??v;
    const display=typeof value==='boolean'?value?'Ja':'Nein':Array.isArray(value)?value.map(label).join('\n'):
      spec.kind==='modules'?value.split('\n').map(label).join('\n'):label(value);
    sections.push([spec.label,display||'Keine Angabe']);
  }
  requireValue(sections.length===selected.length,'Die Auswahl enthält unbekannte Felder.');
  requireValue(sections.reduce((sum,[label,value])=>sum+label.length+value.length,0)<=48000,
    'Bitte weniger Felder auswählen. Die Ausgabe würde zu umfangreich.');
  const entry='entryId' in work.target?work.target.entryId:'';
  return {title:formLabel(work),caseId:work.target.caseId,baseRevision:work.revision,entry:entry?'\nEintrag: '+entry:'',
    phase:work.pending?'Unbestätigter Auftrag im Formularentwurf':'Formularentwurf · ausgewählte Felder',sections};
}
