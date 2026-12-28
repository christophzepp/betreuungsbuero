import {unpack} from './transport.ts';
import {maxEnvelopeBytes} from '@betreuungsbuero/offline/crypto';
import {OfflineError,requireValue} from '@betreuungsbuero/offline/model';
import {formRestriction,openFormFile,openPortable} from '@betreuungsbuero/offline/portable';
import {leaseCurrent} from '@betreuungsbuero/offline/policy';

type Result={label:string,id?:string,generation?:number,digest?:string};
async function inspect(file:File,password:string):Promise<Result>{
  requireValue(file.size<=maxEnvelopeBytes,'Datei zu groß.');
  const bytes=await file.arrayBuffer(),text=new TextDecoder('utf-8',{fatal:true}).decode(bytes),raw=JSON.parse(text);
  requireValue(raw?.format===1||raw?.format===2,'Unbekannte Dateifassung. Original und bisheriges Programm aufbewahren.');
  let restriction='',version:number;
  if(raw?.scope?.mode==='form-draft'){
    const form=await openFormFile(text,password);
    version=form.work.version;restriction=formRestriction(form);
  }else{
    const work=await openPortable(text,password);
    version=work.work.version;
    if(!leaseCurrent(work.envelope.scope)||['sending','conflict'].includes(work.work.phase))restriction='Nur Lesen und Sichern möglich.';
  }
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).join('.');
  return {id:raw.vaultId,generation:raw.generation,digest,
    label:`Lesbar · Hülle ${raw.format} · Datenformat ${version} · Fassung ${raw.generation}${restriction?' · '+restriction:''}`};
}

// No file names or decrypted fields enter the report. Compare only authenticated copies.
export async function inspectFiles(files:File[],password:string){
  requireValue(files.length>0&&files.length<=10,'Höchstens zehn Arbeitsdateien oder zwei zusammengehörige Pakete auswählen.');
  const packages=await Promise.all(files.map(async f=>f.name.toLowerCase().endsWith('.bbpack')||await f.slice(0,6).text()==='BBPACK'));
  if(packages.some(Boolean)){
    requireValue(packages.every(Boolean)&&packages.length<=2,'Ein Transportpaket oder genau ein Ausgangspaket mit der neuen Fassung auswählen.');
    try{
      const first=await unpack(files[0],password);
      let verified=first;
      const report:string[]=[];
      if(files.length===2){
        const second=await unpack(files[1],password);
        const [old,next]=first.source===second.sha256?[second,first]:[first,second];
        requireValue(next.source===old.sha256,'Die Paketfassungen gehören nicht unmittelbar zusammen. Beide Originale aufbewahren.');
        requireValue(old.records.length===next.records.length&&old.records.every((r,i)=>r.item.sha256===next.records[i].item.sha256),
          'Arbeitsdateien fehlen oder wurden verändert. Beide Originale aufbewahren.');
        requireValue(old.attachments.every(({link:a},i)=>{
          const b=next.attachments[i]?.link;
          return b&&a.parent===b.parent&&a.name===b.name&&a.sha256===b.sha256;
        }),'Frühere Anhänge fehlen oder ihre Zuordnung stimmt nicht überein. Beide Originale aufbewahren.');
        verified=next;
        report.push(`Paketwechsel ${old.version} → ${next.version} geprüft. Alle bisherigen Arbeitsdateien und Anhänge bytegleich erhalten. Neue Anhänge: ${next.attachments.length-old.attachments.length}.`);
      }
      const {records,attachments,version,source,sha256}=verified;
      return [
        ...report,`Paketformat ${version} · ${records.length} Arbeitsdateien · ${attachments.length} Anhänge vollständig geprüft. SHA-256 ${sha256}`,
        ...(source?['Ausgangspaket SHA-256 '+source]:[]),
        ...records.map(r=>`Datenformat ${r.item.version} · Fassung ${r.item.generation} · `+
          `${attachments.filter(a=>a.link.parent===r.item.sha256).length} Anhänge`+
          (r.restricted?' · Keine neuen Anhänge möglich.':''))
      ];
    }catch(e){return ['Paket nicht bestätigt · '+(e instanceof OfflineError?e.message:'Datei beschädigt oder nicht unterstützt.')];}
  }
  requireValue(files.length>0&&files.length<=10&&files.reduce((sum,file)=>sum+file.size,0)<=16*1024*1024,
    'Pro Prüfung höchstens zehn Dateien mit insgesamt 16 MiB auswählen.');
  const results:Result[]=[];
  for(const file of files){
    try{results.push(await inspect(file,password));}
    catch(e){results.push({label:'Nicht bestätigt · '+(e instanceof OfflineError?e.message:'Datei beschädigt oder nicht unterstützt.')});}
  }
  return results.map(r=>{
    if(!r.id)return r.label;
    const siblings=results.filter(s=>s!==r&&s.id===r.id);
    if(!siblings.length)return r.label;
    if(siblings.some(s=>s.generation===r.generation&&s.digest!==r.digest))
      return r.label+' · Abweichende Dateien derselben Fassung. Beide aufbewahren und vergleichen.';
    if(siblings.every(s=>s.digest===r.digest))return r.label+' · Bytegleiche Kopien.';
    return r.label+' · Mehrere Fassungen. Inhalt vergleichen, vorerst alle aufbewahren.';
  });
}
