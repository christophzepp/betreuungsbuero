import type {Pool} from 'pg';
import type {CareRepository} from '@betreuungsbuero/application/care';
import {careSections} from '@betreuungsbuero/contracts/care';
import {carePermission} from './care-permissions.ts';
export function guardedCare(pool:Pool,repo:CareRepository):CareRepository{return {
 ...repo,
 async importLegacyTable(a,c){await carePermission(pool,a,c.section,true);return repo.importLegacyTable(a,c);},
 async importTable(a,c){await carePermission(pool,a,c.section,true);return repo.importTable(a,c);},
 async tableReceipt(a,id,m){return repo.tableReceipt(a,id,m);},
 async read(a,id,s,e,c){const writable=await carePermission(pool,a,s);const page=await repo.read(a,id,s,e,c);return {...page,canWrite:page.canWrite&&writable};},
 async change(a,c){await carePermission(pool,a,c.section,true);return repo.change(a,c);},
 async receipt(a,id,m){const r=await repo.receipt(a,id,m);await carePermission(pool,a,r.section);return r;},
 async history(a,id,s,b){await carePermission(pool,a,s);return repo.history(a,id,s,b);},
 async attachments(a,id,s,e,b){await carePermission(pool,a,s);const writable=await carePermission(pool,a,'report-initial');const page=await repo.attachments(a,id,s,e,b);return {...page,canWrite:page.canWrite&&writable};},
 async attach(a,c){await carePermission(pool,a,c.section,true);return repo.attach(a,c);},
 async attachmentReceipt(a,id,m){const r=await repo.attachmentReceipt(a,id,m);await carePermission(pool,a,r.section);return r;},
 async dashboard(a,q){const writable=await carePermission(pool,a,q.kind==='contacts'?'contact-profile':'care-overview');if(q.kind==='overview'&&q.due!=='all')await carePermission(pool,a,'contact-profile');const page=await repo.dashboard(a,q);return {...page,items:page.items.map(r=>({...r,canWrite:r.canWrite&&writable}))};},
 async summary(a,id,q){for(const s of careSections.filter(s=>s.area===q.area))await carePermission(pool,a,s.id);return repo.summary(a,id,q);},
};}
