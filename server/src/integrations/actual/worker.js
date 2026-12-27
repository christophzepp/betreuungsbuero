'use strict';
// One SDK instance per budget, never shared across people or concurrent requests.
const {readOnlyFetch,fail}=require('./transport');
const {summary,title}=require('./summary');

async function run({config,month,today}) {
  const {scope,fetch}=readOnlyFetch(config);
  globalThis.fetch=fetch;
  const api=require('@actual-app/api');
  try {
    await api.init({serverURL:config.url,sessionToken:config.token,dataDir:process.cwd(),verbose:false});
    const budgets=(await api.getBudgets()).filter(b=>b.state==='remote');
    if(budgets.length!==1) fail('SCOPE');
    const budget=budgets[0];
    const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
    if(!uuid.test(budget.groupId)||!uuid.test(budget.cloudFileId)) fail('SCOPE');
    if(config.groupId && (config.groupId!==budget.groupId || config.fileId!==budget.cloudFileId)) fail('CHANGED');
    scope.groupId=budget.groupId;
    scope.fileId=budget.cloudFileId;
    const label=title(budget.name);
    if(!label) fail('SCOPE');
    const encrypted=!!budget.encryptKeyId;
    await api.downloadBudget(scope.groupId,encrypted?{password:config.passphrase}:{});
    const currency=(await api.getPreferences()).defaultCurrencyCode;
    if(currency && String(currency).toUpperCase()!=='EUR') fail('CURRENCY');
    if(!scope.received) fail('CONNECTION');
    const report=month?await summary(api,month,today):undefined;
    return {name:label,groupId:scope.groupId,fileId:scope.fileId,encrypted,report};
  } catch(e) {
    if(scope.error) fail(scope.error);
    if(['token-expired','unauthorized'].includes(e.code)) fail('AUTH');
    if(['missing-key','decrypt-failure','test-key-failed','decrypt-test-failed','invalid-password','invalid-key'].includes(e.code)) fail('KEY');
    throw e;
  } finally { await api.shutdown().catch(()=>{}); }
}
process.once('message',async job=>{
  let reply;
  try {reply={data:await run(job)};}
  catch(e) {reply={error:['ADDRESS','AUTH','SCOPE','KEY','CHANGED','SIZE','MONTH','AMOUNT','CURRENCY'].includes(e.code)?e.code:'CONNECTION'};}
  process.send(reply,()=>process.exit(0));
});
process.on('disconnect',()=>process.exit(1));
