import {fileDebtAnalysis} from '@betreuungsbuero/persistence/file-debt-analysis';
import {filesRuntime} from './files-runtime.ts';
import {financeTable} from '@betreuungsbuero/pdf/finance-table';
import {bankPeriod} from '@betreuungsbuero/pdf/bank-parts';
import {open} from 'node:fs/promises';
import {constants} from 'node:fs';
import type {Pool} from 'pg';
import {finance,type Finance} from '@betreuungsbuero/application/finance';
import {hibiscusReader} from '@betreuungsbuero/application/hibiscus-reader';
import {postgresFinance} from '@betreuungsbuero/persistence/postgres-finance';
import {hibiscusHttp,type HibiscusConfiguration} from '@betreuungsbuero/persistence/hibiscus-http';
import {financePdf} from '@betreuungsbuero/pdf/finance';
import {parseJson} from '@betreuungsbuero/contracts/json';
// Installed configuration is private and separate from case data, APIs, logs and build artifacts.
export async function financeRuntime(pool:Pool,bankConfigFile?:string,documentRoot?:string):Promise<Finance>{
 const analysis=documentRoot?fileDebtAnalysis(pool,await filesRuntime(pool,documentRoot)):undefined;
  if(!bankConfigFile)return finance(postgresFinance(pool),undefined,financePdf,financeTable,analysis,bankPeriod);
  const file=await open(bankConfigFile,constants.O_RDONLY|constants.O_NOFOLLOW);
  let config:HibiscusConfiguration;
  try{
    const info=await file.stat();
    if(!info.isFile()||info.size>65536||process.platform!=='win32'&&(info.mode&0o077)!==0)throw new Error('FINANCE_CONFIG_PERMISSIONS');
    const raw=parseJson(await file.readFile('utf8'));
    if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!['url','username','password','amountFormat','ca','timeoutMs','responseBytes','serverResultLimit','enablePayments'].includes(k)))throw new Error('FINANCE_CONFIG_INVALID');
    config=raw as HibiscusConfiguration;
  }finally{await file.close();}
  return finance(postgresFinance(pool),hibiscusReader(hibiscusHttp(config)),financePdf,financeTable,analysis,bankPeriod);
}

export async function financeFromConfig(pool:Pool,config:unknown,documentRoot?:string):Promise<Finance>{const analysis=documentRoot?fileDebtAnalysis(pool,await filesRuntime(pool,documentRoot)):undefined;if(!config)return finance(postgresFinance(pool),undefined,financePdf,financeTable,analysis,bankPeriod);if(typeof config!=='object'||Array.isArray(config)||Object.keys(config).some(k=>!['url','username','password','amountFormat','ca','timeoutMs','responseBytes','serverResultLimit','enablePayments'].includes(k)))throw Error('FINANCE_CONFIG_INVALID');return finance(postgresFinance(pool),hibiscusReader(hibiscusHttp(config as HibiscusConfiguration)),financePdf,financeTable,analysis,bankPeriod);}
