import {providerFetch} from './provider-fetch.ts';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {open,rename,unlink,mkdir,rmdir,lstat} from 'node:fs/promises';
import {constants} from 'node:fs';
import {dirname,join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {commKeys,commText} from '@betreuungsbuero/contracts/communication';
import {parseJson} from '@betreuungsbuero/contracts/json';
import {communicationResponse} from './communication-http.ts';
// The file and its parent must both be private. A replacement inherits the
// parent ACL. Only a fixed script is executed, paths travel in the environment.
const privateAcl = `
$ErrorActionPreference = 'Stop'
$me = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$allowed = @($me, 'S-1-5-18', 'S-1-5-32-544')
foreach ($path in @($env:BBU_TOKEN_FILE, $env:BBU_TOKEN_PARENT)) {
 $item = Get-Item -LiteralPath $path -Force
 if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { exit 1 }
 $acl = Get-Acl -LiteralPath $path
 if ($allowed -notcontains $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value) { exit 1 }
 $found = $false
 foreach ($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])) {
  if ($rule.AccessControlType -eq 'Allow') {
   if ($allowed -notcontains $rule.IdentityReference.Value) { exit 1 }
   $found = $true
  }
 }
 if (-not $found) { exit 1 }
}
Write-Output 'OK'`;
async function checkWindows(path:string){
 if(process.platform!=='win32')return;
 const root=process.env.SystemRoot;
 if(!root)throw Error('OAUTH_STATE_PERMISSIONS');
 try{
  const result=await promisify(execFile)(join(root,'System32','WindowsPowerShell','v1.0','powershell.exe'),
   ['-NoLogo','-NoProfile','-NonInteractive','-Command',privateAcl],
   {encoding:'utf8',timeout:10000,maxBuffer:16384,windowsHide:true,
    env:{SystemRoot:root,WINDIR:root,BBU_TOKEN_FILE:path,BBU_TOKEN_PARENT:dirname(path)}});
  if(result.stdout.trim()!=='OK')throw Error();
 }catch{throw Error('OAUTH_STATE_PERMISSIONS');}
}
export async function communicationToken(path:string,request:typeof fetch=providerFetch):Promise<string>{
 async function read(){
  const before=await lstat(path);
  if(!before.isFile()||before.nlink!==1)throw Error('OAUTH_STATE_PERMISSIONS');
  await checkWindows(path);
  const file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW);try{const info=await file.stat();if(!info.isFile()||info.nlink!==1||info.ino!==before.ino||info.dev!==before.dev||info.size>64000||process.platform!=='win32'&&(info.mode&0o077))throw Error('OAUTH_STATE_PERMISSIONS');const state=parseJson(await file.readFile('utf8'));commKeys(state,['accessToken','expiresAt','refreshToken','clientId','clientSecret','tokenUrl']);for(const k of ['accessToken','refreshToken','clientId','clientSecret','tokenUrl'])commText(state[k],16000);if(!Number.isSafeInteger(state.expiresAt)||!state.refreshToken||!state.clientId)throw Error('OAUTH_STATE_INVALID');const u=new URL(state.tokenUrl);if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash)throw Error('OAUTH_ENDPOINT_INVALID');return state;}finally{await file.close();}}
 let state=await read();if(state.accessToken&&state.expiresAt>Date.now()+60000)return state.accessToken;const lock=path+'.refresh-lock';await mkdir(lock,{mode:0o700}).catch(()=>{throw Error('OAUTH_REFRESH_BUSY');});let temporary='';
 try{state=await read();if(state.accessToken&&state.expiresAt>Date.now()+60000)return state.accessToken;const params=new URLSearchParams({grant_type:'refresh_token',refresh_token:state.refreshToken,client_id:state.clientId});if(state.clientSecret)params.set('client_secret',state.clientSecret);const response=await request(state.tokenUrl,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:params,redirect:'manual',signal:AbortSignal.timeout(20000)});if(response.status!==200){await response.body?.cancel();throw Error('OAUTH_REAUTHORIZE');}const next=JSON.parse(await communicationResponse(response,64000));commText(next.access_token,16000);if(!next.access_token||!Number.isSafeInteger(next.expires_in)||next.expires_in<1||next.expires_in>31536000||next.token_type?.toLowerCase()!=='bearer')throw Error('OAUTH_RESPONSE_INVALID');if(next.refresh_token!==undefined)commText(next.refresh_token,16000);
 const value={...state,accessToken:next.access_token,expiresAt:Date.now()+next.expires_in*1000,refreshToken:next.refresh_token||state.refreshToken};temporary=path+'.'+randomUUID()+'.tmp';const file=await open(temporary,'wx',0o600);try{await file.writeFile(JSON.stringify(value)+'\n');await file.sync();}finally{await file.close();}await checkWindows(temporary);
 await rename(temporary,path);temporary='';
 if(process.platform==='win32'){await checkWindows(path);return value.accessToken;}
 const directory=await open(dirname(path),constants.O_RDONLY|constants.O_DIRECTORY);try{await directory.sync();}finally{await directory.close();}return value.accessToken;
 }finally{if(temporary)await unlink(temporary).catch(()=>{});await rmdir(lock);}
}
