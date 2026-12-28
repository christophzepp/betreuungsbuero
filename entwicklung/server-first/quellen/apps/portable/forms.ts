import {careSection, type CareField} from '@betreuungsbuero/contracts/care';
import {topicOptions,targetOptions} from '@betreuungsbuero/contracts/documentation';
import {formRestriction,type PortableForm} from '@betreuungsbuero/offline/portable';
import type {Vault} from '@betreuungsbuero/offline/crypto';

type Choice = readonly [string,string];
type Field = Pick<CareField,'key'|'label'|'max'|'kind'> & {options?: readonly Choice[]};
const element=(id:string)=>document.getElementById(id)!;
const field=(key:string,label:string,max:number):Field=>({key,label,max,kind:max>500?'long':'text'});

export function fields(w:PortableForm):Field[] {
  if(w.version===4) return careSection(w.target.section).fields.filter(f=>Object.hasOwn(w.values,f.key)).map(f=>({
    ...f,options:f.kind==='flag'?[['true','Ja'],['false','Nein']]:f.choices?.map(v=>[v,f.labels?.[v]??v])
  }));
  if(w.version===5) return [field('title','Fallname',200), field('fileNumber','Aktenzeichen',100)];
  if(w.target.kind==='health') return [field('note','Gesundheitsnotiz',8000)];
  return [field('freeDetail','Vorgangstext',8000), field('note','Interne Notiz',8000),
    {...field('reportRelevant','In Berichten verwenden',0),kind:'flag'},
    {...field('topicCodes','Themen',0),options:topicOptions},
    {...field('reportTargets','Berichtszuordnung',0),options:targetOptions}];
}

function control(root:HTMLElement, spec:Field, value:string|string[]|boolean) {
  const {key,label,max,kind,options}=spec;
  const caption=document.createElement('label');
  caption.textContent=label; root.append(caption);
  if(Array.isArray(value)||kind==='modules'){
    const selected=Array.isArray(value)?value:value?String(value).split(/\r?\n/):[];
    const group=document.createElement('fieldset'),legend=document.createElement('legend');
    legend.textContent=label;group.append(legend);caption.replaceWith(group);
    const entries=new Map(options);
    for(const v of selected)if(!entries.has(v))entries.set(v,'Bisherige Auswahl · '+v);
    const checks=Array.from(entries,([code,name])=>{
      const line=document.createElement('label'),check=document.createElement('input');
      line.className='choice';check.type='checkbox';check.checked=selected.includes(code);
      line.append(check,document.createTextNode(name));group.append(line);
      return {code,check};
    });
    return ()=>{const list=checks.filter(c=>c.check.checked).map(c=>c.code);return Array.isArray(value)?list:list.join('\n');};
  }
  if(typeof value==='boolean'){
    const check=document.createElement('input');check.type='checkbox';check.checked=value;
    caption.className='choice';caption.prepend(check);return ()=>check.checked;
  }
  const id='form-'+key;caption.htmlFor=id;
  if(options){
    const select=document.createElement('select');select.id=id;
    select.add(new Option('Keine Angabe',''));
    for(const [code,name] of options)select.add(new Option(name,code));
    if(value&&!options.some(([code])=>code===value))select.add(new Option('Bisherige Auswahl · '+value,value));
    select.value=value;root.append(select);return ()=>select.value;
  }
  const multi=kind==='long'||kind==='list'||/[\r\n]/.test(value);
  const input=document.createElement(multi?'textarea':'input');
  if(input instanceof HTMLTextAreaElement)input.rows=5;
  if(kind==='list')caption.append(' (ein Wert je Zeile)');
  if(kind==='money')input.inputMode='decimal';
  if(kind==='integer')input.inputMode='numeric';
  if(kind==='date')caption.append(' (JJJJ-MM-TT)');
  input.id=id;input.maxLength=kind==='list'?51000:Math.max(max,value.length);input.value=value;
  root.append(input);return ()=>input.value;
}

export function formLabel(w:PortableForm) {
  return w.version===4?careSection(w.target.section).label:w.version===5?'Fallverwaltung':
    w.target.kind==='health'?'Gesundheitsnotiz':'Dokumentation';
}

export function renderForm(vault:Vault<PortableForm>) {
  const {work:w,envelope:e}=vault, target=w.target;
  element('title').textContent=formLabel(w);
  const choices=element('pdf-fields');
  choices.replaceChildren();
  for(const f of fields(w)){
    const label=document.createElement('label'),check=document.createElement('input');
    label.className='choice';check.value=f.key;check.type='checkbox';
    label.append(check,document.createTextNode('PDF · '+f.label));choices.append(label);
  }
  element('scope').textContent=`Büro: ${e.scope.origin} · Nutzer: ${e.scope.actor} · Fall: ${target.caseId}`+
    ('entryId' in target&&target.entryId?' · Eintrag: '+target.entryId:'');
  element('phase').textContent=`Formular ${w.version} · Ausgangsversion ${w.revision} · Dateifassung ${e.generation} · keine neue Serverbestätigung`;
  element('lease').textContent=formRestriction(vault)||'Offlinefrist bis '+e.scope.lease?.[0];
  element('baseline').textContent=JSON.stringify(w.base,null,2);
  const root=element('form-fields');root.replaceChildren();
  const values:Record<string,string|string[]|boolean>=w.values;
  const controls=fields(w).map(f=>{
    const read=control(root,f,values[f.key]);
    // Textareas normalize CRLF. Compare controls to their initial rendering to leave untouched data exact.
    return {key:f.key,read,initial:JSON.stringify(read())};
  });
  return ()=>Object.fromEntries(controls.flatMap(({key,read,initial})=>{
    const current=read();return JSON.stringify(current)===initial?[]:[[key,current]];
  }));
}
