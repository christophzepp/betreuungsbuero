import {financeInvalid,financeTarget,financeSection,type FinanceCommand} from '@betreuungsbuero/contracts/finance';
import {validDay} from '@betreuungsbuero/contracts/values';
import {object,at,type Stored} from './care-values.ts';
import {cents,decimal,sum,monthlyTwelfths,rounded,nextDay} from './finance-money.ts';
export {object,at,cents,decimal};
const eur=(row:Stored)=>[row.currency,row.waehrung].every(v=>v===undefined||v===''||v==='EUR');
export function rows(value:unknown):Stored[]{if(value===undefined)return [];if(!Array.isArray(value)||value.some(v=>!v||typeof v!=='object'||Array.isArray(v)))throw financeInvalid('Historische Struktur ist ungeklärt; der Bestand bleibt unverändert.');return value;}
export function index(list:Stored[],entry:string){
 if(!financeTarget(entry))throw financeInvalid();
 if(!entry.startsWith('ref:')){const n=Number(entry);if(!list[n])throw financeInvalid('Eintrag nicht vorhanden.');return n;}
 const found=list.flatMap((r,i)=>r.__sfCareIdentity===entry.slice(4)?[i]:[]);if(found.length!==1)throw financeInvalid('Eintragskennung ist nicht eindeutig.');return found[0];
}
export function collection(data:Stored,section:string,parent=''){if(section==='payments'){const debts=rows(data.schuldenregulierung);return rows(debts[index(debts,parent)].payments);}return rows(at(data,financeSection(section).path));}
export function set(data:Stored,path:string[],value:unknown){let target=data;for(const key of path.slice(0,-1)){if(target[key]===undefined)target[key]={};if(!target[key]||typeof target[key]!=='object'||Array.isArray(target[key]))throw financeInvalid('Historische Struktur muss geprüft werden.');target=target[key] as Stored;}target[path.at(-1)!]=value;}
function paymentTwelfths(debt:Stored,rest:bigint|null){
 if(!eur(debt))return null;
 if(debt.status!=='ratenzahlung'||rest===0n)return 0n;
 return rest===null?null:monthlyTwelfths(debt.ratenhoehe,debt.ratenintervall);
}
export function debtTotals(debt:Stored){
 if(!eur(debt))return {claim:null,paid:null,rest:null,rate:null};
 const claim=sum(['hauptforderung','mahnkosten','bearbeitungskosten','prozesskosten'].map(k=>cents(debt[k],k!=='hauptforderung'))),paid=sum([cents(debt.basisGezahlt,true),...rows(debt.payments).map(p=>eur(p)?cents(p.betrag):null)]);
 const rest=claim===null||paid===null?null:claim>paid?claim-paid:0n;
 const twelfths=paymentTwelfths(debt,rest),rate=twelfths===null?null:rounded(twelfths,12n);
 return {claim,paid,rest,rate};
}
export function financeTotals(data:Stored,section:string,parent=''):Record<string,string|null>{
 const list=collection(data,section,parent),show=(v:bigint|null)=>v===null?null:decimal(v);
 if(section==='debts'){const totals=list.map(debtTotals),twelfths=sum(list.map((d,i)=>paymentTwelfths(d,totals[i].rest)));return {...Object.fromEntries(['claim','paid','rest'].map(k=>[k,show(sum(totals.map(t=>t[k as keyof typeof t])))])),rate:show(twelfths===null?null:rounded(twelfths,12n))};}
 if(section==='cash')return {balance:show(sum(list.map(r=>eur(r)&&['einnahme','ausgabe'].includes(String(r.type))?(cents(r.amount)===null?null:cents(r.amount)!*(r.type==='einnahme'?1n:-1n)):null)))};
 return {total:show(sum(list.map(r=>eur(r)?cents(r[section==='payments'?'betrag':section==='accounts'?'balance':'amount']):null)))};
}
function mergeMirror(data:Stored,path:string[],sourceId:unknown,generated:Stored[]){
 const list=rows(at(data,path)),existing=list.filter(r=>r.source==='schuldenregulierung'&&r.sourceId===sourceId);
 if(new Set(existing.map(r=>r.id)).size!==existing.length)throw financeInvalid('Doppelte historische Spiegelkennung muss geprüft werden.');
 for(const old of existing)if(old.__sfFinanceGenerated)for(const k of Object.keys(object(old.__sfFinanceGenerated)))if(JSON.stringify(old[k])!==JSON.stringify(object(old.__sfFinanceGenerated)[k]))throw financeInvalid('Ein gespiegelter Wert wurde unabhängig geändert. Bitte zuerst abgleichen.');
 const kept=list.filter(r=>!existing.includes(r));for(const fresh of generated){const old=existing.find(r=>r.id===fresh.id);
 kept.push({...old,...fresh,__sfFinanceGenerated:fresh});}set(data,path,kept);
}
export function debtMirrors(data:Stored,debt:Stored,remove=false){
 const sourceId=debt.id??debt.__sfCareIdentity;if(typeof sourceId!=='string'||!sourceId)throw financeInvalid('Schuldenkennung fehlt.');
 if(rows(data.schuldenregulierung).filter(d=>(d.id??d.__sfCareIdentity)===sourceId).length>1)throw financeInvalid('Doppelte Schuldenkennung muss geprüft werden.');
 const t=debtTotals(debt);if(!remove&&Object.values(t).some(v=>v===null))throw financeInvalid('Schuldenbeträge oder Ratenintervall müssen vor einer Änderung geklärt werden.');
 const common={id:'sr:'+sourceId,source:'schuldenregulierung',sourceId},asset={...common,category:debt.kategorie||'Forderung / Verbindlichkeit',details:[debt.aktenzeichen?'Az. '+debt.aktenzeichen:'',debt.verwendungszweck].filter(Boolean).join(' · '),institution:debt.glaeubiger||'',receiptVersion:debt.receiptVersion??''};
 mergeMirror(data,['assets','debtsBegin'],sourceId,!remove&&t.claim!>0n?[{...asset,amount:decimal(t.claim!)}]:[]);
 mergeMirror(data,['assets','debtsEnd'],sourceId,!remove&&t.rest!>0n?[{...asset,amount:decimal(t.rest!)}]:[]);
 let end='';if(!remove&&t.rest!>0n&&cents(debt.ratenhoehe,true)!>0n&&validDay(debt.ratenbeginn)){const n=(t.rest!+cents(debt.ratenhoehe)!-1n)/cents(debt.ratenhoehe)!;if(n<=10000n)end=nextDay(debt.ratenbeginn,String(debt.ratenintervall),Number(n-1n));}
 if(!end&&!debt.ratenbeginn)end=String(rows(at(data,['livelihood','expenses'])).find(r=>r.source==='schuldenregulierung'&&r.sourceId===sourceId)?.ratenzahlungBis??'');
 mergeMirror(data,['livelihood','expenses'],sourceId,!remove&&t.rest!>0n&&debt.status==='ratenzahlung'&&cents(debt.ratenhoehe)!>0n?[{...common,category:debt.kategorie||'Schulden, Raten & laufende Verpflichtungen',description:'Rate '+debt.glaeubiger,creditor:debt.glaeubiger,frequency:debt.ratenintervall,total:decimal(t.claim!),monthly:decimal(t.rate!),__sfFinanceMonthlyTwelfths:String(monthlyTwelfths(debt.ratenhoehe,debt.ratenintervall)),status:'in Ratenzahlung',ratenzahlungBis:end}]:[]);
 const payments=rows(debt.payments),cash:Stored[]=[];if(new Set(payments.filter(p=>p.id!==undefined).map(p=>p.id)).size!==payments.filter(p=>p.id!==undefined).length)throw financeInvalid('Doppelte Zahlungskennung muss geprüft werden.');for(const p of remove?[]:payments){if(!p.ausHandkasse)continue;const amount=cents(p.betrag);if(!eur(p)||amount===null||amount<=0n||!validDay(p.datum)||typeof p.id!=='string')throw financeInvalid('Barzahlung benötigt eine eindeutige Kennung, Datum und Betrag.');cash.push({...common,id:'sr:'+sourceId+':'+p.id,sourcePayId:p.id,receiptVersion:p.receiptVersion??'',date:p.datum,type:'ausgabe',recipient:debt.glaeubiger,purpose:'Schuldenzahlung'+(p.hinweis?' – '+p.hinweis:''),category:'Schuldenregulierung',amount:decimal(amount),interval:''});}
 mergeMirror(data,['handkasse'],sourceId,cash);
}
export function validateFinanceRow(c:FinanceCommand,row:Stored){
 if(!eur(row)&&Object.keys(c.changes).some(k=>financeSection(c.section).fields.find(f=>f.key===k)?.kind==='money'))throw financeInvalid('Die historische Währung muss vor Betragsänderungen geklärt werden.');
 for(const f of financeSection(c.section).fields){if(!Object.hasOwn(c.changes,f.key))continue;const value=at(row,f.key.split('.'));if(f.kind==='money'&&['cash','payments','debts'].includes(c.section)&&value!==''&&(cents(value)??-1n)<0n)throw financeInvalid('Dieser Betrag darf nicht negativ sein.');}
 if(c.section==='accounts'&&('balance' in c.changes||'balanceDate' in c.changes)&&row.balance!==undefined&&row.balance!==''&&!validDay(row.balanceDate))throw financeInvalid('Ein bestätigter Saldo braucht einen Stichtag.');
 if(c.section==='debts'&&row.status==='ratenzahlung'&&((cents(row.ratenhoehe)??0n)<=0n||!row.ratenintervall))throw financeInvalid('Ratenzahlung benötigt einen positiven Betrag und ein Intervall.');
 if(c.section==='payments'&&(cents(row.betrag)??0n)<=0n)throw financeInvalid('Die Zahlung muss positiv sein.');
}
