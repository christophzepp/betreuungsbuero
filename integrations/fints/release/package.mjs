import {createHash} from 'node:crypto';
import {cp,readFile,writeFile,readdir,lstat,rename,mkdtemp} from 'node:fs/promises';
import {join,resolve,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../../',import.meta.url)),source=join(root,'integrations/fints');
const version=/<hbci.version>([.\d]+)<\/hbci.version>/.exec(await readFile(join(source,'pom.xml'),'utf8'))[1];
const jar='hbci4j-core-'+version+'-sources.jar';
const sources=process.argv[2];
if(!sources||!sources.endsWith(jar))throw Error('Pass matching HBCI4Java sources as argument');
const out=await mkdtemp(join(root,'dist/banking-stage-'));
async function copy(from,to){await cp(from,join(out,to),{recursive:true,errorOnExist:true,force:false});}
await copy(join(root,'dist/runtime'),'runtime');
await copy(join(root,'LICENSE'),'LICENSE');
for(const f of ['Dockerfile','compose.yaml','check.mjs','README.md','directory.mjs','DIRECTORY.md'])await copy(join(source,'release',f),f);
for(const f of ['fints.jar','blz.properties','COPYING','lib'])await copy(join(source,'target',f),'fints/'+f);
await copy(join(source,'README.md'),'fints/README.md');
await copy(join(source,'pom.xml'),'fints/source/pom.xml');
await copy(join(source,'src'),'fints/source/src');
await copy(resolve(sources),'fints/source/'+jar);
const hashes=[];
async function checksums(dir){
 for(const name of (await readdir(dir)).sort()){
  const path=join(dir,name),stat=await lstat(path),key=relative(out,path).replaceAll('\\','/');
  if(stat.isSymbolicLink()||/[\r\n]/.test(key)||/(^|\/)(node_modules|\.git|\.env)(\/|$)/.test(key))throw Error('Unexpected release input');
  if(stat.isDirectory())await checksums(path);
  else if(stat.isFile())hashes.push(createHash('sha256').update(await readFile(path)).digest('hex')+'  '+key+'\n');
  else throw Error('Unsupported file');
 }
}
await checksums(out);
for(const name of ['banking-center','banking-monitor','finance-bank-restore','office-bank','finance-bank-debt','finance-bank-report','finance-bank-references','finance-bank-file','finance-bank-documentation','fints-journal']){
 const file='packages/persistence/'+name+'.sql';
 if(!(await readFile(join(out,'runtime',file))).equals(await readFile(join(root,file))))throw Error('Rebuild before packaging '+name);
}
await writeFile(join(out,'SHA256SUMS'),hashes.join(''));
await rename(out,join(root,'dist/banking-0.8'));
console.log('dist/banking-0.8',hashes.length,'files');
