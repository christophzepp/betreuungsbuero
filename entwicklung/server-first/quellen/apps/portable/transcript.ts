import {requireValue,OfflineError} from '@betreuungsbuero/offline/model';
import {sha256} from './pdf.ts';

export function decodeTranscript(input:Uint8Array){
  requireValue(input.byteLength<=64000,'Transkript zu groß.');
  const text=new TextDecoder('utf-8',{fatal:true}).decode(input).replace(/\r\n?/g,'\n');
  requireValue(text.trim()&&text.length<=8000&&!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text),
    'Eine lesbare UTF-8-Textdatei mit höchstens 8.000 Zeichen auswählen.');
  return text;
}

export function transcriptPanel(){
  const el=(id:string)=>document.getElementById(id)!;
  const panel=el('transcript') as HTMLDetailsElement,player=el('source-player') as HTMLAudioElement;
  const input=(id:string)=>el(id) as HTMLInputElement;
  const approve=input('audio-review'),info=el('source-status'),preview=el('transcript-preview');
  let url='',hash='',generation=0,field:HTMLTextAreaElement|null=null;
  function reset(){
    generation++;player.pause();player.removeAttribute('src');player.load();player.hidden=true;
    if(url)URL.revokeObjectURL(url);
    hash=url='';input('time-mark').checked=false;approve.checked=false;input('audio-file').value=input('transcript-file').value='';
    el('source-hash').textContent=info.textContent=preview.textContent='';
  }
  function bind(destination:HTMLTextAreaElement|null){
    reset();field=destination;panel.open=false;panel.hidden=!destination;
  }
  function select(kind:'audio'|'transcript'){
    const picker=input(kind+'-file'),file=picker.files?.[0];picker.value='';if(!file)return;
    if(kind==='audio')reset();else preview.textContent='';
    approve.checked=false;
    const token=++generation;
    void (async()=>{
      try{
        if(kind==='audio'){
          requireValue(file.size>0&&file.size<=20*1024*1024&&/^audio\/(mpeg|mp4|x-m4a|ogg|webm|wav|x-wav|aac|flac)$/.test(file.type),
            'Bitte eine Audiodatei bis 20 MiB auswählen.');
          const digest=await sha256(new Uint8Array(await file.arrayBuffer()));if(token!==generation)return;
          url=URL.createObjectURL(file);player.src=url;player.hidden=false;hash=digest;
          el('source-hash').textContent='Audio · SHA-256 '+digest;
          info.textContent='Aufnahme vor der Übernahme anhören. Beim Wechsel der Aufnahme wird die Vorschau geleert.';
        }else{
          requireValue(file.size<=64000,'Transkript zu groß.');
          const text=decodeTranscript(new Uint8Array(await file.arrayBuffer()));if(token!==generation)return;
          preview.textContent=text;info.textContent='Transkript gelesen. Inhalt, Quelle und Fall vor dem Anhängen prüfen.';
        }
      }catch(error){if(token===generation)info.textContent=error instanceof OfflineError?error.message:'Datei nicht lesbar. UTF-8 und Format prüfen.';}
    })();
  }
  input('audio-file').onchange=()=>select('audio');
  input('transcript-file').onchange=()=>select('transcript');
  el('clear-source').onclick=reset;
  el('append-transcript').onclick=()=>{
    if(!field||field.matches(':disabled'))return;
    if(!approve.checked||!preview.textContent){info.textContent='Zuerst Transkript auswählen und Zuordnung prüfen.';return;}
    const source=hash?' · Audio SHA-256 '+hash+(input('time-mark').checked?' · Sekunde '+Math.floor(player.currentTime):''):'';
    const next=field.value+(field.value?'\n\n':'')+'[Geprüftes Transkript'+source+']\n'+preview.textContent;
    if(next.length>field.maxLength){info.textContent='Zu wenig Platz in der Notiz. Es wurde nichts gekürzt oder übernommen.';return;}
    field.value=next;field.dispatchEvent(new Event('input',{bubbles:true}));
    reset();info.textContent='An die Notiz angehängt. Verschlüsselte Arbeitsdatei herunterladen und zurücklesen.';field.focus();
  };
  return bind;
}
