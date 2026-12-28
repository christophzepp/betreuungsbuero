import {paymentDraft,type PaymentDraft} from '@betreuungsbuero/contracts/finance-payment';
import {financeInvalid} from '@betreuungsbuero/contracts/finance';
import {financeQrSvg} from './finance-qr.ts';
export function epcPayload(value:PaymentDraft){
 const p=paymentDraft(value),lines=['BCD','002','1','SCT',p.bic,p.name,p.iban,'EUR'+p.amount,'','',p.purpose];
 while(lines.at(-1)==='')lines.pop();const text=lines.join('\n');
 if(new TextEncoder().encode(text).length>331)throw financeInvalid('Der GiroCode überschreitet 331 Byte. Namen oder Verwendungszweck ausdrücklich kürzen.');
 return text;
}
export function paymentQr(value:PaymentDraft){return financeQrSvg(epcPayload(value));}
const x=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!));
// Exact, deterministic export of the existing pain.001.001.03 contract. Never executes or records a payment.
export function paymentXml(value:PaymentDraft){
 const p=paymentDraft(value,true),id='SF'+p.id.replaceAll('-',''),agent=(bic:string)=>`<FinInstnId>${bic?`<BIC>${x(bic)}</BIC>`:'<Othr><Id>NOTPROVIDED</Id></Othr>'}</FinInstnId>`;
 return `<?xml version="1.0" encoding="UTF-8"?>\n<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.03"><CstmrCdtTrfInitn><GrpHdr><MsgId>${id}</MsgId><CreDtTm>${p.date}T00:00:00</CreDtTm><NbOfTxs>1</NbOfTxs><CtrlSum>${p.amount}</CtrlSum><InitgPty><Nm>${x(p.debtorName)}</Nm></InitgPty></GrpHdr><PmtInf><PmtInfId>${id}</PmtInfId><PmtMtd>TRF</PmtMtd><BtchBookg>false</BtchBookg><NbOfTxs>1</NbOfTxs><CtrlSum>${p.amount}</CtrlSum><PmtTpInf><SvcLvl><Cd>SEPA</Cd></SvcLvl></PmtTpInf><ReqdExctnDt>${p.date}</ReqdExctnDt><Dbtr><Nm>${x(p.debtorName)}</Nm></Dbtr><DbtrAcct><Id><IBAN>${p.debtorIban}</IBAN></Id></DbtrAcct><DbtrAgt>${agent(p.debtorBic)}</DbtrAgt><ChrgBr>SLEV</ChrgBr><CdtTrfTxInf><PmtId><EndToEndId>${id}</EndToEndId></PmtId><Amt><InstdAmt Ccy="EUR">${p.amount}</InstdAmt></Amt><CdtrAgt>${agent(p.bic)}</CdtrAgt><Cdtr><Nm>${x(p.name)}</Nm></Cdtr><CdtrAcct><Id><IBAN>${p.iban}</IBAN></Id></CdtrAcct>${p.purpose?`<RmtInf><Ustrd>${x(p.purpose)}</Ustrd></RmtInf>`:''}</CdtTrfTxInf></PmtInf></CstmrCdtTrfInitn></Document>`;
}
