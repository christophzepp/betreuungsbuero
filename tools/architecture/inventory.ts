import {testTitles} from './test-titles.ts';
import {readFileSync,writeFileSync,existsSync,mkdirSync} from 'node:fs';
import {resolve,relative} from 'node:path';
import {pathToFileURL} from 'node:url';
import {dictionary,fields} from '../../packages/contracts/dictionary.ts';
import {openapi,apiRoutes} from '../../packages/contracts/openapi.ts';
import {sources,hash} from '../build/files.ts';
import {walk} from './check.ts';
import {accesses,htmlScripts,functionPaths} from './legacy-access.ts';
const plan='docs/architektur/server-first-2026-09',out=plan+'/umsetzung';
type Group={owners:string[];ownerPrefix?:string;store:string[];code:string[];tests:string[];rights:string;effects:string[];remaining:string};
type Mapping={moduleOwners:Record<string,string[]>;groups:Record<string,Group>;moduleGroups:Record<string,string>;requirements:Record<string,{checks:string[];remaining:string}>};
export function technicalInventory(root:string){
 const read=(path:string)=>readFileSync(resolve(root,path),'utf8'),json=(path:string)=>JSON.parse(read(path));
 const mapping=json('tools/architecture/inventory-map.json') as Mapping,catalog=json(out+'/funktionskatalog.json'),stock=json(out+'/quellinventar.json');
 const requirements=json(plan+'/anforderungsabgleich.json'),allRequirements=[...requirements.developerFeedback,...requirements.userRequirements];
 const actualIds=allRequirements.map(r=>r.id).sort();if(JSON.stringify(Object.keys(mapping.requirements).sort())!==JSON.stringify(actualIds))throw Error('INVENTORY_REQUIREMENT_MAPPING_INCOMPLETE');
 const sourceInputs=sources(root),sourceIdentity=hash(JSON.stringify(sourceInputs));
 const reference=(path:string)=>{if(!path||path.includes('..')||path.startsWith('/')||!existsSync(resolve(root,path)))throw Error('INVENTORY_REFERENCE_MISSING: '+path);const text=read(path);return {path,sha256:hash(text),tests:/\.[cm]?[jt]sx?$/.test(path)?testTitles(text):[],executed:false};};
 const sqlFiles=walk(resolve(root,'packages/persistence')).filter(p=>p.endsWith('.sql'));
 const sqlTables=new Map<string,{source:string;line:number}>();const sqlWrites:{table:string;operation:string;source:string;line:number}[]=[];
 for(const path of sqlFiles){const source=relative(root,path).replaceAll('\\','/'),text=readFileSync(path,'utf8');
  for(const m of text.matchAll(/\bCREATE TABLE\s+(?:IF NOT EXISTS\s+)?(?:public\.)?(poc_[a-z0-9_]+)/gi))sqlTables.set(m[1],{source,line:text.slice(0,m.index).split('\n').length});
  for(const m of text.matchAll(/\b(INSERT INTO|UPDATE|DELETE FROM)\s+(?:public\.)?(poc_[a-z0-9_]+)/gi))sqlWrites.push({table:m[2],operation:m[1].toUpperCase(),source,line:text.slice(0,m.index).split('\n').length});
 }
 for(const [name,group] of Object.entries(mapping.groups)){for(const path of [...group.code,...group.tests])reference(path);for(const table of group.store)if(!sqlTables.has(table))throw Error('INVENTORY_STORE_MISSING: '+name+'/'+table);}
 const fieldRows=fields.map(field=>{
  const found=Object.entries(mapping.groups).filter(([,g])=>g.owners.includes(field.owner)||g.ownerPrefix&&field.owner.startsWith(g.ownerPrefix));
  if(found.length!==1)throw Error('INVENTORY_FIELD_OWNER: '+field.id+'/'+field.owner);
  const [group,definition]=found[0];return {...field,group,storage:definition.store,writePath:field.write==='command'?'validated command → application service → restricted PostgreSQL role':field.write,rights:definition.rights,sideEffects:definition.effects,checks:definition.tests};
 });
 const modules=catalog.modules.map((m:any)=>{const group=mapping.moduleGroups[m.id],profile=mapping.groups[group];if(!profile)throw Error('INVENTORY_MODULE_MAPPING_MISSING: '+m.id);
  return {...m,group,status:'technical_mapping_with_explicit_limits',fieldInventoryComplete:false,writeChannelsComplete:false,fields:fieldRows.filter(f=>f.group===group&&(!mapping.moduleOwners[m.id]||mapping.moduleOwners[m.id].includes(f.owner))).map(f=>f.id),sharedDomainFields:true,storage:profile.store,rights:profile.rights,sideEffects:profile.effects,targetSources:profile.code.map(reference),checks:profile.tests.map(reference),remaining:profile.remaining};
 });
 if(modules.length!==32||Object.keys(mapping.moduleGroups).length!==32)throw Error('INVENTORY_MODULE_COUNT');
 const requirementRows=allRequirements.map(r=>({id:r.id,requirement:r.original,packages:r.packages,checks:mapping.requirements[r.id].checks.map(reference),remaining:mapping.requirements[r.id].remaining,productAcceptance:'not_accepted',technicalReviewer:null,businessReviewer:null}));
 const legacy:{path:string;sha256:string;accesses:ReturnType<typeof accesses>;parseErrors:{script:number;line:number;reason:string}[];kind:string}[]=[];
 for(const file of stock.sources){
  const text=read(file.path);if(hash(text)!==file.sha256)throw Error('INVENTORY_STALE_LEGACY_SOURCE: '+file.path);
  const entries:ReturnType<typeof accesses>=[],errors:{script:number;line:number;reason:string}[]=[];
  if(file.path.endsWith('.html')){for(const script of htmlScripts(text)){try{entries.push(...accesses(script.code,script.line));}catch(e){errors.push({script:script.index,line:script.line,reason:String((e as Error).message).slice(0,200)});}}}
  else if(/\.[cm]?[jt]s$/.test(file.path)){try{entries.push(...accesses(text));}catch(e){errors.push({script:0,line:1,reason:String((e as Error).message).slice(0,200)});}}
  legacy.push({path:file.path,sha256:file.sha256,accesses:entries,parseErrors:errors,kind:file.path.endsWith('.sh')?'shell-covered-by-source-inventory':'javascript-syntax'});
 }
 const functionInventory=legacy.map(source=>({source:source.path,sha256:source.sha256,functions:functionPaths(source.accesses)}));
 const byTail=new Map<string,typeof fieldRows>();for(const f of fieldRows){const tail=f.path.split('.').at(-1)!;byTail.set(tail,[...(byTail.get(tail)??[]),f]);}
 const fieldLinks=new Map<string,{source:string;line:number;kind:string;scope:string|null}[]>();
 for(const source of legacy)for(const access of source.accesses){const normalized=access.path.replaceAll('.[]','');for(const field of byTail.get(normalized.split('.').at(-1)!)??[]){const path=field.path.replaceAll('.[]','');if(normalized.endsWith('.'+path)){const refs=fieldLinks.get(field.id)??[];refs.push({source:source.path,line:access.line,kind:access.kind,scope:access.scope});fieldLinks.set(field.id,refs);}}}
 const operations=Object.entries(openapi.paths).flatMap(([path,methods])=>Object.entries(methods as Record<string,unknown>).filter(([,v])=>v&&typeof v==='object'&&'operationId' in v).map(([method,v])=>({path,method,operationId:(v as {operationId:string}).operationId,mutating:!['get','head','options'].includes(method)})));
 return {report:{schemaVersion:1,sourceIdentity,legacyIdentity:hash(JSON.stringify(legacy.map(({path,sha256})=>({path,sha256})))),dictionaryVersion:dictionary.version,status:'technical_inventory_not_independent_acceptance',limits:['Static accesses include UI/library members and dynamic keys; they are candidates, not a complete semantic legacy field mapping.','Field completeness covers registered target contracts only. Unknown original fields remain preserved and require explicit mapping.','Linked checks are executable/reference evidence locations, not an assertion that all requirements or modules passed.'],counts:{modules:modules.length,fields:fieldRows.length,requirements:requirementRows.length,operations:operations.length,tables:sqlTables.size,sqlWriteSites:sqlWrites.length,legacySources:legacy.length,legacyAccesses:legacy.reduce((n,f)=>n+f.accesses.length,0),legacyFunctions:legacy.reduce((n,f)=>n+f.accesses.filter(a=>a.kind==='function').length,0),legacyDefinitions:legacy.reduce((n,f)=>n+f.accesses.filter(a=>a.kind==='define').length,0),functionsWithDirectWrites:functionInventory.reduce((n,s)=>n+s.functions.filter(f=>f.writes.length).length,0),fieldsWithStaticLegacyReferences:fieldLinks.size,dynamicAccesses:legacy.reduce((n,f)=>n+f.accesses.filter(a=>a.computed).length,0),parseErrors:legacy.reduce((n,f)=>n+f.parseErrors.length,0)},modules,fields:fieldRows.map(f=>({...f,legacyStaticReferences:fieldLinks.get(f.id)??[],legacyMatchIsSemanticProof:false})),operations,routeAdapters:apiRoutes,tables:Object.fromEntries(sqlTables),sqlWrites,requirements:requirementRows,crossSections:catalog.crossSections.map((x:any)=>({...x,status:'independent_review_pending',relatedChecks:[...new Set(requirementRows.flatMap(r=>r.checks.map(c=>c.path)))].filter(p=>/ap22|ap23|backup|offline|resources|policy|architecture/.test(p))}))},legacy,functionInventory};
}
export function writeInventory(root:string){const {report,legacy,functionInventory}=technicalInventory(root),directory=resolve(root,out);mkdirSync(directory,{recursive:true});writeFileSync(resolve(directory,'ap00-gesamtinventar.json'),JSON.stringify(report,null,2)+'\n');writeFileSync(resolve(directory,'ap00-altzugriffe.json'),JSON.stringify({schemaVersion:1,sourceIdentity:report.sourceIdentity,legacyIdentity:report.legacyIdentity,sources:legacy},null,2)+'\n');
 writeFileSync(resolve(directory,'ap00-funktionswege.json'),JSON.stringify({schemaVersion:1,sourceIdentity:report.sourceIdentity,legacyIdentity:report.legacyIdentity,limits:'Direct lexical accesses only. Effect categories are candidates; calls are not a resolved semantic call graph.',sources:functionInventory},null,2)+'\n');
 const lines=['# AP00 – technischer Alt-/Neuabgleich','',`Quellidentität: \`${report.sourceIdentity}\`.`, '', 'Dieser Abgleich erfasst die Zielverträge und statische Altzugriffe. Er bestätigt weder vollständige Funktionsgleichheit noch die unabhängige Abnahme. Dynamische Schlüssel und dokumentierte Funktionsreste bleiben ausdrücklich offen.','', '| Bestand | Anzahl |','|---|---|',...Object.entries(report.counts).map(([k,v])=>`| ${k} | ${v} |`),'','## Fachbereiche','','| Bereich | Speicher | Rechte | Nebenwirkungen | Rest |','|---|---|---|---|---|',...report.modules.map((m:any)=>`| ${m.id} ${m.name} | ${m.storage.join(', ')} | ${m.rights} | ${m.sideEffects.join(', ')} | ${m.remaining} |`),'','## Anforderungen und Prüfungen','','Alle 55 IDs besitzen konkrete Prüfreferenzen. Noch nicht ausgeführte und erst in Folgepaketen erfüllbare Nachweise bleiben offen.','','| ID | Anforderung | Prüfungen / Referenzen | Ausstehender Nachweis |','|---|---|---|---|',...report.requirements.map(r=>`| ${r.id} | ${r.requirement} | ${r.checks.map(c=>c.path).join('<br>')} | ${r.remaining} |`),'','Die JSON-Dateien enthalten Feldpfade, Schreibregeln, Quellzeilen, Prüftitel, Datei-Hashes und sämtliche statischen Kandidaten ohne Falldaten.'];writeFileSync(resolve(directory,'ap00-gesamtinventar.md'),lines.join('\n')+'\n');return report.counts;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)console.log(JSON.stringify(writeInventory(process.cwd())));
