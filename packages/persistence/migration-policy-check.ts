import type {MigrationPolicy,JsonRule} from '@betreuungsbuero/contracts/migration';
function invalid():never{throw new Error('POLICY_INVALID');}
function object(value:unknown,allowed:string[],required=allowed):asserts value is Record<string,unknown>{
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!allowed.includes(k))||required.some(k=>!Object.hasOwn(value,k)))invalid();
}
function strings(value:unknown):asserts value is string[]{if(!Array.isArray(value)||value.some(x=>typeof x!=='string'))invalid();}
function jsonRule(rule:unknown,lookup:(table:string,column:string)=>boolean,depth=0){
  if(depth>64||!rule||typeof rule!=='object'||Array.isArray(rule))invalid();const r=rule as JsonRule;
  if(r.type==='object'){object(r,['type','properties']);if(!r.properties||typeof r.properties!=='object'||Array.isArray(r.properties))invalid();for(const child of Object.values(r.properties))jsonRule(child,lookup,depth+1);}
  else if(r.type==='array'){object(r,['type','items']);jsonRule(r.items,lookup,depth+1);}
  else if(r.type==='string'){object(r,['type','format','values','reference'],['type']);if(r.format!==undefined&&!['day','eur'].includes(r.format))invalid();if(r.values!==undefined)strings(r.values);if(r.reference!==undefined){object(r.reference,['table','column']);if(!lookup(r.reference.table,r.reference.column))invalid();}}
  else if(['number','boolean','null'].includes(r.type))object(r,['type']);else invalid();
}
export function validatePolicy(p:MigrationPolicy){
  object(p,['schemaVersion','tables','caseJson','documents','localOnlyUsers'],['schemaVersion','tables','caseJson','documents']);
  if(p.schemaVersion!==1||!p.tables||typeof p.tables!=='object'||Array.isArray(p.tables)||!Object.keys(p.tables).length||!Array.isArray(p.documents))invalid();
  const column=(table:string,name:string)=>typeof table==='string'&&typeof name==='string'&&Object.hasOwn(p.tables,table)&&!!p.tables[table]?.columns&&Object.hasOwn(p.tables[table].columns,name);
  for(const [name,table] of Object.entries(p.tables)){
    object(table,['identity','columns']);strings(table.identity);if(!name||!table.identity.length||new Set(table.identity).size!==table.identity.length||!table.columns||typeof table.columns!=='object'||Array.isArray(table.columns))invalid();
    for(const rule of Object.values(table.columns)){
      object(rule,['types','json','values','reference'],['types']);strings(rule.types);if(!rule.types.length||rule.types.some(t=>!['null','text','integer','real','blob'].includes(t)))invalid();
      if(rule.values!==undefined){strings(rule.values);if(rule.types.some(t=>!['text','integer','null'].includes(t)))invalid();}
      if(rule.json!==undefined){if(!rule.types.includes('text'))invalid();jsonRule(rule.json,column);}
      if(rule.reference!==undefined){object(rule.reference,['table','column','allowEmpty'],['table','column']);if(!column(rule.reference.table,rule.reference.column))invalid();if(rule.reference.allowEmpty!==undefined&&typeof rule.reference.allowEmpty!=='boolean')invalid();}
    }
    if(table.identity.some(id=>!column(name,id)||table.columns[id].types.some(t=>!['text','integer'].includes(t))))invalid();
  }
  object(p.caseJson,['table','id','column']);if(!column(p.caseJson.table,p.caseJson.id)||!column(p.caseJson.table,p.caseJson.column)||!p.tables[p.caseJson.table].columns[p.caseJson.column].json)invalid();
  for(const d of p.documents){object(d,['table','id','bytes','sha256','path','caseId','version'],['table','id','bytes','sha256','path']);for(const name of [d.id,d.bytes,d.sha256,d.path,...(d.caseId!==undefined?[d.caseId]:[]),...(d.version!==undefined?[d.version]:[])])if(!column(d.table,name))invalid();}
  if(p.localOnlyUsers!==undefined){object(p.localOnlyUsers,['table','online']);if(!column(p.localOnlyUsers.table,p.localOnlyUsers.online))invalid();}
}
