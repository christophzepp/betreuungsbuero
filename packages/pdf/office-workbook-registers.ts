import type {OfficeWorkbook} from '@betreuungsbuero/contracts/office-workbook';
import {officeWorkbookValues} from './office-workbook-values.ts';
import type {officeWorkbookTemplate} from './office-workbook-template.ts';
export function officeRegisterSheets(template:Awaited<ReturnType<typeof officeWorkbookTemplate>>,model:OfficeWorkbook){
 const {text,money,day}=officeWorkbookValues(template.dates);
 const definitions=[['inbox',10,'Posteingang'],['document-archive',11,'Büro-Dokumente Archiv'],['document-send',12,'Büro-Dokumente Versand'],['receipt',15,'Eingangsrechnungen']] as const;
 for(const [kind,number,name]of definitions){const section=model.sections.find(s=>s.kind===kind);if(!section)continue;const w=template.add(number,name,'office-'+kind);text(w,2,2,'Bürostand '+model.revision);
  const rows=section.records.slice().sort((a,b)=>String(a.item.value.day??a.item.value.at??'').localeCompare(String(b.item.value.day??b.item.value.at??''))||a.item.id.localeCompare(b.item.id));
  const first=kind==='receipt'?6:5;w.insert(first+1,Math.max(0,rows.length-1),first);
  rows.forEach((record,i)=>{const v=record.item.value,n=i+(kind==='receipt'?6:5);
   if(kind==='inbox'){day(w,n,1,v.day);[v.caseLabel,v.sender,v.title,v.filename,({neu:'Neu',ocr:'Text erkannt',analysiert:'Analysiert',verarbeitet:'Verarbeitet'} as Record<string,string>)[String(v.status)]??v.status,v.summary,v.retentionPaper==='erforderlich'?'Y':v.retentionPaper==='nicht_erforderlich'?'N':'',v.retentionDigital==='aufbewahren'?'Y':v.retentionDigital==='nicht_noetig'?'N':'',v.retentionReason,v.aiNotes].forEach((x,c)=>text(w,n,c+2,x));}
   if(kind==='document-archive'){const body=String(v.body).replace(/\s+/g,' ').trim();let excerpt=body.slice(0,600);if(/[\uD800-\uDBFF]$/.test(excerpt))excerpt=excerpt.slice(0,-1);[v.title,v.label,v.at,v.subject,v.recipient,excerpt].forEach((x,c)=>text(w,n,c+1,x));}
   if(kind==='document-send')[v.title,v.at,v.method,v.recipient,v.subject].forEach((x,c)=>text(w,n,c+1,x));
   if(kind==='receipt'){const t=record.references?.transaction;day(w,n,1,v.day);text(w,n,2,v.invoiceNumber);text(w,n,3,v.issuer);money(w,n,4,v.amount);text(w,n,5,v.filename);text(w,n,6,t?t.day.split('-').reverse().join('.')+' / '+t.amount:'');text(w,n,7,record.references?.budget?.title??'');text(w,n,8,v.status);}
  });
 }
}
