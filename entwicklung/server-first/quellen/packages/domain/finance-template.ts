import type {BankPeriod} from '@betreuungsbuero/contracts/finance-bank-report';
import {periodAccounts,withBankAssets} from './finance-bank-report.ts';
import type {FinanceTemplateData} from '@betreuungsbuero/contracts/finance-template';
import {financeInvalid} from '@betreuungsbuero/contracts/finance';
import {validDay} from '@betreuungsbuero/contracts/values';
import {object,rows,cashDelta,cents,decimal,financeTotals} from './finance-ledger.ts';
// AP16 supplies fixed values and source identities. AP20 owns the document layout and signature workflow.
export function financeTemplateData(meta:{snapshotId:string;caseId:string;sourceRevision:number;day:string;title:string},data:Record<string,unknown>):FinanceTemplateData{
 data=withBankAssets(data);
 const period=data.bankPeriod as BankPeriod|undefined;
 const cash=rows(data.handkasse).map((r,i)=>({r,i})).filter(({r})=>{if(!validDay(r.date))throw financeInvalid('Buchungsdatum vor der Rechnungslegung klären.');return r.date<=meta.day;}).sort((a,b)=>String(a.r.date).localeCompare(String(b.r.date))||a.i-b.i);
 let opening=0n;
 const periodCash=cash.filter(({r})=>{
  if(!period||String(r.date)>=period.from)return true;
  const amount=cashDelta(r);if(amount===null)throw financeInvalid('Anfangsbestand der Handkasse vor der Rechnungslegung klären.');
  opening+=amount;return false;
 });
 if(periodCash.length>5000)throw financeInvalid('Zu viele Kassenpositionen für die Vorlagenübergabe.');let balance=opening;const ids=new Set<string>();
 const transactions=periodCash.map(({r,i})=>{
  const signed=cashDelta(r);if(signed===null)throw financeInvalid('Betrag, Währung oder Buchungsart vor der Rechnungslegung klären.');
  balance+=signed;const id='hk_'+String(r.__sfCareIdentity??r.id??meta.snapshotId+':'+i);if(ids.has(id))throw financeInvalid('Doppelte Kassenkennung vor der Rechnungslegung klären.');ids.add(id);
  return {id,originalId:String(r.id??''),bookingDate:String(r.date),valueDate:String(r.date),type:r.type==='einnahme'?'Bareinnahme':'Barausgabe',counterparty:String(r.recipient||r.category||''),purpose:String(r.purpose??''),amount:decimal(signed),currency:'EUR' as const,balance:decimal(balance),sourceId:'handkasse',receiptVersion:String(r.receiptVersion??'')};
 });
 const asset=object(data.assets),assets={begin:rows(asset.begin),end:rows(asset.end),debtsBegin:rows(asset.debtsBegin),debtsEnd:rows(asset.debtsEnd)};
 const totals=['assets-begin','assets-end','debts-begin','debts-end'].map(section=>financeTotals(data,section).total);if(totals.some(v=>v===null))throw financeInvalid('Vermögensbeträge vor der Vorlagenübergabe klären.');
 return {schemaVersion:1,...meta,templates:[{id:'tpl_v159_accounting',sha256:'ab378e45f0a0d69866ee43499749d40babd39e14bc54eee6da964017b9bbe827'},{id:'tpl_v159_asset_inventory',sha256:'16cb056af20a78c7768b58c2a347097d6a1a733cabef8a36212469a91ec125f8'}],accounting:{...(period?{from:period.from,through:period.through}:{}),accounts:[...(period?periodAccounts(period):[]),{id:'handkasse-cash',name:'Handkasse (Barbetrag)',type:'Barkasse',currency:'EUR',holder:typeof data.holder==='string'?data.holder:'',openingBalance:decimal(opening),closingBalance:decimal(balance),sourceIds:['handkasse'],transactions}]},assets:structuredClone(assets),totals:{assetsBegin:totals[0]!,assetsEnd:totals[1]!,debtsBegin:totals[2]!,debtsEnd:totals[3]!,netBegin:decimal(BigInt(totals[0]!.replace('.',''))-BigInt(totals[2]!.replace('.',''))),netEnd:decimal(BigInt(totals[1]!.replace('.',''))-BigInt(totals[3]!.replace('.','')))}};
}
