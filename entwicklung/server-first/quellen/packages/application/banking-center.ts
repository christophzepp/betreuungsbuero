import {Fault} from '@betreuungsbuero/contracts';
import {bankWindow,validIban,type BankTransaction,type BankWindow} from '@betreuungsbuero/contracts/finance-bank';
import {financeInvalid,financeTarget} from '@betreuungsbuero/contracts/finance';
import {validDay} from '@betreuungsbuero/contracts/values';
import {expectationTypes,verdicts,type CenterKey,type CenterAccount,type DirectoryEntry,type Expectation,type Proof} from '@betreuungsbuero/contracts/banking-center';
import {actorId,resourceId} from './access.ts';

type Action={op:'alias';alias:string}|{op:'expect';expectation:Expectation}|{op:'remove';id:string}|
 {op:'decision';id:string;proof:Proof}|{op:'verify';opening:string;closing:string;from:string;through:string};
export {analyze,expectations,topics} from '@betreuungsbuero/domain/banking-center';
export type CenterStore={
 group(actor:string,keys:CenterKey[],alias:string):Promise<void>;
 list(actor:string,window:BankWindow,today:string):Promise<CenterAccount[]>;
 record(actor:string,key:CenterKey,item:Action):Promise<void>;
 rows(actor:string,key:Pick<CenterKey,'cid'|'office'|'entry'>,window:BankWindow):Promise<{title:string;revision:number;rows:BankTransaction[]}>;
 directory():DirectoryEntry[];
 direct:boolean;office:boolean;
};
function safe(value:string,max:number,optional=false){
 if(typeof value!=='string'||(!optional&&!value.trim())||value.length>max||/[\p{Cc}\p{Cf}]/u.test(value))throw financeInvalid();
 return value.trim();
}
function money(s:string,positive=false){
 const v=s.replace(',','.');
 if(!/^-?(0|[1-9]\d{0,14})(\.\d{1,2})?$/.test(v))throw financeInvalid('Betrag mit höchstens zwei Nachkommastellen angeben.');
 const [n,d='']=v.split('.'),amount=n+'.'+d.padEnd(2,'0');
 if(positive&&BigInt(amount.replace('.',''))<=0n)throw financeInvalid('Bitte einen positiven Betrag angeben.');
 return amount;
}
export function center(store:CenterStore){
 function target(key:Pick<CenterKey,'cid'|'office'|'entry'>){
   resourceId(key.cid);
   if(typeof key.office!=='boolean'||key.office&&(!store.office||key.entry!=='ref:'+key.cid)||!financeTarget(key.entry))throw financeInvalid();
   return key;
 }
 return {
  direct:store.direct,office:store.office,
  directory:(actor:string|null)=>{actorId(actor);return store.directory();},
  async list(actor:string|null,window:BankWindow,today:string){
    if(!validDay(today))throw financeInvalid();
    return store.list(actorId(actor),bankWindow(window),today);
  },
  export(actor:string|null,key:Pick<CenterKey,'cid'|'office'|'entry'>,window:BankWindow){
    return store.rows(actorId(actor),target(key),bankWindow(window));
  },
  async group(actor:string|null,keys:CenterKey[],alias:string){
    const who=actorId(actor);
    if(!keys.length||keys.length>100)throw financeInvalid('Bitte 1 bis 100 Konten auswählen.');
    const seen=new Set<string>();
    for(const k of keys){
      target(k);const id=k.cid+'/'+k.entry;
      if(seen.has(id)||k.office!==keys[0].office||typeof k.iban!=='string'||!/^DE\d{20}$/.test(k.iban)||!validIban(k.iban)||
        k.iban.slice(4,12)!==keys[0].iban.slice(4,12)||!Number.isSafeInteger(k.revision)||!/^\d{1,19}$/.test(k.seq))
        throw financeInvalid('Bitte nur Konten derselben Bank und desselben Bereichs auswählen.');
      seen.add(id);
    }
    await store.group(who,keys,safe(alias,60,true));
  },
  async change(actor:string|null,k:CenterKey,f:Record<string,string>){
   const who=actorId(actor);target(k);const key={...k};
   if(!Number.isSafeInteger(k.revision)||k.revision<1||!/^\d{1,19}$/.test(k.seq)||!/^DE\d{20}$/.test(k.iban)||!validIban(k.iban))throw financeInvalid();
   const exactly=(keys:string)=>{if(Object.keys(f).sort().join(' ')!==keys)throw financeInvalid();};
   let item:Action;
   switch(f.op){
    case 'alias':
      exactly('alias op');
      item={op:'alias',alias:safe(f.alias,60,true)};break;
    case 'expect':{
      exactly('amount due kind match op start');
      if(!Object.hasOwn(expectationTypes,f.kind)||!/^(?:[1-9]|[12]\d|3[01])$/.test(f.due)||!validDay(f.start+'-01'))throw financeInvalid();
      const match=safe(f.match,90);
      if(match.length<3)throw financeInvalid('Mindestens drei Zeichen für die Buchungssuche eingeben.');
      item={op:'expect',expectation:{id:crypto.randomUUID(),kind:f.kind as Expectation['kind'],due:Number(f.due),
        match,start:f.start,amount:f.amount?money(f.amount,true):''}};break;
    }
    case 'remove':exactly('id op');item={op:'remove',id:resourceId(f.id)};break;
    case 'decision':
     exactly('id note op status');
     if(!Object.hasOwn(verdicts,f.status))throw financeInvalid();
     item={op:'decision',id:resourceId(f.id),proof:{id:f.id,status:f.status as Proof['status'],note:safe(f.note,300)}};break;
    case 'verify':{
     exactly('closing from op opening through');
     const window=bankWindow({from:f.from,through:f.through});
     item={op:'verify',...window,opening:money(f.opening),closing:money(f.closing)};break;
    }
    default:throw new Fault(422,'INVALID_INPUT','Unbekannter Vorgang.');
   }
   await store.record(who,key,item);
  }
 };
}
export type BankingCenter=ReturnType<typeof center>;
