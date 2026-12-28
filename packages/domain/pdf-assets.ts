import {pdfInvalid,type PdfPayload,type PdfSection} from '@betreuungsbuero/contracts/pdf-export';
import {cents,decimal} from './finance-money.ts';
export const assetGroups:Record<string,string>={Bargeld:'cash',Girokonto:'current',Sparguthaben:'savings','Wertpapiere / Fonds':'securities','Bausparvertrag / Lebensversicherung':'insurance',Genossenschaftsanteil:'cooperative','Sonstiges Vermögen':'other','Immobilie / Grundstück':'property','Unternehmen / Beteiligung':'business','Ausstehende Forderung':'claims','Hausrat / Wertgegenstand':'household','Fahrzeug / Wertgegenstand':'vehicle','Tiere / Vorräte':'animals',Gesamthandsgemeinschaft:'community','Erbrechtlicher Anspruch':'inheritance','Hypothek / Grundschuld':'mortgage','Sonstige Schuld':'debts'};
export function pdfMoney(value:bigint){const [a,b]=decimal(value).split('.');return a.replace(/\B(?=(\d{3})+(?!\d))/g,'.')+','+b;}
type Row=Record<string,unknown>;
export const pdfRows=(value:unknown):Row[]=>{if(value===undefined||value===null||value==='')return [];if(!Array.isArray(value)||value.length>5000||value.some(r=>!r||typeof r!=='object'||Array.isArray(r)))throw pdfInvalid('Eine Formularliste ist ungültig.');return value;};
const text=(r:Row)=>[r.description??r.details??r.type,r.institution??r.provider??r.creditor,r.reference,r.ownerShare&&'Anteil: '+r.ownerShare].filter(Boolean).join(' · ');
const amount=(r:Row)=>{const n=cents(r.amount);if(n===null||n<0n||r.currency&&r.currency!=='EUR'||r.waehrung&&r.waehrung!=='EUR')throw pdfInvalid('Fehlenden oder mehrdeutigen Betrag beziehungsweise Währung vor dem Export klären.');return n;};
const sum=(rows:Row[])=>rows.reduce((n,r)=>n+amount(r),0n);
export function assetPayload(fields:Record<string,unknown>):Pick<PdfPayload,'values'|'sections'>{
 const rows=pdfRows(fields.asset_inventory_items),income=pdfRows(fields.avi_income),expenses=pdfRows(fields.avi_expenses),relatives=pdfRows(fields.avi_relatives);
 if(!expenses.length&&fields.avi_monthly_expenses!==undefined&&fields.avi_monthly_expenses!=='')expenses.push({type:'Gesamtausgaben ohne Einzelaufstellung (Altbestand)',amount:fields.avi_monthly_expenses});
 const values:Record<string,string|boolean>={},sections:PdfSection[]=[];
 for(const r of rows)if(!assetGroups[String(r.category)])throw pdfInvalid('Unbekannte Vermögenskategorie vor dem Export zuordnen: '+String(r.category??'(fehlt)'));
 const groups=Object.fromEntries(Object.values(assetGroups).map(g=>[g,rows.filter(r=>assetGroups[String(r.category)]===g)]));
 for(const [g,list] of Object.entries(groups)){
  if(['current','savings'].includes(g)){for(let i=0;i<2;i++){const r=list[i];values[g+'_'+i+'_reference']=String(r?.reference??r?.description??r?.details??'');values[g+'_'+i+'_bank']=String(r?.institution??'');values[g+'_'+i+'_amount']=r?pdfMoney(amount(r)):'';}values[g+'_overflow']=list.length>2?`${list.length-2} weitere Konten: siehe Anlage (${pdfMoney(sum(list.slice(2)))} EUR)`:'';}
  else{values[g]=list.map(text).join('\n');values[g+'_amount']=pdfMoney(sum(list));}
 }
 const total=(names:string[])=>sum(names.flatMap(n=>groups[n])),first=['cash','current','savings','securities','insurance','cooperative','other'],second=[...first,'property','business','claims'];
 values.transfer_1=values.carry_2=pdfMoney(total(first));values.transfer_2=values.carry_3=pdfMoney(total(second));
 const debts=total(['mortgage','debts']),assets=sum(rows)-debts;values.assets_total=pdfMoney(assets);values.debts_total=pdfMoney(debts);
 sections.push({title:'Vermögen und Schulden – vollständige Einzelposten',rows:[...rows.map((r,i)=>({text:`${i+1}. ${r.category}\n${text(r)}`,amount:pdfMoney(amount(r))+' EUR'})),{text:'Vermögen gesamt',amount:pdfMoney(assets)+' EUR'},{text:'Schulden gesamt',amount:pdfMoney(debts)+' EUR'},{text:'Reinvermögen',amount:pdfMoney(assets-debts)+' EUR'}]});
 const classify=(r:Row,expense:boolean)=>{const s=[r.category,r.type].join(' ').toLowerCase();return expense?(/sozialvers|krankenvers|pflegevers|rentenvers/.test(s)?'social':/miete|nebenkosten/.test(s)?'rent':/hypothek|baufinanz|immobilienkredit/.test(s)?'mortgage':/versicher/.test(s)?'insurance':/heim|einrichtung/.test(s)?'home':/darlehen|tilgung|schuld|kredit|unterhalt/.test(s)?'debt':'other'):(/rente|pension/.test(s)?'pension':/pflege/.test(s)?'care':/arbeit|lohn|gehalt|ausbildung|krankengeld|arbeitslosengeld/.test(s)?'work':'other');};
 for(const [prefix,list,groups,label] of [['income',income,['work','pension','care','other'],'Monatliche Einnahmen'],['expense',expenses,['social','rent','mortgage','insurance','debt','home','other'],'Monatliche Ausgaben']] as const){
  for(const g of groups){const sub=list.filter(r=>classify(r,prefix==='expense')===g);values[prefix+'_'+g]=sub.map(text).join('\n');values[prefix+'_'+g+'_amount']=pdfMoney(sum(sub));}values[prefix+'_total']=pdfMoney(sum(list));
  sections.push({title:label,rows:[...list.map((r,i)=>({text:`${i+1}. ${text(r)}`,amount:pdfMoney(amount(r))+' EUR'})),{text:'Summe',amount:pdfMoney(sum(list))+' EUR'}]});
 }
 for(const k of ['court','file_number','person','birth','date','gift_details','place','signed_date'])values[k]=String(fields['avi_'+k]??'');
 for(const [key,v] of Object.entries({gift_no:'Nein',gift_unknown:'Nicht bekannt',gift_yes:'Ja'}))values[key]=fields.avi_gifts===v;
 for(let i=0;i<10;i++)for(const k of ['name','relationship','address'])values[`relative_${i}_${k}`]=String(relatives[i]?.[k]??'');
 if(relatives.length)sections.push({title:'Angehörige – vollständige Liste',rows:relatives.map((r,i)=>({text:`${i+1}. `+[r.name,r.relationship,r.address].filter(Boolean).join(' · ')}))});
 if(fields.avi_notes)sections.push({title:'Ergänzende Angaben',rows:[{text:String(fields.avi_notes)}]});return {values,sections};
}
