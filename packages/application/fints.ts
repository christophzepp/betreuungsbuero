import {Fault} from '@betreuungsbuero/contracts';
import {normalizedIban,validIban} from '@betreuungsbuero/contracts/finance-bank';
import {financeInvalid,financeTarget} from '@betreuungsbuero/contracts/finance';
import {financeQuery} from '@betreuungsbuero/contracts/finance-query';
import {formRevision,validDay} from '@betreuungsbuero/contracts/values';
import {paymentDraft,paymentFields,type PaymentDraft} from '@betreuungsbuero/contracts/finance-payment';
import {checkBatch} from '@betreuungsbuero/contracts/finance-orders';
import {actorId,resourceId} from './access.ts';
import {answerValid,conflict,denied,descriptions,keys,malformed,prepare,prompt,standingList,summary} from './fints-input.ts';
import {reconciliation,saveBookings,verifyResult} from './fints-sync.ts';
import type {FinanceRepository} from './finance-ports.ts';
import type {BankDialog,Challenge,Fints,FintsJournal,FintsRequest,FintsResult,FintsScope,FintsTransport,FintsView,Outcome,Standing} from './fints-ports.ts';

type User = FintsScope & {actor:string};
type Account = FintsView & {key:string;bic:string};
type Session = {
  user:User;account:Account;request:Omit<FintsRequest,'userId'|'customerId'|'pin'>;
  dialog?:BankDialog;prompt?:Challenge;token?:string;id:string;claim?:string;summary:string;
  expires:number;bind?:FintsResult;sync?:{data:FintsResult;review:ReturnType<typeof reconciliation>};
};
const unfinished=()=>new Fault(503,'RESULT_UNCONFIRMED','Die Bankwirkung ist unklar. Nicht erneut senden. Bitte den Auftrag bei der Bank prüfen und das Ergebnis dokumentieren.');
const expired=()=>new Fault(409,'FINANCE_CONFLICT','Dieser Dialog ist abgelaufen oder bereits beantwortet. Vor einem erneuten Versand den Bankstatus prüfen.');
const same=(a:User,b:User)=>a.actor===b.actor&&a.session===b.session&&a.entry===b.entry&&a.caseId===b.caseId;
const transfer=(action:string)=>action==='transfer'||action==='batch';
const writes=(action:string)=>transfer(action)||['create','edit','delete'].includes(action);
function verifyPayments(s:Session,batch:boolean,rows:PaymentDraft[]){
  const expected=s.request.payments??[s.request.payment!];
  if(batch!==(s.request.action==='batch')||!rows.length||rows.length!==expected.length||
     rows.some((row,i)=>row.debtorIban!==s.account.iban||paymentFields.some(field=>row[field]!==expected[i][field])))throw conflict();
  if(batch)checkBatch(s.id,rows);
}
function scope(value:FintsScope):User {
  if(!value.session||!financeTarget(value.entry))throw denied();
  return {...value,actor:actorId(value.actor),caseId:resourceId(value.caseId)};
}
function bankFailure(code:string) {
  const hints:Record<string,string>={
    unsupported:'Die Bank bietet diesen Geschäftsvorfall für das Konto nicht an. Für wiederkehrende Zahlungen können Sie eine lokale Überweisungsserie vorbereiten.',
    changed:'Der Auftrag hat sich geändert. Bitte den Bestand bei der Bank erneut abrufen.',
    rejected:'Der Bankdialog wurde abgelehnt. Bitte die Angaben prüfen.',
    account:'Das EUR-Konto konnte im Bankzugang nicht eindeutig bestätigt werden.',
    gap:'Die Bank meldet eine Lücke oder einen unpassenden Anschlusssaldo. Mit den Originalauszügen abgleichen.',
    range:'Der Zeitraum wurde von der Bank nicht bestätigt. Bitte die verfügbaren Buchungstage prüfen.',
    limit:'Zu viele Buchungen. Bitte den Zeitraum in kleinere Abschnitte aufteilen.',
    auth:'Die Anmeldung wurde abgelehnt. Bitte die Zugangsdaten bei der Bank prüfen.'
  };
  return new Fault(502,'BANK_PROVIDER_REJECTED',Object.hasOwn(hints,code)?hints[code]:'Die Bank hat den Vorgang nicht bestätigt. Bitte Freigabe und Zeitraum prüfen.');
}

