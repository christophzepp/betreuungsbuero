import {financeInvalid} from '@betreuungsbuero/contracts/finance';
import {validIban,normalizedIban,bankBatch,type BankTransaction} from '@betreuungsbuero/contracts/finance-bank';
import type {Statement} from '@betreuungsbuero/contracts/finance-statement';
import {validDay} from '@betreuungsbuero/contracts/values';
import {bankXml,children,xmlAt,xmlValue,type BankXml} from './finance-xml.ts';
const fail=()=>financeInvalid('Auszug nicht vollständig lesbar. Konten, Währung, Buchungskennungen und Datumsangaben prüfen.');
const money=(value:string,negative:boolean)=>{if(!/^(0|[1-9][0-9]{0,14})(\.[0-9]{1,2})?$/.test(value))throw fail();const [w,f='']=value.split('.'),v=w+'.'+f.padEnd(2,'0');return negative&&v!=='0.00'?'-'+v:v;};
function account(current:string,next:string){next=normalizedIban(next);if(!validIban(next)||current&&current!==next)throw financeInvalid('Bitte einen Auszug mit genau einer gültigen Konto-IBAN verwenden.');return next;}
function camt(text:string):Statement{
 const root=bankXml(text);if(root.name!=='Document'||!Object.values(root.attributes).some(v=>/^urn:iso:std:iso:20022:tech:xsd:camt\.05[23]\.001\.\d{2}$/.test(v)))throw fail();
 const bodies=root.children.filter(c=>['BkToCstmrStmt','BkToCstmrAcctRpt'].includes(c.name));if(bodies.length!==1)throw fail();const statements=bodies[0].children.filter(c=>['Stmt','Rpt'].includes(c.name));if(!statements.length)throw fail();
 const transactions:BankTransaction[]=[];let iban='';
 for(const s of statements){iban=account(iban,xmlValue(s,'Acct','Id','IBAN'));const currency=xmlValue(s,'Acct','Ccy');if(currency&&currency!=='EUR')throw fail();
  const statementId=xmlValue(s,'Id');if(!statementId)throw fail();
  for(const [i,e] of children(s,'Ntry').entries()){
   const status=xmlValue(e,'Sts','Cd')||xmlValue(e,'Sts');if(status!=='BOOK')throw financeInvalid('Der Auszug enthält ungebuchte Positionen. Bitte einen abgeschlossenen Auszug verwenden.');
   const amt=xmlAt(e,'Amt'),direction=xmlValue(e,'CdtDbtInd');if(!amt||amt.attributes.Ccy!=='EUR'||!['DBIT','CRDT'].includes(direction))throw fail();
   const bookingDate=xmlValue(e,'BookgDt','Dt'),valueDate=xmlValue(e,'ValDt','Dt');if(!validDay(bookingDate)||!validDay(valueDate))throw fail();
   const details=children(e,'NtryDtls').flatMap(d=>children(d,'TxDtls')),side=direction==='DBIT'?'Cdtr':'Dbtr';
   const names=details.map(d=>xmlValue(d,'RltdPties',side,'Nm')||xmlValue(d,'RltdPties',side,'Pty','Nm')).filter(Boolean);
   const purpose=details.flatMap(d=>{const r=xmlAt(d,'RmtInf');return r?children(r,'Ustrd').map(v=>v.text.trim()):[];}).join(' ');
   const reference=xmlValue(e,'AcctSvcrRef');transactions.push({id:reference&&reference!=='NOTPROVIDED'?'camt:ref:'+reference:'camt:stmt:'+statementId+':'+(i+1),bookingDate,valueDate,amount:money(amt.text.trim(),direction==='DBIT'),currency:'EUR',counterparty:[...new Set(names)].join(' / '),purpose:purpose||xmlValue(e,'AddtlNtryInf')});
  }
 }
 return {format:'camt',iban,transactions};
}
function mt940(text:string):Statement{
 const blocks=text.replaceAll('\r\n','\n').split(/(?=^:20:)/m).filter(b=>/^:20:/m.test(b));if(!blocks.length)throw fail();let iban='';const transactions:BankTransaction[]=[];
 for(const b of blocks){
  const fields=[...b.matchAll(/^:(\d{2}[A-Z]?):([^]*?)(?=^:\d{2}[A-Z]?:|^-}|$(?![^]))/gm)];
  const unique=(tag:string)=>{const found=fields.filter(f=>f[1]===tag);if(found.length!==1)throw fail();return found[0][2].trim();};
  iban=account(iban,unique('25'));const sid=unique('20')+':'+unique('28C'),opening=fields.find(f=>/^60[FM]$/.test(f[1]))?.[2].trim();
  if(!opening||! /^[CD]\d{6}EUR\d+,\d{0,2}$/.test(opening))throw fail();let occurrence=0;
  for(let i=0;i<fields.length;i++){const f=fields[i];if(f[1]!=='61')continue;
   const m=/^(\d{6})(\d{4})?(RC|RD|C|D)([A-Z])?(\d+,\d{0,2})([\s\S]*)$/.exec(f[2].trim());if(!m)throw fail();
   const valueDate='20'+m[1].slice(0,2)+'-'+m[1].slice(2,4)+'-'+m[1].slice(4,6);let year=Number(valueDate.slice(0,4));const bm=m[2]?.slice(0,2),vm=valueDate.slice(5,7);if(bm==='12'&&vm==='01')year--;if(bm==='01'&&vm==='12')year++;
   const bookingDate=m[2]?year+'-'+m[2].slice(0,2)+'-'+m[2].slice(2):valueDate,info=fields[i+1]?.[1]==='86'?fields[i+1][2].replaceAll('\n','').trim():'',parts:Record<string,string>={};for(const p of info.matchAll(/\?(\d{2})([^?]*)/g))parts[p[1]]=(parts[p[1]]??'')+p[2];
   const reference=/\/\/([^\n]+)/.exec(m[6])?.[1].trim();transactions.push({id:reference&&reference!=='NONREF'?'mt940:ref:'+reference:'mt940:stmt:'+sid+':'+(++occurrence),bookingDate,valueDate,amount:money(m[5].replace(',','.').replace(/\.$/,'.00'),m[3]==='D'||m[3]==='RC'),currency:'EUR',counterparty:(parts['32']??'')+(parts['33']??''),purpose:info.includes('?')?Array.from({length:10},(_,n)=>parts[String(n+20)]??'').join(''):info});
  }
 }
 return {format:'mt940',iban,transactions};
}
export function parseStatement(text:string):Statement{
 if(new TextEncoder().encode(text).length>4*1024*1024)throw fail();const s=text.trim().startsWith('<')?camt(text):mt940(text.replace(/^\uFEFF/,''));
 if(!s.transactions.length)throw fail();bankBatch({providerAccountKey:'file:'+s.iban,transactions:s.transactions});return s;
}
