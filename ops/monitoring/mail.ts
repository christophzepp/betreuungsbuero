import {communicationSmtp,type SmtpConfiguration} from '@betreuungsbuero/persistence/communication-smtp';
import {providerNetwork,withProviderNetwork,type ProviderNetwork} from '@betreuungsbuero/persistence/provider-network';
import {mailbox,type CommunicationEntry} from '@betreuungsbuero/contracts/communication';
import type {ProtectionAlert,AlertSender} from './outbox.ts';
export type AlarmMailConfig={smtp:SmtpConfiguration;from:string;to:string;network?:ProviderNetwork};
const labels:Record<string,string>={BACKUP_UNVERIFIED:'Die externe Sicherung konnte nicht vollständig geprüft werden.',BACKUP_TIME_INVALID:'Die Zeitangaben der Sicherung sind ungültig.',BACKUP_TOO_OLD:'Die letzte Sicherung überschreitet die gewählte Frist.',BACKUP_VERIFICATION_TOO_OLD:'Die letzte Integritätsprüfung überschreitet die gewählte Frist.',DATABASE_REPLICA_UNCONFIRMED:'Die synchrone Datenbankkopie ist nicht bestätigt.',DOCUMENT_REPLICA_UNCONFIRMED:'Die synchrone Dokumentkopie ist nicht bestätigt.',FAILOVER_FENCING_UNCONFIRMED:'Der Ausschluss zweier aktiver Schreiber ist nicht bestätigt.',FAILOVER_REHEARSAL_MISSING:'Eine erfolgreiche Umschaltprobe fehlt.'};
export function alertText(alert:ProtectionAlert){return [alert.kind==='protection-attention'?'Der Schutzstatus des Betreuungsbüros erfordert Aufmerksamkeit.':'Der überwachte Schutzstatus ist bereit.','Prüfzeitpunkt: '+alert.status.checkedAt,...alert.status.findings.map(f=>f.startsWith('SERVICE_UNAVAILABLE:')?'Dienst antwortet nicht: '+f.split(':')[1]:(labels[f]??'Ungeklärter Schutzstatus.')),'Vorgang: '+alert.id,'Diese Meldung enthält keine Falldaten. Der angezeigte Status ersetzt keine unabhängige Wiederherstellungsprüfung.'].join('\n');}
export function alarmMail(config:AlarmMailConfig,options:Parameters<typeof communicationSmtp>[1]={}):AlertSender{
 if(!config||Object.keys(config).some(k=>!['smtp','from','to','network'].includes(k)))throw Error('MONITOR_MAIL_CONFIG');
 const from=mailbox(config.from),to=mailbox(config.to),network=providerNetwork(config.network??{privateTargets:[]}),smtp=communicationSmtp([config.smtp],options);
 const common={owner:'operations',deleted:false,state:'draft' as const,providerId:'',providerEvidence:'',sourceId:'',updatedAt:'2026-10-09T00:00:00.000Z',canWrite:true};
 const account:CommunicationEntry={...common,id:config.smtp.accountId,value:{caseId:'',kind:'account',visibility:'private',title:'Betriebsüberwachung',data:{address:from,connector:config.smtp.connector,channel:'email',enabled:true}}};
 return async alert=>{
  const entry:CommunicationEntry={...common,id:alert.id,updatedAt:alert.status.checkedAt,value:{caseId:'',kind:'draft',visibility:'private',title:'Betriebsüberwachung',data:{to:[to],cc:[],bcc:[],replyTo:'',subject:alert.kind==='protection-attention'?'Betreuungsbüro: Schutzstatus prüfen':'Betreuungsbüro: Schutzstatus bereit',text:alertText(alert),html:''}}};
  const result=await withProviderNetwork(network,()=>smtp.send(account,entry,[],async()=>{throw Error('MONITOR_ATTACHMENTS_FORBIDDEN');}));
  if(result?.state!=='accepted'||result.providerId!==`<${alert.id}@${from.split('@')[1]}>`)throw Error('MONITOR_SEND_UNCONFIRMED');return 'accepted';
 };
}