export function fints(repo:Pick<FinanceRepository,'read'|'bankAccount'|'orders'|'bankAssignments'|'change'|'bankWindow'|'bankSync'>,journal:FintsJournal,transport:FintsTransport,clock=Date.now):Fints {
  // One service per installed server. Only a random, single-use handle is sent
  // to the browser. PIN and TAN are never placed in the session or a receipt.
  const active=new Set<Session>();
  const lists=new Map<string,{user:User;revision:number;expires:number;orders:Standing[]}>();
  function end(s:Session){active.delete(s);s.token=undefined;s.dialog?.close();s.dialog=undefined;}
  function reap(){
    const now=clock();
    for(const s of active)if(s.expires<=now)end(s);
    for(const [id,l] of lists)if(l.expires<=now)lists.delete(id);
  }
  const interval=setInterval(reap,10000);interval.unref();
  async function account(u:User,orderId?:string):Promise<Account>{
    const {actor,caseId,entry}=u;
    const page=await repo.read(actor,caseId,'accounts','',entry,'0',financeQuery());
    if(!page.canWrite||!page.record)throw denied();
    const rights=await journal.check(actor,caseId,entry);
    const v=page.record.values,iban=normalizedIban(v.iban),blz=iban.slice(4,12);
    if(!/^DE\d{20}$/.test(iban)||!validIban(iban))throw financeInvalid('Bitte zuerst eine gültige deutsche Konto-IBAN erfassen.');
    const key=String(v.providerKey||'fints:'+iban);
    if(key!=='fints:'+iban&&key!=='file:'+iban&&!/^hibiscus:[1-9]\d*$/.test(key))throw financeInvalid('Für diese Kontozuordnung ist kein direkter Wechsel eingerichtet.');
    const bound=v.fintsIban===iban;
    if(v.fintsIban&&!bound)throw conflict();
    if(v.providerKey){
      const linked=await repo.bankAccount(actor,caseId,entry,true);
      if(linked.providerAccountKey!==key||linked.revision!==page.revision)throw conflict();
    }
    const result:Account={...rights,key,bound,iban,blz,host:transport.host(blz),revision:page.revision,
      title:page.title,institution:String(v.institution??''),holder:String(v.accountHolder??''),bic:String(v.bic??'')};
    if(typeof v.balance==='string'&&/^-?\d+\.\d{2}$/.test(v.balance)&&validDay(v.balanceDate)){
      result.balance=v.balance;result.balanceDay=v.balanceDate;
    }
    if(orderId!==undefined){
      if(!rights.canPay||!bound)throw denied();
      const order=await repo.orders.get(actor,caseId,resourceId(orderId));
      if(!order.direct||order.state!=='approved'||order.account!==entry||order.id!==orderId||order.caseId!==caseId||
        order.revision!==page.revision||order.payments.some(p=>p.debtorIban!==iban))throw conflict();
      if(order.batch){
        result.batch=order.payments.map(p=>paymentDraft(p,true));
        checkBatch(orderId,result.batch);
      }else if(order.payments.length===1)result.transfer=paymentDraft(order.payments[0],true);
      else throw conflict(); // A legacy multi-payment order has no FinTS batch approval.
    }
    return result;
  }

  async function verify(s:Session){
    if(!active.has(s)||s.expires<=clock())throw expired();
    const {actor,caseId}=s.user;
    const a=await account(s.user,transfer(s.request.action)&&!s.claim?s.id:undefined);
    if(a.revision!==s.account.revision||a.key!==s.account.key||a.iban!==s.account.iban||a.bound!==s.account.bound)throw conflict();
    if(writes(s.request.action)&&!a.canPay)throw denied();
    if(!s.claim){
      if(transfer(s.request.action))verifyPayments(s,!!a.batch,a.batch??(a.transfer?[a.transfer]:[]));
      return;
    }
    if(transfer(s.request.action)){
      const claim=await repo.orders.claimed(actor,caseId,s.id,s.claim);
      if(!claim||claim.providerAccountKey!==a.key)throw conflict();
      verifyPayments(s,!!claim.batch,claim.payments);
    }else await journal.assertPending(actor,caseId,s.id);
  }

  async function claim(s:Session){
    const {actor,caseId,entry}=s.user,action=s.request.action,expectedRevision=s.account.revision;
    if(s.claim||!writes(action))throw conflict();
    const token=crypto.randomUUID();
    if(transfer(action)){
      const receipt=await repo.orders.change(actor,{caseId,id:s.id,account:'',action:'submit',payments:[],note:'',
        mutationId:crypto.randomUUID(),expectedRevision},token);
      if(receipt.claimToken!==token)throw conflict();
      s.account.revision=receipt.revision;
    }else if(action==='create'||action==='edit'||action==='delete'){
      s.account.revision=await journal.claim(actor,{caseId,entry,action,id:s.id,expectedRevision,providerKey:s.account.key,details:s.summary});
    }else throw conflict();
    s.claim=token;
    await verify(s);
  }

  function ask(s:Session,c:Challenge):Outcome{
    if(!active.has(s))throw expired();
    s.token=crypto.randomUUID();s.prompt=c;
    return {type:'challenge',token:s.token,prompt:c,summary:s.summary,sent:!!s.claim};
  }
  async function bind(s:Session,data:FintsResult,confirmed:boolean):Promise<Outcome>{
    const {actor,caseId,entry}=s.user,a=s.account;
    const provider=verifyResult(data,a.iban,a.key);
    const candidates=await repo.bankAssignments(actor,caseId,[provider]);
    const choices=candidates.items.filter(item=>item.iban===a.iban);
    if(candidates.revision!==a.revision||choices.length!==1||choices[0].entry!==entry||
      !['matched','bound'].includes(choices[0].status)||choices[0].providerAccountKey!==a.key)throw conflict();
    if(!confirmed){
      s.bind=data;
      const change=!a.key.startsWith('fints:')?' Die bisherige Historie bleibt erhalten. Neue Abrufe und Überweisungen laufen für dieses Konto über FinTS.':'';
      return ask(s,{type:'challenge',kind:'bind',message:[data.holder,data.iban,data.bic].filter(Boolean).join(' · ')+' für '+a.title+' bestätigen.'+change});
    }
    await repo.change(actor,{caseId,entry,expectedRevision:a.revision,mutationId:crypto.randomUUID(),section:'accounts',parent:'',
      action:'change',changes:{providerKey:a.key,fintsIban:a.iban,...(!a.bic&&data.bic?{bic:data.bic}:{})},
      reason:'FinTS-Zuordnung nach IBAN-Abgleich mit der Bank bestätigt'});
    await journal.observe?.(actor,caseId,entry,{iban:a.iban,availableIbans:data.availableIbans,
      capabilities:data.capabilities,retentionDays:data.retentionDays});
    return {type:'done',message:'Das Konto ist für direktes Onlinebanking eingerichtet. Die PIN wurde nicht gespeichert.'};
  }

  async function importWindow(s:Session,data:FintsResult,answer?:string):Promise<Outcome>{
    const {actor,caseId,entry}=s.user,a=s.account,window={from:s.request.from!,through:s.request.through!};
    if(!s.sync){
      const saved=await repo.bankWindow(actor,caseId,entry,window);
      s.sync={data,review:reconciliation(a.key,window,data.transactions,saved)};
    }
    const {review}=s.sync,question=review.next(answer);
    if(question)return ask(s,question);
    await saveBookings(repo,actor,caseId,entry,a.revision,a.key,window,review.fresh,data,review.links);
    await journal.observe?.(actor,caseId,entry,{iban:a.iban,...window,capabilities:data.capabilities,
      retentionDays:data.retentionDays,gaps:data.gaps});
    const rows=data.transactions!,count=rows.length;
    const gaps=(data.gaps??[]).map(g=>g.from+' bis '+g.through+' ('+
      ({retention:'Abrufgrenze der Bank',balance:'Saldenabweichung',incomplete:'unvollständige Daten'})[g.reason]+')');
    return {type:'done',window,message:count+' gebuchte Umsätze von der Bank erhalten, '+review.fresh.length+
      ' neu übernommen. Die Bank kann ältere Zeiträume eingeschränkt bereitstellen.'+
      (gaps.length?' Bitte prüfen – '+gaps.join(', ')+'.':'')+(count>100?' Hier erscheinen die neuesten 100. Alle Buchungen sind im Konto abrufbar.':''),
      transactions:rows.slice().sort((a,b)=>b.bookingDate.localeCompare(a.bookingDate)).slice(0,100),
      balance:data.balance,balanceDay:data.balanceDay};
  }

  async function advance(s:Session,answer?:string):Promise<Outcome>{
    if(s.bind)return bind(s,s.bind,true);
    if(s.sync)return importWindow(s,s.sync.data,answer);
    if(s.prompt?.kind==='send')await claim(s);
    const reply=await s.dialog!.receive(answer);
    if(reply.type==='error')throw bankFailure(reply.code);
    if(reply.type==='challenge'){
      await verify(s);
      if(reply.kind==='send'&&(s.claim||!writes(s.request.action)))throw malformed();
      return ask(s,prompt(reply));
    }
    s.dialog?.close();s.dialog=undefined;
    verifyResult(reply,s.account.iban,s.account.key);
    const {caseId}=s.user,action=s.request.action;
    if(s.claim){
      const ref=reply.reference;
      if(typeof ref!=='string'||ref.length>200||!ref.trim()||ref.includes('\0'))throw malformed();
      if(action==='batch'&&ref!=='SF'+s.id.replaceAll('-','').toLowerCase())throw malformed();
      if(transfer(action))await repo.orders.finish(caseId,s.id,s.claim,ref);
      else await journal.finish(caseId,s.id,ref);
      return {type:'done',message:descriptions[action]+' · Bankantwort erhalten. Referenz '+ref+'. Bitte die tatsächliche Ausführung im Konto prüfen.'};
    }
    await verify(s);
    if(action==='connect')return bind(s,reply,false);
    if(action==='sync')return importWindow(s,reply);
    if(action!=='list')throw malformed();
    const orders=standingList(reply.orders),listToken=crypto.randomUUID();
    if(lists.size>=64)lists.delete(lists.keys().next().value!);
    lists.set(listToken,{user:s.user,orders:structuredClone(orders),revision:s.account.revision,expires:clock()+600000});
    return {type:'done',message:orders.length+' Daueraufträge bei der Bank.',orders,listToken};
  }

  async function step(s:Session,answer?:string):Promise<Outcome>{
    try{
      const result=await advance(s,answer);
      if(result.type==='done')end(s);
      return result;
    }catch(error){end(s);if(s.claim)throw unfinished();throw error;}
  }

  return {
    close(){clearInterval(interval);for(const s of active)end(s);lists.clear();},
    async view(input,orderId){const {key:_,bic:__,...view}=await account(scope(input),orderId);return view;},
    async perform(input,f){
      reap();
      const u=scope(input);
      if(f.action==='cancel'||f.action==='answer'){
        keys(f,f.action==='cancel'?['action','token']:['action','token','answer']);
        const s=[...active].find(s=>s.token&&s.token===f.token&&same(s.user,u));
        if(!s?.prompt)throw expired();
        if(f.action==='cancel'){
          end(s);
          if(s.claim)throw unfinished();
          return {type:'done',message:'Dialog beendet. Es wurde kein Zahlungsauftrag übermittelt.'};
        }
        if(!answerValid(s.prompt,f.answer))throw financeInvalid('Bitte die angeforderte Freigabe prüfen.');
        s.token=undefined; // Consume before the first await to prevent two concurrent continuations.
        try{await verify(s);}catch(error){end(s);if(s.claim)throw unfinished();throw error;}
        return step(s,f.answer);
      }
      const a=await account(u,f.action==='transfer'?resourceId(f.orderId):undefined);
      if(a.revision!==formRevision(f.revision))throw conflict();
      if(f.action==='resolve'){
        keys(f,['action','id','revision','note']);
        if(!a.canPay||!a.pending.some(p=>p.id===f.id))throw denied();
        if([...active].some(other=>other.claim&&other.id===f.id&&other.user.caseId===u.caseId))throw conflict();
        await journal.resolve(u.actor,u.caseId,u.entry,resourceId(f.id),f.note,a.revision);
        return {type:'done',message:'Die Prüfung wurde dokumentiert. Es wurde kein weiterer Bankauftrag ausgelöst.'};
      }
      const list=lists.get(f.listToken);
      const original=list&&same(u,list.user)&&list.revision===a.revision?list.orders.find(o=>o.id===f.originalId):undefined;
      const request=prepare(f,a,original);
      if(active.size>=8||[...active].filter(s=>s.user.actor===u.actor).length>=2)
        throw new Fault(503,'FINANCE_UNAVAILABLE','Bitte zuerst laufende Bankdialoge abschließen.');
      const {pin:_,userId:__,customerId:___,...operation}=request;
      const s:Session={user:u,account:a,request:operation,summary:summary(request),
        id:f.action==='transfer'?f.orderId:crypto.randomUUID(),expires:clock()+300000};
      active.add(s);
      try{
        s.dialog=await transport.open(request);
        if(!active.has(s))throw expired();
      }catch{end(s);throw new Fault(502,'BANK_CONNECTION_FAILED','Der geschützte Bankdialog konnte nicht gestartet werden.');}
      return step(s);
    }
  };
}
