import {createVault,maxEnvelopeBytes,openVault,parseEnvelope} from '@betreuungsbuero/offline/vault-crypto';
import {requireValue,type Scope} from '@betreuungsbuero/offline/vault-model';
import {formRestriction,openFormFile,openPortable} from '@betreuungsbuero/offline/portable';
import {leaseCurrent} from '@betreuungsbuero/offline/policy';
import {sha256} from './pdf.ts';

const limit=16*1024*1024,headerLimit=65536,attachmentLimit=20*1024*1024;
const maximum=limit+headerLimit+12+attachmentLimit+10*(12+16);
const decode=(bytes:Uint8Array)=>new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
const encode=(value:string)=>new TextEncoder().encode(value);
type Item={sha256:string;size:number;id:string;generation:number;version:number};
type Link={parent:string;name:string;size:number;sha256:string};
type Manifest={created:string;items:Item[]}&({kind:'portable-selection.v1'}|
  {kind:'portable-selection.v2';source:string;links:Link[]});
type RecordFile={item:Item;bytes:Uint8Array<ArrayBuffer>;scope:Scope;description:string;target:string;restricted:boolean};
type Attachment={link:Link;bytes:Uint8Array<ArrayBuffer>};
const owner=(s:Scope)=>JSON.stringify([s.origin,s.installationId,s.actor]);
const keys=(obj:object)=>Object.keys(obj).sort().join(',');
const digest=(s:string)=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);

