import {mkdtemp,open,rm} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import type {CommunicationIngest} from '@betreuungsbuero/application/communication-mail';
import type {DocumentStore} from '@betreuungsbuero/application/document-ports';
import {attachmentValue} from '@betreuungsbuero/contracts/communication';
// Provider streams have no trustworthy SHA-256 until consumed. A private bounded
// spool supplies the digest to the immutable document store without buffering blobs.
export function communicationSpool(store:DocumentStore):CommunicationIngest{let active=0;return async(id,parentId,name,stream)=>{if(active>=4)throw Error('COMMUNICATION_SPOOL_BUSY');active++;let directory='';try{directory=await mkdtemp(join(tmpdir(),'comm-attachment-'));const path=join(directory,'bytes'),file=await open(path,'wx',0o600),hash=createHash('sha256');let bytes=0;try{for await(const chunk of stream){bytes+=chunk.byteLength;if(bytes>25*1024*1024)throw Error('COMMUNICATION_ATTACHMENT_LIMIT');hash.update(chunk);let offset=0;while(offset<chunk.byteLength){const written=await file.write(chunk,offset,chunk.byteLength-offset);if(!written.bytesWritten)throw Error('COMMUNICATION_SPOOL_WRITE');offset+=written.bytesWritten;}}await file.sync();}finally{await file.close();}const a=attachmentValue({id,parentId,name,bytes,sha256:hash.digest('hex')}),spec={schemaVersion:1 as const,filename:name,bytes,sha256:a.sha256,baseVersionId:null};await store.stage(id,spec,createReadStream(path));await store.inspect(id,spec);return a;}finally{if(directory)await rm(directory,{recursive:true,force:true});active--;}};}
