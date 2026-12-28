import {writeFile,readFile} from 'node:fs/promises';
import {Pool} from 'pg';
import {parseJson} from '@betreuungsbuero/contracts/json';
import {identitySource} from '@betreuungsbuero/persistence/identity-import-source';
import {validateIdentityImport,type IdentityImportPlan} from '@betreuungsbuero/persistence/identity-import-plan';
import {applyIdentityImport} from '@betreuungsbuero/persistence/identity-import';
import {masterKeyFile} from '@betreuungsbuero/persistence/identity-crypto';
const [mode,sourcePath,planPath,reportPath,expected,masterPath,legacyPath,originals]=process.argv.slice(2);
if(!['preview','check','apply'].includes(mode)||!sourcePath||!planPath||!reportPath||mode!=='preview'&&(!expected||!masterPath))throw Error('IDENTITY_IMPORT_ARGUMENTS: preview|check|apply sqlite-copy reviewed-plan.json new-report.json [preview-sha256 master-key-file legacy-key-file originals-directory]');
try{const source=await identitySource(sourcePath),plan=parseJson(await readFile(planPath,'utf8')) as IdentityImportPlan;let report:unknown=validateIdentityImport(source,plan);if(mode!=='preview'){const pool=new Pool();try{report=await applyIdentityImport(pool,source,plan,expected,{master:await masterKeyFile(masterPath),legacyKey:legacyPath?await masterKeyFile(legacyPath):undefined,originals,dryRun:mode==='check'});}finally{await pool.end();}}await writeFile(reportPath,JSON.stringify(report,null,2)+'\n',{mode:0o600,flag:'wx'});console.log('IDENTITY_IMPORT_REPORT_WRITTEN');}catch{console.error('IDENTITY_IMPORT_NOT_CONFIRMED: Prüfplan, Quellkopie, Schlüssel und Zielzustand prüfen. Keine Zugangsdaten werden ausgegeben.');process.exitCode=1;}