// Names are encrypted metadata for display only. Never reuse them as paths or MIME types.
function suffix(name:string){
  requireValue(typeof name==='string'&&name.length<=180&&name.trim()===name&&
    !/[\\/:*?"<>|\p{Cc}\p{Cf}]/u.test(name)&&!name.startsWith('.')&&
    /\.(pdf|jpg|jpeg|png|txt|wav|mp3|m4a|ogg|webm)$/i.test(name),
    'Bitte PDF, JPG, PNG, TXT, WAV, MP3, M4A, OGG oder WebM mit einfachem Dateinamen wählen.');
  return name.slice(name.lastIndexOf('.')).toLowerCase();
}
function parseManifest(value:unknown){
  const m=value as Manifest;
  requireValue(m&&((m.kind==='portable-selection.v1'&&keys(m)==='created,items,kind')||
    (m.kind==='portable-selection.v2'&&keys(m)==='created,items,kind,links,source'))&&
    typeof m.created==='string'&&new Date(m.created).toISOString()===m.created&&
    Array.isArray(m.items)&&m.items.length>=1&&m.items.length<=10);
  let total=0;
  for(const item of m.items){
    requireValue(item&&keys(item)==='generation,id,sha256,size,version'&&
      Number.isSafeInteger(item.size)&&item.size>0&&item.size<=maxEnvelopeBytes&&digest(item.sha256));
    total+=item.size;
  }
  requireValue(total<=limit);
  if(m.kind==='portable-selection.v2'){
    requireValue(digest(m.source)&&Array.isArray(m.links)&&m.links.length<=10);
    const seen=new Set<string>();let size=0;
    for(const a of m.links){
      requireValue(a&&keys(a)==='name,parent,sha256,size'&&digest(a.sha256)&&Number.isSafeInteger(a.size)
        &&a.size>0&&m.items.some(i=>i.sha256===a.parent));
      suffix(a.name);
      size+=a.size;
      requireValue(size<=attachmentLimit&&!seen.has(a.sha256),'Anhang doppelt oder Anhänge größer als 20 MiB.');
      seen.add(a.sha256);
    }
  }
  return m;
}

async function inspect(bytes:Uint8Array<ArrayBuffer>,password:string):Promise<RecordFile>{
  const source=decode(bytes);
  const form=JSON.parse(source)?.scope?.mode==='form-draft'?await openFormFile(source,password):null;
  const {work,envelope}=form??await openPortable(source,password);
  const {scope,vaultId:id,generation}=envelope;
  const item={id,generation,version:work.version,size:bytes.byteLength,sha256:await sha256(bytes)};
  const [caseId,kind,revision,entry]='target' in work?
    [work.target.caseId,work.target.kind==='care'?work.target.section:work.target.kind,work.revision,'entryId' in work.target?work.target.entryId:null]:
    [work.caseId,work.version===1?'health':'documentation',work.baseRevision,'entryId' in work?work.entryId:null];
  const target=JSON.stringify([caseId,kind,entry||null]);
  const description=`Fall ${caseId} · ${kind}${entry?' · '+entry:''} · Revision ${revision} · Fassung ${generation} · ${item.size} Byte`;
  const restricted=!scope.lease||!leaseCurrent(scope)||!!(form&&formRestriction(form))||
    ('phase' in work&&['sending','conflict'].includes(work.phase));
  return {bytes,item,scope,target,description,restricted};
}

function verify(records:RecordFile[],scope:Scope){
  const ids=new Set<string>(),targets=new Set<string>();
  for(const r of records){
    requireValue(owner(r.scope)===owner(scope),'Nur Dateien desselben Büros und Zugangs zusammenstellen.');
    requireValue(!ids.has(r.item.id)&&!targets.has(r.target),'Mehrere Fassungen derselben Datei oder desselben Eintrags. Zuerst getrennt vergleichen.');
    ids.add(r.item.id);targets.add(r.target);
  }
}

// Every package gets a fresh vault. Bind each attachment to that exact authenticated
// header (including order, lengths, parent file hashes and names) and its own position.
function aad(headerSha:string,index:number){
  return encode(JSON.stringify(['portable-attachment.v2',headerSha,index]));
}
async function assemble(records:RecordFile[],password:string,attachments:Attachment[]=[],source?:string){
  const {origin,actor,installationId}=records[0].scope;
  const scope:Scope={origin,actor,installationId,deviceId:crypto.randomUUID(),mode:'form-draft'};
  verify(records,scope);
  const base={created:new Date().toISOString(),items:records.map(r=>r.item)};
  const value:Manifest=source?
    {...base,kind:'portable-selection.v2',source,links:attachments.map(a=>a.link)}:
    {...base,kind:'portable-selection.v1'};
  const vault=await createVault(value,scope,password,parseManifest);
  const header=encode(JSON.stringify(vault.envelope)),prefix=new Uint8Array(12);
  requireValue(header.length<=headerLimit);prefix.set(encode(source?'BBPACK2\n':'BBPACK1\n'));
  new DataView(prefix.buffer).setUint32(8,header.length);
  const parts:BlobPart[]=[prefix,header,...records.map(r=>r.bytes)];
  const hash=await sha256(header);
  for(const [index,a] of attachments.entries()){
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(hash,index)},vault.key,a.bytes);
    parts.push(iv,cipher);
  }
  return new Blob(parts,{type:'application/octet-stream'});
}

// The authenticated manifest protects order, counts and exact bytes. Individual encrypted
// files are not regenerated and retain their original lease, recipient and revision.
export async function pack(files:File[],password:string){
  requireValue(files.length>=1&&files.length<=10&&files.reduce((sum,f)=>sum+f.size,0)<=limit,
    'Höchstens zehn Dateien mit insgesamt 16 MiB auswählen.');
  const records:RecordFile[]=[];
  for(const f of files){
    requireValue(f.size<=maxEnvelopeBytes,'Eine Arbeitsdatei ist zu groß.');
    records.push(await inspect(new Uint8Array(await f.arrayBuffer()),password));
  }
  return assemble(records,password);
}

