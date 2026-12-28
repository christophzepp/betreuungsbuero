import {careSection,type CareValue} from './care.ts';
// Native POSTs and encrypted drafts use the same conversion. Unchanged historical text is omitted.
export function careFormChanges(section:string,current:Record<string,string>,base:Record<string,string>){
  const changes:Record<string,CareValue>={};
  for(const f of careSection(section).fields){const value=current[f.key];if(value===undefined||value===base[f.key])continue;
    changes[f.key]=f.kind==='flag'?(value==='true'?true:value==='false'?false:value):(f.kind==='list'||f.kind==='modules')?value.split(/\r?\n/).filter(Boolean):f.kind==='integer'&&/^\d+$/.test(value)?Number(value):f.kind==='money'?money(value):value;
  }return changes;
}
function money(value:string){const s=value.replace(',','.');if(!/^-?(?:0|[1-9][0-9]{0,14})(?:\.[0-9]{0,2})?$/.test(s))return s;const [whole,fraction='']=s.split('.');return `${whole}.${fraction.padEnd(2,'0')}`;}

export function careFormValues(section:string,form:{has:(key:string)=>boolean;getAll:(key:string)=>unknown[]}){
 return Object.fromEntries(careSection(section).fields.flatMap(f=>{
  const key='field.'+f.key;if(!form.has(key))return [];
  const values=form.getAll(key).map(String);return [[f.key,f.kind==='modules'?values.filter(Boolean).join('\n'):values[0]]];
 }));
}
export function careModuleSelection(value:unknown,choices:readonly string[]):unknown{
 if(value===undefined)return [];
 if(!Array.isArray(value))return {unsupported:true};
 return choices.filter(module=>value.some(v=>v&&typeof v==='object'&&!Array.isArray(v)&&(v as {module:unknown}).module===module));
}
