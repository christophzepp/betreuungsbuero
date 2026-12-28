import {mkdtemp,open,rm} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {Fault} from '@betreuungsbuero/contracts';
import type {FileSpool} from '@betreuungsbuero/application/file-ports';
export function fileSpool():FileSpool{let active=0;return async(name,size,chunks,consume)=>{if(active>=4)throw new Fault(429,'RATE_LIMITED','Vier Dateiübertragungen laufen bereits.');active++;let dir='';try{dir=await mkdtemp(join(tmpdir(),'file-upload-'));const path=join(dir,'bytes'),h=await open(path,'wx',0o600),hash=createHash('sha256');let bytes=0;try{for await(const chunk of chunks){bytes+=chunk.byteLength;if(bytes>size)throw new Fault(413,'BODY_TOO_LARGE','Mehr Bytes als vorgemerkt.');hash.update(chunk);let offset=0;while(offset<chunk.length){const r=await h.write(chunk,offset,chunk.length-offset);if(!r.bytesWritten)throw Error('FILE_SPOOL_WRITE');offset+=r.bytesWritten;}}if(bytes!==size)throw new Fault(422,'UPLOAD_MISMATCH','Datei unvollständig übertragen.');await h.sync();}finally{await h.close();}const stream=createReadStream(path);try{return await consume(hash.digest('hex'),stream);}finally{stream.destroy();}}catch(e){if(['ENOSPC','EDQUOT'].includes((e as NodeJS.ErrnoException).code??''))throw new Fault(507,'STORAGE_FULL','Speicher für den Upload ist voll. Original bleibt unverändert.');throw e;}finally{if(dir)await rm(dir,{recursive:true,force:true});active--;}};}