export async function unpack(file:Blob,password:string){
  requireValue(file.size>=12&&file.size<=maximum,'Paketgröße ungültig.');
  const bytes=new Uint8Array(await file.arrayBuffer());
  const magic=decode(bytes.subarray(0,8));
  requireValue(magic==='BBPACK1\n'||magic==='BBPACK2\n','Unbekannte Paketfassung. Ursprüngliches Programm und Dateien aufbewahren.');
  const size=new DataView(bytes.buffer).getUint32(8);
  requireValue(size>=1&&size<=headerLimit&&size+12<bytes.length);
  const raw=bytes.subarray(12,12+size),header=parseEnvelope(JSON.parse(decode(raw)));
  requireValue(header.scope.mode==='form-draft'&&header.format===1&&header.generation===1);
  const {work,key}=await openVault(header,password,header.scope.origin,parseManifest);
  const version=work.kind==='portable-selection.v2'?2:1;
  requireValue(magic==='BBPACK'+version+'\n','Paketfassung stimmt nicht mit dem Inhalt überein.');
  let offset=12+size;const records:RecordFile[]=[];
  for(const item of work.items){
    const part=bytes.subarray(offset,offset+item.size);offset+=item.size;
    requireValue(part.length===item.size&&await sha256(part)===item.sha256,'Eine Arbeitsdatei fehlt oder wurde verändert. Keine Datei freigegeben.');
    const record=await inspect(part,password);
    requireValue(record.item.id===item.id&&record.item.generation===item.generation&&record.item.version===item.version);
    records.push(record);
  }
  verify(records,header.scope);
  const attachments:Attachment[]=[];
  if(work.kind==='portable-selection.v2'){
    const hash=await sha256(raw);
    for(const [index,link] of work.links.entries()){
      const iv=bytes.subarray(offset,offset+12);offset+=12;
      const cipher=bytes.subarray(offset,offset+link.size+16);offset+=link.size+16;
      const problem='Anhang fehlt oder wurde verändert. Keine Datei freigegeben.';
      requireValue(cipher.length===link.size+16,problem);
      const data=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:aad(hash,index)},key,cipher).catch(()=>null);
      requireValue(data&&data.byteLength===link.size,problem);
      const plain=new Uint8Array(data);
      requireValue(await sha256(plain)===link.sha256,problem);
      attachments.push({link,bytes:plain});
    }
  }
  requireValue(offset===bytes.length,'Unerwartete Daten am Paketende.');
  return {created:work.created,version,records,attachments,sha256:await sha256(bytes),
    source:work.kind==='portable-selection.v2'?work.source:null};
}

// Always inspect the original again. No edited metadata or plaintext from the DOM
// is carried over. Failure cannot overwrite the original package or its signatures.
export async function upgrade(file:Blob,password:string,expected:string,additions:{parent:string;file:File}[]){
  const original=await unpack(file,password);
  requireValue(original.sha256===expected,'Das Ausgangspaket hat sich geändert. Bitte nochmals öffnen.');
  const {records,attachments}=original;
  requireValue(attachments.length+additions.length<=10&&
    additions.reduce((s,a)=>s+a.file.size,attachments.reduce((s,a)=>s+a.link.size,0))<=attachmentLimit,
    'Höchstens zehn Anhänge mit zusammen 20 MiB auswählen.');
  const parents=additions.map(({parent})=>records.find(r=>r.item.sha256===parent));
  function check(){
    for(const record of parents)requireValue(record&&!record.restricted&&leaseCurrent(record.scope),
      'Neue Anhänge benötigen eine zugeordnete Arbeitsdatei mit gültiger Offlinefreigabe.');
  }
  check();
  for(const {parent,file:f} of additions){
    suffix(f.name);requireValue(f.size>0,'Ein Anhang ist leer.');
    const bytes=new Uint8Array(await f.arrayBuffer());
    requireValue(bytes.byteLength===f.size);
    attachments.push({link:{parent,name:f.name,size:f.size,sha256:await sha256(bytes)},bytes});
  }
  const upgraded=await assemble(records,password,attachments,original.sha256);
  check();
  return upgraded;
}
export function suggestedName(link:Link){return 'anhang-'+link.sha256.slice(0,16)+suffix(link.name);}
