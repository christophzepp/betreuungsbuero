import {object,rows} from './finance-ledger.ts';
import type {BankPeriod,PreviewAccount} from '@betreuungsbuero/contracts/finance-bank-report';
import type {FinanceTemplateData} from '@betreuungsbuero/contracts/finance-template';
import type {FinanceReport} from '@betreuungsbuero/contracts/finance-report';
import {financeInvalid} from '@betreuungsbuero/contracts/finance';
import {cents,decimal} from './finance-money.ts';

function exact(value:string){
 const amount=cents(value);
 if(amount===null)throw financeInvalid('Betrag oder Saldo ist nicht centgenau. Bitte den Kontoauszug prüfen.');
 return amount;
}
export function movement(rows:PreviewAccount['transactions']){
 let credit=0n,debit=0n,similar=0;
 const known=new Set<string>();
 for(const t of rows){
  const n=exact(t.amount);
  if(n<0n)debit+=n;else credit+=n;
  const fingerprint=JSON.stringify([t.bookingDate,t.amount,t.counterparty,t.purpose]);
  if(known.has(fingerprint))similar++;
  known.add(fingerprint);
 }
 return {credit:decimal(credit),debit:decimal(debit),difference:decimal(credit+debit),similar};
}

export function periodAccounts(period:BankPeriod):FinanceTemplateData['accounting']['accounts']{
 return period.accounts.map(a=>{
  let running=exact(a.openingBalance);
  const transactions=a.transactions.map(t=>{
   const n=exact(t.amount);running+=n;
   return {...t,id:'bank:'+a.id+':'+t.id,originalId:t.id,sourceId:a.id,type:n<0n?'Belastung':'Gutschrift',balance:decimal(running)};
  });
  if(running!==exact(a.closingBalance))throw financeInvalid('Anfangssaldo und Buchungen ergeben nicht den bestätigten Abschlusssaldo.');
  return {id:a.id,name:a.name,iban:a.iban,institution:a.institution,type:a.type,currency:'EUR',holder:a.holder,
   openingBalance:a.openingBalance,closingBalance:a.closingBalance,sourceIds:[a.id],transactions};
 });
}

export function accountingReport(s:FinanceTemplateData,capturedAt:string):FinanceReport{
 const {from,through,accounts}=s.accounting;
 if(!from||!through)throw financeInvalid('Dieser Finanzstand enthält keine periodengerechte Rechnungslegung.');
 const tables:NonNullable<FinanceReport['tables']>=[];
 let opening=0n,closing=0n;
 const sections=accounts.map(a=>{
  const title=a.name,totals=movement(a.transactions);
  opening+=exact(a.openingBalance);closing+=exact(a.closingBalance);
  const total='Anfang '+a.openingBalance+' EUR · Einnahmen '+totals.credit+' EUR · Ausgaben '+totals.debit+' EUR · Ende '+a.closingBalance+' EUR';
  const columns=['Buchungstag','Wertstellung','Zahlungspartner','Verwendungszweck','Betrag in EUR','Saldo in EUR','Ursprung','Belegversion'];
  const rows=a.transactions.map(t=>[t.bookingDate,t.valueDate,t.counterparty,t.purpose,t.amount,t.balance,t.originalId,t.receiptVersion]);
  tables.push({title,columns,rows,total});
  return {title,rows:rows.map(r=>r.map((v,i)=>columns[i]+' · '+v)),total};
 });
 const total='Anfang '+decimal(opening)+' EUR · Ende '+decimal(closing)+' EUR';
 tables.push({title:'Alle Konten',columns:['Von','Bis','Anfang in EUR','Ende in EUR'],rows:[[from,through,decimal(opening),decimal(closing)]],total});
 sections.push({title:'Alle Konten',rows:[],total});
 return {id:s.snapshotId,caseId:s.caseId,title:'Rechnungslegung · '+s.title+' · '+from+' bis '+through,revision:s.sourceRevision,day:s.day,capturedAt,tables,sections};
}

type Item=Record<string,unknown>;
type Side='begin'|'end';
const sides=['begin','end'] as const;
const debtSection={begin:'debtsBegin',end:'debtsEnd'} as const;
function identify(value:Item){
 return [value.iban,value.reference,value.details,value.description].map(v=>String(v??'').toUpperCase().replace(/\s/g,'')).join('|');
}
function candidates(data:Item,side:Side){
 const asset=object(data.assets);
 return [side,debtSection[side]].flatMap(section=>rows(asset[section]).flatMap((row,i)=>{
  if(row.source==='schuldenregulierung'||row.__sfFinanceGenerated)return [];
  if(!/konto|bank|sparguthaben|tagesgeld|dispo|festgeld|überziehung/i.test(String(row.category)+' '+String(row.details))&&
     !/DE\d{20}/.test(identify(row)))return [];
  const label=[row.category,row.institution,row.iban||row.reference,row.details,row.amount].filter(Boolean).join(' · ');
  return [{side,section,key:section+':'+i,label:label.slice(0,320),row}];
 }));
}
export function inventoryOptions(data:Item){
 return sides.flatMap(side=>candidates(data,side).map(({key,label})=>({key,label,side})));
}

// The source assets stay immutable. Derive a single projection for all consumers
// and replace only explicitly reconciled positions, never the live case ledger.
export function withBankAssets(data:Item){
 const period=data.bankPeriod as BankPeriod|undefined;
 if(!period||!period.accounts.some(a=>a.inventory))return data;
 const assets=structuredClone(object(data.assets));
 for(const side of sides){
  const debt=debtSection[side],list=candidates(data,side);
  const taken=new Set<string>(),additions:Record<string,Item[]>={[side]:[],[debt]:[]};
  for(const a of period.accounts){
   const inv=a.inventory;if(!inv)continue;
   const key=inv[side],linked=list.find(item=>item.key===key);
   if(key!=='new'&&!linked||taken.has(key)||!['Girokonto','Sparguthaben'].includes(inv.category))
    throw financeInvalid('Für jeden Stichtag darf eine vorhandene Position nur einem einzigen Konto zugeordnet werden.');
   if(list.some(x=>x.key!==key&&identify(x.row).includes(a.iban))||
      linked&&/DE\d{20}/.test(identify(linked.row))&&!identify(linked.row).includes(a.iban))
    throw financeInvalid('Die IBAN steht bereits in einer anderen Vermögensposition. Bitte den vorhandenen Eintrag eindeutig zuordnen.');
   if(linked)taken.add(key);
   const n=exact(side==='begin'?a.openingBalance:a.closingBalance),owing=n<0n;
   additions[owing?debt:side].push({id:'bank:'+a.id,source:'bank-period',sourceId:a.id,reference:a.iban,
    category:owing?'Sonstige Schuld':inv.category,institution:a.institution,
    details:(owing?inv.category+' im Soll · ':'')+a.iban,amount:decimal(owing?-n:n),currency:'EUR',
    receiptVersion:linked?.row.receiptVersion??''});
  }
  for(const section of [side,debt])assets[section]=[...rows(assets[section]).filter((_,i)=>!taken.has(section+':'+i)),...additions[section]];
 }
 return {...data,assets};
}
