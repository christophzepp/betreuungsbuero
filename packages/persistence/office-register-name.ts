// Preserves the historical workbook projection; it never renames an actual file.
// Legacy block 0309, SHA-256 e30f3ff14d6a5905c2c14bbe7d9e26fa0fd1f6d6050ba47552cdea70bb797ad9.
export function originalInboxName(doc:Record<string,unknown>){
 const date=String(doc.receivedDate||'').replace(/-/g,''),clean=String(doc.caseLabel||'').replace(/\([^)]*\)/g,'').trim(),names=clean.split(','),person=names.length>=2?(names[0].trim()+' '+names[1].trim()).trim():clean;
 const parts=[date.length===8?date.slice(2):'',person,String(doc.sender||'').trim(),String(doc.shortDesc||'').trim().split(/\s+/).filter(Boolean).slice(0,3).join(' ')].map(s=>String(s||'').trim()).filter(Boolean);
 const extension=(String(doc.fileName||'').match(/\.[A-Za-z0-9]+$/)||[''])[0],base=parts.join(' ').replace(/[\\/:*?"<>|]+/g,'').replace(/\s+/g,' ').trim();return base?base+extension:String(doc.fileName||'dokument');
}
