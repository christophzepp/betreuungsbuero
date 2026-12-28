import {providerAddresses,providerLookup} from './provider-network.ts';
import {connect,type Socket} from 'node:net';
import {communicationToken} from './communication-oauth.ts';
import nodemailer from 'nodemailer';
import type {CommunicationProvider} from '@betreuungsbuero/application/communication';
import type {CommunicationEntry} from '@betreuungsbuero/contracts/communication';
import {commId,commKeys,commText} from '@betreuungsbuero/contracts/communication';
import {Fault} from '@betreuungsbuero/contracts';
export type SmtpConfiguration={type:'smtp';accountId:string;connector:string;host:string;port:number;secure:boolean;user:string;password:string;tokenFile?:string};
export function communicationSmtp(configs:SmtpConfiguration[],options:{allowLoopback?:boolean;timeoutMs?:number}={}):CommunicationProvider{
 const index=new Map<string,SmtpConfiguration>();
 for(const c of configs){commKeys(c,['type','accountId','connector','host','port','secure','user','password','tokenFile'],['type','accountId','connector','host','port','secure','user','password']);if(c.tokenFile!==undefined)commText(c.tokenFile,4000);commId(c.accountId);for(const k of ['connector','host','user','password'] as const)commText(c[k],2000);if(c.type!=='smtp'||!c.host||!/^[-a-zA-Z0-9.]+$/.test(c.host)||!c.user||!(c.password||c.tokenFile)||typeof c.secure!=='boolean'||!Number.isInteger(c.port)||c.port<1||c.port>65535||index.has(c.accountId)||!options.allowLoopback&&(/^(localhost|127\.|0\.)/.test(c.host)))throw Error('COMMUNICATION_SMTP_CONFIG');index.set(c.accountId,c);}
 function config(a:CommunicationEntry){const c=index.get(a.id);if(!c||a.value.kind!=='account'||a.value.data.channel!=='email'||c.connector!==a.value.data.connector)throw new Fault(503,'COMMUNICATION_UNAVAILABLE','SMTP-Transport für dieses Konto nicht eingerichtet.');return c;}
 return {prepare:account=>{config(account);},async send(account,entry,attachments,open){
  const c=config(account),timeout=options.timeoutMs??20000,local=Boolean(options.allowLoopback&&c.host==='127.0.0.1');
  await providerAddresses(c.host,c.port,undefined,local?{privateTargets:[{host:c.host,port:c.port,addresses:['127.0.0.1']}]}:undefined);
  const accessToken=c.tokenFile?await communicationToken(c.tokenFile):undefined;let socket:Socket|undefined,expired=false;const deadline=setTimeout(()=>{expired=true;socket?.destroy(new Error('SMTP_ABSOLUTE_DEADLINE'));},timeout);deadline.unref();const transport=nodemailer.createTransport({getSocket(_options,callback){if(expired){callback(new Error('SMTP_ABSOLUTE_DEADLINE'));return;}socket=connect({host:c.host,port:c.port,lookup:providerLookup(c.port,local)});const error=(e:Error)=>callback(e);socket.once('error',error);socket.once('connect',()=>{socket!.removeListener('error',error);callback(null,{connection:socket!});});},host:c.host,port:c.port,secure:c.secure,requireTLS:!c.secure&&!local,ignoreTLS:local,auth:accessToken?{type:'OAuth2',user:c.user,accessToken}:{user:c.user,pass:c.password},connectionTimeout:timeout,greetingTimeout:timeout,socketTimeout:timeout,tls:{rejectUnauthorized:true},disableFileAccess:true,disableUrlAccess:true,logger:false,debug:false});
  const streams:Awaited<ReturnType<typeof open>>[]=[];
  try{const files=[];for(const a of attachments){const content=await open(a.id);streams.push(content);files.push({filename:a.name,content,contentType:'application/octet-stream',contentDisposition:'attachment' as const});}
   const d=entry.value.data,messageId=`<${entry.id}@${String(account.value.data.address).split('@')[1]}>`;
   if(expired)throw Error('SMTP_ABSOLUTE_DEADLINE');const result=await transport.sendMail({from:account.value.data.address,to:d.to,cc:d.cc,bcc:d.bcc,replyTo:d.replyTo||undefined,subject:d.subject,text:d.text,html:d.html||undefined,messageId,headers:{'X-Betreuungsbuero-Dispatch-ID':entry.id},attachments:files,disableFileAccess:true,disableUrlAccess:true});
   if(!result.accepted?.length)return null;
   return {state:'accepted',providerId:messageId,evidence:`SMTP hat ${result.accepted.length} Empfänger angenommen; ${result.rejected?.length??0} abgewiesen. Zustellung ist nicht bestätigt. ${String(result.response??'').slice(0,2000)}`};
  }finally{clearTimeout(deadline);socket?.destroy();transport.close();for(const stream of streams)stream.destroy();}
 },async reconcile(account){config(account);return null;}};
}
