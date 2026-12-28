import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomBytes,randomUUID} from 'node:crypto';
import {authenticate,proof} from '../../ops/backup/files.ts';
export async function syntheticArchive(root:string,key:Buffer){
 const archive=join(root,'plain');await mkdir(archive);await mkdir(join(archive,'runtime'));
 await writeFile(join(archive,'database.dump'),Buffer.concat([Buffer.from('Synthetic confidential database'),randomBytes(180000)]));await writeFile(join(archive,'runtime','package.json'),'{"synthetic":true}');await writeFile(join(archive,'runtime','empty'),'');
 const files=await Promise.all(['database.dump','runtime/empty','runtime/package.json'].map(p=>proof(join(archive,p),p)));
 const manifest={schemaVersion:1,id:randomUUID(),createdAt:new Date().toISOString(),sourceIdentity:'a'.repeat(64),node:process.version,postgres:'synthetic',roles:[],tables:[{name:'public.poc_installation',rows:1,sha256:'b'.repeat(64)}],references:[],files,keyRequired:true,configurationIncluded:false,mode:'quiesced-logical'};
 const body=JSON.stringify(manifest);await writeFile(join(archive,'manifest.json'),body);await writeFile(join(archive,'manifest.hmac'),authenticate(body,key)+'\n');return {archive,manifest};
}
