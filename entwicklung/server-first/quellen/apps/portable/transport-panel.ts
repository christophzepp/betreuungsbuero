import {pack,unpack,upgrade,suggestedName} from './transport.ts';
import {sha256} from './pdf.ts';
import {requireValue} from '@betreuungsbuero/offline/vault-model';

export function transportPanel(run:(action:()=>Promise<void>)=>Promise<void>,open:(file:File)=>Promise<void>){
  const input=(key:string)=>document.getElementById(key) as HTMLInputElement;
  const info=document.getElementById('package-info')!,list=document.getElementById('package-list')!;
  const password=()=>input('password').value;
  let offered='',source='';
  const review=input('package-review'),submit=input('package-upgrade'),panel=input('package-edit');
  function download(data:Blob,name:string){
    const link=document.createElement('a'),url=URL.createObjectURL(data);link.href=url;link.download=name;
    document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  const clear=()=>{
    list.replaceChildren();info.textContent='';submit.onclick=null;panel.hidden=true;review.checked=false;
    input('package-count').textContent='';
  };
  const reset=()=>{clear();offered='';source='';};
  input('package-clear').onclick=()=>{reset();input('password').value='';};
  input('package-create').onchange=()=>{
    const files=Array.from(input('package-create').files??[]);input('package-create').value='';if(!files.length)return;
    void run(async()=>{
      reset();
      const data=await pack(files,password());
      offered=await sha256(new Uint8Array(await data.arrayBuffer()));
      download(data,'arbeitsdateien.bbpack');
      info.textContent='Paket zum Download angeboten. Passphrase erneut eingeben und das gespeicherte Paket zur Leseprüfung öffnen.';
    });
  };
  input('package-open').onchange=()=>{
    const file=input('package-open').files?.[0];input('package-open').value='';if(!file)return;
    void run(async()=>{
      clear();
      const data=await unpack(file,password());
      const verified=offered===data.sha256&&(!source||source===data.source);
      if(offered&&!verified){
        info.textContent='Andere Datei als das angebotene Paket. Bitte gespeicherte Fassung erneut auswählen oder die Paketliste leeren.';
        return;
      }
      offered='';source='';
      info.textContent=`Paket vom ${data.created} · ${data.records.length} Dateien vollständig geprüft. Format ${data.version} · ${data.attachments.length} Anhänge. `+
        (verified?'Angebotenes Paket bytegleich zurückgelesen. ':'')+
        (data.source?'SHA-256 des Ausgangspakets '+data.source+' · ':'')+'SHA-256 dieses Pakets '+data.sha256;
      const inputs=new Map<string,HTMLInputElement>();
      const changes=()=>[...inputs].flatMap(([parent,control])=>Array.from(control.files??[],file=>({parent,file})));
      function count(){
        const selected=changes();
        const total=data.attachments.reduce((s,a)=>s+a.link.size,0)+selected.reduce((s,a)=>s+a.file.size,0);
        input('package-count').textContent=`${selected.length} neue Anhänge ausgewählt. Insgesamt ${data.attachments.length+selected.length} von 10 · ${total.toLocaleString('de-DE')} von 20.971.520 Byte.`;
        review.checked=false;
      }
      for(const r of data.records){
        const row=document.createElement('li'),save=document.createElement('button'),edit=document.createElement('button');
        const name='arbeitsdatei-'+r.item.id+'-'+r.item.generation+(r.scope.mode==='poc'?'.bbdata':'.json');
        const part=new File([r.bytes],name,{type:'application/octet-stream'});
        save.textContent='Original speichern';save.onclick=()=>download(part,name);
        edit.textContent='Einzeln öffnen';edit.onclick=()=>void run(async()=>{
          requireValue(!changes().length,'Erst das neue Paket speichern oder die Dateiauswahl leeren.');
          await open(part);reset();
        });
        const actions=document.createElement('div');actions.className='actions';actions.append(save,edit);
        row.append(document.createTextNode(r.description),actions);list.append(row);
        for(const a of data.attachments.filter(a=>a.link.parent===r.item.sha256)){
          const line=document.createElement('p'),get=document.createElement('button');
          line.textContent=`${a.link.name} · ${a.link.size} Byte · SHA-256 ${a.link.sha256}`;
          get.textContent='Anhang unverschlüsselt speichern';get.setAttribute('aria-label',get.textContent+' · '+a.link.name);
          get.onclick=()=>download(new Blob([a.bytes],{type:'application/octet-stream'}),suggestedName(a.link));
          row.append(line,get);
        }
        if(!r.restricted){
          const label=document.createElement('label'),files=document.createElement('input');
          files.type='file';files.accept='.pdf,.jpg,.jpeg,.png,.txt,.wav,.mp3,.m4a,.ogg,.webm';files.multiple=true;
          label.textContent='Weitere Anhänge für diesen Eintrag auswählen';
          const names=document.createElement('ul');
          inputs.set(r.item.sha256,files);
          files.onchange=()=>{
            names.replaceChildren();
            for(const f of files.files??[]){
              const item=document.createElement('li');item.textContent=f.name+' · '+f.size+' Byte';names.append(item);
            }
            count();
          };
          label.append(files);
          const remove=document.createElement('button');remove.textContent='Auswahl für diesen Eintrag leeren';
          remove.onclick=()=>{files.value='';names.replaceChildren();count();};
          row.append(label,names,remove);
        }else row.append(document.createTextNode('Für diesen Eintrag sind keine neuen Anhänge freigegeben.'));
      }
      count();panel.hidden=false;
      submit.onclick=()=>void run(async()=>{
        const selected=changes();
        requireValue(data.version===1||selected.length,'Für eine weitere Fassung mindestens einen Anhang auswählen.');
        requireValue(review.checked,'Bitte die Zuordnung aller Dateien prüfen und bestätigen.');
        const next=await upgrade(file,password(),data.sha256,selected);
        const hash=await sha256(new Uint8Array(await next.arrayBuffer()));
        download(next,'arbeitsdateien-v2-'+hash.slice(0,12)+'.bbpack');
        clear();offered=hash;source=data.sha256;
        info.textContent='Neues Paket zum Download angeboten. Ursprüngliches Paket behalten und die neue Datei oben mit Passphrase zur Leseprüfung öffnen.';
      });
    });
  };
  return reset;
}
