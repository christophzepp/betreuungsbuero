#!/usr/bin/env node
// Offline directory replacement. The preview binds the current file, import bytes,
// column choices and normalized output. No bank, DNS, shell or remote requests.
import {createHash,randomUUID} from 'node:crypto';
import {constants} from 'node:fs';
import {lstat,open,rename,unlink} from 'node:fs/promises';
import {basename,dirname,resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {isIP} from 'node:net';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const maxBytes=4_000_000;
function check(ok,code){if(!ok)throw new Error('DIRECTORY_'+code);}

function options(){
  const {values:v}=parseArgs({options:{
    current:{type:'string'},input:{type:'string'},activate:{type:'string'},
    columns:{type:'string'},header:{type:'boolean'},separator:{type:'string'}
  }});
  const flags=process.argv.slice(2).filter(s=>s.startsWith('--')).map(s=>s.split('=')[0]);
  check(new Set(flags).size===flags.length,'DUPLICATE_FLAG');
  check(v.current && v.input && basename(v.current)==='blz.properties','PATHS');
  check(v.activate===undefined || /^[0-9a-f]{64}$/.test(v.activate),'CONFIRMATION');
  check(v.columns!==undefined || !v.header && v.separator===undefined,'CSV_COLUMNS');
  const format={header:!!v.header,separator:v.separator??';',columns:null};
  if(v.columns!==undefined){
    check(/^[1-9]\d{0,2}(,[1-9]\d{0,2}){3}$/.test(v.columns),'CSV_COLUMNS');
    format.columns=v.columns.split(',').map(k=>Number(k)-1);
    check(new Set(format.columns).size===4 && [';',',','\t'].includes(format.separator),'CSV_FORMAT');
  }
  return {current:resolve(v.current),input:resolve(v.input),activate:v.activate,format};
}

async function load(path){
  const s=await lstat(path);
  check(s.isFile() && s.size>0 && s.size<=maxBytes && (process.platform==='win32' || !(s.mode&0o002)),'FILE');
  const file=await open(path,constants.O_RDONLY|(constants.O_NOFOLLOW??0));
  try{
    const info=await file.stat();
    check(info.dev===s.dev && info.ino===s.ino && info.size===s.size,'FILE_CHANGED');
    const bytes=await file.readFile();
    check(bytes.length===s.size,'FILE_CHANGED');
    return {bytes,info,digest:hash(bytes)};
  }finally{await file.close();}
}

function endpoint(value,line){
  // Deliberately narrow import syntax. Preserve the full path in the review.
  const m=/^https:\/\/([a-z0-9.-]{1,253})(?::443)?(\/[a-z0-9_~./-]*)?$/i.exec(value);
  check(m && !isIP(m[1]) && /\.[a-z]{2,63}$/i.test(m[1]) &&
    !/\.(local|internal|localhost|home\.arpa)$/i.test(m[1]) &&
    m[1].split('.').every(p=>/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i.test(p)) &&
    !m[2]?.split('/').some(s=>s==='.' || s==='..'),'HTTPS_LINE_'+line);
  return new URL(value).href;
}

// Single physical CSV record, doubled quotes within quoted cells. Reject ambiguous rows.
function csv(row,separator,line){
  const cells=[];
  let i=0;
  for(;;){
    let value='';
    if(row[i]==='"'){
      i++;
      for(;;){
        check(i<row.length,'CSV_LINE_'+line);
        if(row[i]!=='"'){value+=row[i++];continue;}
        if(row[++i]!=='"')break;
        value+='"';i++;
      }
    }else{
      while(i<row.length && row[i]!==separator){
        check(row[i]!=='"','CSV_LINE_'+line);value+=row[i++];
      }
    }
    cells.push(value);
    if(i===row.length)return cells;
    check(row[i++]===separator,'CSV_LINE_'+line);
  }
}

function parse(bytes,{columns,header,separator}={}){
  const rows=new TextDecoder('utf-8',{fatal:true}).decode(bytes).split(/\r?\n/);
  const map=new Map(),seen=new Set();
  let width;
  for(const [index,row] of rows.entries()){
    const line=index+1;
    if(!row.trim() || !columns && /^[#!]/.test(row))continue;
    check(row.length<=16384 && !/[\u0000-\u0008\u000a-\u001f\u007f\u2028-\u202e\u2066-\u2069]/u.test(row),'TEXT_LINE_'+line);
    let cells;
    if(columns){
      const fields=csv(row,separator,line);
      width??=fields.length;
      check(width===fields.length && width>Math.max(...columns),'COLUMNS_LINE_'+line);
      if(header){header=false;continue;}
      cells=columns.map(i=>fields[i]);
    }else{
      const fields=row.slice(9).split('|');
      check(/^\d{8}=/.test(row) && fields.length>=6,'PROPERTIES_LINE_'+line);
      cells=[row.slice(0,8),fields[0],fields[1],fields[5]];
    }
    const [blz,name,city,address]=cells.map(s=>s.trim());
    check(/^\d{8}$/.test(blz) && !seen.has(blz),'BLZ_LINE_'+line);
    seen.add(blz);
    if(!address)continue;
    check(name && name.length<=200 && city.length<=200 && !/[|\t]/.test(name+city),'LABEL_LINE_'+line);
    map.set(blz,{name,city,url:endpoint(address,line)});
  }
  check(map.size>0,'EMPTY');
  return map;
}

function compare(current,input,format){
  const old=parse(current.bytes),candidate=parse(input.bytes,format);
  const changes=[],lines=[];
  for(const blz of [...new Set([...old.keys(),...candidate.keys()])].sort()){
    const before=old.get(blz)??null,after=candidate.get(blz)??null;
    if(after)lines.push(blz+'='+after.name+'|'+after.city+'||||'+after.url+'||300|\n');
    if(JSON.stringify(before)!==JSON.stringify(after))
      changes.push({blz,kind:!before?'added':!after?'removed':before.url!==after.url?'endpoint':'label',before,after});
  }
  const output=Buffer.from(lines.join(''));
  check(output.length<=maxBytes && parse(output).size===candidate.size,'OUTPUT');
  return {output,summary:{currentCount:old.size,newCount:candidate.size,changes}};
}

async function saveNew(file,bytes,info){
  const fd=await open(file,'wx',0o600);
  try{
    await fd.writeFile(bytes);
    if(process.platform!=='win32'){
      const {uid,gid}=await fd.stat();
      if(uid!==info.uid || gid!==info.gid)await fd.chown(info.uid,info.gid);
      await fd.chmod(info.mode&0o644);
    }
    await fd.sync();
  }finally{await fd.close();}
}

async function activate(path,current,output){
  const lock=path+'.lock',writer=await open(lock,'wx',0o600);
  const backup=path+'.'+randomUUID()+'.bak',temp=path+'.'+randomUUID()+'.tmp';
  try{
    check((await load(path)).digest===current.digest,'STALE_BASE');
    await saveNew(backup,current.bytes,current.info);
    await saveNew(temp,output,current.info);
    check((await load(path)).digest===current.digest,'STALE_BASE');
    await rename(temp,path);
    return backup;
  }finally{
    await writer.close();
    await unlink(lock);
    await unlink(temp).catch(()=>{});
  }
}

async function run(){
  const args=options();
  const parent=await lstat(dirname(args.current));
  check(parent.isDirectory() && (process.platform==='win32' || !(parent.mode&0o022)),'TRUSTED_DIRECTORY');
  const current=await load(args.current),input=await load(args.input);
  const {output,summary}=compare(current,input,args.format);
  const format={...args.format,columns:args.format.columns?.map(index=>index+1)??null};
  const plan={version:1,path:args.current,format,previous:current.digest,
    input:input.digest,output:hash(output),...summary};
  const confirmation=hash(JSON.stringify(plan));
  if(!args.activate)return {mode:'preview',...plan,confirmation};
  check(args.activate===confirmation,'STALE_PREVIEW');
  check(plan.changes.length>0,'UNCHANGED');
  const backup=await activate(args.current,current,output);
  return {mode:'activated',path:args.current,backup,previous:current.digest,output:plan.output,count:plan.newCount};
}

try{console.log(JSON.stringify(await run(),null,2));}
catch(e){
  console.error(/^DIRECTORY_[A-Z0-9_]+$/.test(e.message)?e.message:'DIRECTORY_INPUT_OR_ACCESS_ERROR');
  process.exitCode=1;
}
