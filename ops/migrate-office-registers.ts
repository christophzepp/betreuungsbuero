import {readFile,writeFile} from 'node:fs/promises';import {Pool} from 'pg';
import {officeRegisterSource} from '../packages/persistence/office-register-import.ts';
import {validateOfficeImport,applyOfficeImport,type OfficeImportPlan} from '@betreuungsbuero/persistence/office-import';
import {parseJson} from '@betreuungsbuero/contracts/json';
const [mode,sourceFile,planFile,reportFile,expected,objects]=process.argv.slice(2);
if(!['preview','check','apply'].includes(mode)||!sourceFile||!planFile||!reportFile||mode!=='preview'&&(!expected||!objects))throw Error('OFFICE_REGISTER_IMPORT_ARGUMENTS: preview|check|apply source.json plan.json report.json [preview-sha256 original-files-root]');
const source=await officeRegisterSource(sourceFile),plan=parseJson(await readFile(planFile,'utf8')) as OfficeImportPlan;
let report:unknown=validateOfficeImport(source,plan);
if(mode!=='preview'){const pool=new Pool();try{report=await applyOfficeImport(pool,source,plan,expected,objects,mode==='check');}finally{await pool.end();}}
await writeFile(reportFile,JSON.stringify(report,null,2)+'\n',{mode:0o600,flag:'wx'});console.log('OFFICE_REGISTER_IMPORT_REPORT_WRITTEN');
