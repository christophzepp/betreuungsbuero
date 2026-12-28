import type {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {migrationSnapshot,migrationPolicy,migrationCase} from './migration-fixture.ts';
import type {CareImportMapping} from '@betreuungsbuero/contracts/care-import';
import type {ColumnRule} from '@betreuungsbuero/contracts/migration';
export async function careImportFixture(root:string,mutate?:(db:DatabaseSync)=>void){
 const snapshot=await migrationSnapshot(root,db=>{
  db.exec(`ALTER TABLE cases ADD COLUMN owner_user_id INTEGER; ALTER TABLE cases ADD COLUMN archived INTEGER DEFAULT 0; ALTER TABLE cases ADD COLUMN archived_at TEXT; ALTER TABLE cases ADD COLUMN file_number TEXT DEFAULT '';
    ALTER TABLE users ADD COLUMN allow_local INTEGER DEFAULT 1; ALTER TABLE users ADD COLUMN is_admin INTEGER DEFAULT 0; ALTER TABLE users ADD COLUMN permissions_json TEXT;
    ALTER TABLE case_access ADD COLUMN level TEXT DEFAULT 'read'; CREATE TABLE case_reports(id INTEGER PRIMARY KEY,case_id TEXT,report_id TEXT,data_json TEXT);
    CREATE TABLE betreuung_overview_entries(id INTEGER PRIMARY KEY,case_id TEXT,period_start TEXT,aenderungsart TEXT,uebergabe_an TEXT);`);
  db.prepare('UPDATE cases SET label=?,archived=1,archived_at=?,owner_user_id=91 WHERE id=?').run('Altfälle','2026-09-28 14:03:04','legacy-id-without-uuid');
  db.prepare('UPDATE users SET permissions_json=?').run(JSON.stringify({local:{viewCases:true,editCases:true,caseManagement:true},online:{viewCases:true,editCases:false,caseManagement:false}}));
  db.prepare('INSERT INTO case_reports VALUES(?,?,?,?)').run(1,migrationCase,'initial',JSON.stringify({fields:{health_notes:{value:'Bewusst manuell',source:'manual',reviewed:true}}}));
  db.prepare('INSERT INTO office_json VALUES(?,?)').run('kontaktmonitor',JSON.stringify({entries:[{id:'original-monitor',caseId:migrationCase,turnusDays:30,baseline:'2026-09-01',lastContact:'2026-09-28',lastArt:'Besuch'}]}));
  db.prepare('INSERT INTO betreuung_overview_entries VALUES(?,?,?,?,?)').run(77,migrationCase,'2026-07-01','Neuaufnahme','');
  mutate?.(db);
 });
 const policy=structuredClone(migrationPolicy),text:ColumnRule={types:['text']},optional:ColumnRule={types:['null','text']},integer:ColumnRule={types:['integer']};
 Object.assign(policy.tables.cases.columns,{owner_user_id:{types:['null','integer']},archived:integer,archived_at:optional,file_number:text});
 Object.assign(policy.tables.users.columns,{allow_local:integer,is_admin:integer,permissions_json:{types:['text'],json:{type:'object',properties:Object.fromEntries(['local','online'].map(k=>[k,{type:'object',properties:{viewCases:{type:'boolean'},editCases:{type:'boolean'},caseManagement:{type:'boolean'}}}]))}}});
 policy.tables.case_access.columns.level=text;
 policy.tables.case_reports={identity:['id'],columns:{id:integer,case_id:text,report_id:text,data_json:{types:['text'],json:{type:'object',properties:{fields:{type:'object',properties:{health_notes:{type:'object',properties:{value:{type:'string'},source:{type:'string'},reviewed:{type:'boolean'}}}}}}}}}};
 policy.tables.betreuung_overview_entries={identity:['id'],columns:{id:integer,case_id:text,period_start:text,aenderungsart:text,uebergabe_an:text}};
 const office=policy.tables.office_json.columns.data_json.json!;if(office.type!=='object')throw new Error('fixture');office.properties.entries={type:'array',items:{type:'object',properties:{id:{type:'string'},caseId:{type:'string'},turnusDays:{type:'number'},baseline:{type:'string'},lastContact:{type:'string'},lastArt:{type:'string'}}}};
 const mapping:CareImportMapping={version:1,sourceIdentity:'0'.repeat(64),cases:[{legacyId:migrationCase,runtimeId:randomUUID(),documentation:[{legacyId:'eintrag-alt',runtimeId:randomUUID()}]},{legacyId:'legacy-id-without-uuid',runtimeId:randomUUID(),documentation:[]}],actors:[{legacyId:'91',local:'legacy-local-91',online:'legacy-online-91'}]};
 return {snapshot,policy:JSON.stringify(policy),mapping};
}
