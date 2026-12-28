import {spTasks,type SpApi} from './sp-tasks.ts';
declare const PluginAPI:SpApi&{
 registerHeaderButton(config:{label:string;icon:string;onClick:()=>void}):void;
 onUnload?(callback:()=>void):void;
};
let dialog:HTMLDialogElement|undefined;
async function open(){
 if(dialog)return;
 const panel=dialog=document.createElement('dialog');
 panel.setAttribute('aria-label','Büroaufgaben');
 panel.style.cssText='max-width:min(36rem,92vw);border-radius:1rem;padding:1.4rem;border:1px solid #71869b;color:CanvasText;background:Canvas';
 const intro=document.createElement('p');
 intro.textContent='Öffentliche Einzelaufgaben nach Fälligkeit, einschließlich Aufgaben ohne Fälligkeit. Bei Übernahme können Titel und Fälligkeit über das gewählte Projekt synchronisiert werden.';
 const form=document.createElement('form'),results=document.createElement('section'),message=document.createElement('p');
 form.style.cssText='display:grid;gap:.7rem';
 form.autocomplete='off';
 message.setAttribute('role','status');
 function field<T extends HTMLInputElement|HTMLSelectElement>(label:string,control:T){
  const wrapper=document.createElement('label');
  wrapper.style.cssText='display:grid;gap:.2rem';
  control.required=true;
  control.style.cssText='font:inherit;padding:.45rem;min-width:0';
  wrapper.append(label,control);
  form.append(wrapper);
  return control;
 }
 function input(label:string,type:string){
  const control=field(label,document.createElement('input'));
  control.type=type;
  return control;
 }
 function button(label:string,click:()=>void){
  const b=document.createElement('button');
  b.type='button';
  b.textContent=label;
  b.style.cssText='font:inherit;padding:.4rem .7rem;cursor:pointer';
  b.onclick=click;
  return b;
 }
 const server=input('Büroserver (HTTPS)','url'),token=input('Zugang für Super Productivity','password');
 const caseId=input('Fallkennung','text'),project=field('Zielprojekt',document.createElement('select'));
 const from=input('Fällig von','date'),through=input('Bis einschließlich','date');
 const year=new Date().getFullYear();
 from.value=year+'-01-01';through.value=year+'-12-31';
 const load=button('Aufgaben anzeigen',()=>form.requestSubmit());
 const close=button('Schließen',()=>panel.close());
 form.append(load);
 panel.append(intro,form,message,results,close);
 document.body.append(panel);
 panel.onclose=()=>{token.value='';results.replaceChildren();panel.remove();dialog=undefined;};
 panel.showModal();
 function lock(value:boolean){
  for(const control of panel.querySelectorAll<HTMLInputElement|HTMLSelectElement|HTMLButtonElement>('input,select,button'))control.disabled=value;
 }
 panel.oncancel=e=>{if(close.disabled)e.preventDefault();};
 form.oninput=()=>{results.replaceChildren();message.textContent='';};
 async function show(after=''){
  lock(true);
  results.replaceChildren();
  message.textContent='Aufgaben werden geprüft …';
  try{
   const client=spTasks(PluginAPI,server.value.trim(),token.value.trim());
   const page=await client.page(project.value,caseId.value.trim(),from.value,through.value,after);
   message.textContent=page.choices.length+' passende Aufgaben auf dieser Seite';
   for(const choice of page.choices){
    const row=document.createElement('p');
    row.append(choice.title+' · '+(choice.due||'ohne Fälligkeit')+' ');
    if(choice.action==='review')row.append('Zuordnung manuell prüfen');
    else if(choice.action==='waiting')row.append('Bereits übernommen');
    else row.append(button(choice.action==='import'?'In Projekt übernehmen':'Im Büro als erledigt bestätigen',async()=>{
     lock(true);
     try{
      await choice.apply();
      await show();
      message.textContent='Änderung bestätigt. '+message.textContent;
     }catch{
      results.replaceChildren();
      message.textContent='Änderung nicht bestätigt. Bitte Projekt und Bürostand prüfen und neu laden.';
     }finally{lock(false);}
    }));
    results.append(row);
   }
   if(page.next)results.append(button('Weitere Aufgaben',()=>show(page.next!)));
  }catch{message.textContent='Serveradresse, Zugang, Herkunftsfreigabe, Fallkennung und Zeitraum prüfen.';}
  finally{lock(false);}
 }
 form.onsubmit=e=>{e.preventDefault();if(!load.disabled)void show();};
 try{
  for(const p of await PluginAPI.getAllProjects())if(!p.isArchived)project.add(new Option(p.title,p.id));
  if(!project.length)message.textContent='Bitte zuerst ein aktives Projekt anlegen.';
 }catch{message.textContent='Projekte konnten nicht gelesen werden.';}
}
PluginAPI.registerHeaderButton({label:'Büroaufgaben',icon:'sync',onClick:()=>void open()});
PluginAPI.onUnload?.(()=>dialog?.close());
