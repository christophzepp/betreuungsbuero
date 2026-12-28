import {createHash} from 'node:crypto';
import {communicationSmtp,type SmtpConfiguration} from '@betreuungsbuero/persistence/communication-smtp';
import {providerNetwork,withProviderNetwork,type ProviderNetwork} from '@betreuungsbuero/persistence/provider-network';
import {mailbox,commKeys,type CommunicationEntry} from '@betreuungsbuero/contracts/communication';
import type {ReminderSender,ReminderSubscription} from '@betreuungsbuero/application/scheduling-reminders';
export type ReminderMailConfig={smtp:SmtpConfiguration;from:string;origin:string;subscriptions:{actor:string;to:string;catchupHours:number}[];network?:ProviderNetwork};
export function reminderMail(config:ReminderMailConfig,options:Parameters<typeof communicationSmtp>[1]={}){
 commKeys(config,['smtp','from','origin','subscriptions','network'],['smtp','from','origin','subscriptions']);
 const from=mailbox(config.from),url=new URL(config.origin);if(url.protocol!=='https:'||url.origin!==config.origin)throw Error('REMINDER_ORIGIN');
 if(!Array.isArray(config.subscriptions)||config.subscriptions.length<1||config.subscriptions.length>100)throw Error('REMINDER_SUBSCRIPTIONS');
 const recipients=new Map<string,{actor:string;to:string}>(),actors=new Set<string>();
 const subscriptions:ReminderSubscription[]=config.subscriptions.map(s=>{
  commKeys(s,['actor','to','catchupHours']);if(typeof s.actor!=='string'||!s.actor||s.actor.length>200||actors.has(s.actor)||!Number.isInteger(s.catchupHours)||s.catchupHours<1||s.catchupHours>8760)throw Error('REMINDER_SUBSCRIPTION');actors.add(s.actor);
  const to=mailbox(s.to),route=createHash('sha256').update(JSON.stringify(['reminder-mail.v1',config.origin,s.actor,from,to])).digest('hex');recipients.set(route,{actor:s.actor,to});return {actor:s.actor,route,catchupHours:s.catchupHours};
 });
 const network=providerNetwork(config.network??{privateTargets:[]}),smtp=communicationSmtp([config.smtp],options);
 const common={owner:'reminders',deleted:false,state:'draft' as const,providerId:'',providerEvidence:'',sourceId:'',updatedAt:'2026-10-09T00:00:00.000Z',canWrite:true};
 const account:CommunicationEntry={...common,id:config.smtp.accountId,value:{caseId:'',kind:'account',visibility:'private',title:'Erinnerungen',data:{address:from,connector:config.smtp.connector,channel:'email',enabled:true}}};
 const send:ReminderSender=async delivery=>{
  const recipient=recipients.get(delivery.route);if(!recipient||recipient.actor!==delivery.actor)throw Error('REMINDER_RECIPIENT_CHANGED');
  const text=['Eine Erinnerung im Betreuungsbüro ist fällig.','Erinnerungszeitpunkt (UTC): '+delivery.remindAt,'Öffnen Sie den Eintrag nach der Anmeldung:',config.origin+'/organisation?entry='+delivery.itemId,'Diese Nachricht enthält keine Fallnamen, Termintexte oder Anhänge.','Die E-Mail bestätigt weder die Bearbeitung noch die Erledigung des Eintrags.','Versandkennung: '+delivery.id].join('\n');
  const entry:CommunicationEntry={...common,id:delivery.id,updatedAt:delivery.remindAt,value:{caseId:'',kind:'draft',visibility:'private',title:'Erinnerung',data:{to:[recipient.to],cc:[],bcc:[],replyTo:'',subject:delivery.critical?'Kritische Frist':'Betreuungsbüro: Erinnerung',
   text:delivery.critical?'Kritische Frist · Bitte in der Software prüfen.\n'+config.origin+'/organisation':text,html:''}}};
  const result=await withProviderNetwork(network,()=>smtp.send(account,entry,[],async()=>{throw Error('REMINDER_ATTACHMENTS_FORBIDDEN');}));
  if(result?.state!=='accepted'||result.providerId!==`<${delivery.id}@${from.split('@')[1]}>`)throw Error('REMINDER_UNCONFIRMED');return 'accepted';
 };
 return {subscriptions,send};
}
