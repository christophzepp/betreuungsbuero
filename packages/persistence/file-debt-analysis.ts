import type {Pool} from 'pg';
import {Fault} from '@betreuungsbuero/contracts';
import type {DebtAnalysisPort} from '@betreuungsbuero/contracts/finance-proposal';
import type {Files} from '@betreuungsbuero/application/files';
export function fileDebtAnalysis(pool:Pool,files:Files):DebtAnalysisPort{return {async readText(actor,caseId,versionId){
 const row=(await pool.query("SELECT v.document_id FROM poc_document_versions v WHERE v.case_id=$1 AND v.id=$2 AND v.state='available' AND public.poc_file_allowed($3,v.case_id::text,v.document_id,false)",[caseId,versionId,actor])).rows[0];if(!row)throw new Fault(404,'NOT_FOUND','Dokumentversion nicht freigegeben.');
 const version=await files.version(actor,caseId,row.document_id,versionId);if(version.state!=='available')throw new Fault(409,'DOCUMENT_NOT_READY','Originaldatei nicht verfügbar.');
 const proposals=(await pool.query("SELECT body FROM poc_file_proposals WHERE scope=$1 AND file_id=$2 AND version_id=$3 AND sha256=$4 AND origin='ocr' ORDER BY created_at DESC,id DESC LIMIT 2",[caseId,row.document_id,versionId,version.spec.sha256])).rows;
 if(proposals.length>1)throw new Fault(422,'INVALID_INPUT','Mehrere OCR-Fassungen vorhanden. Gewünschten Text in der Dateiansicht prüfen und ausdrücklich einfügen.');
 const text=proposals[0]?.body??(version.manifest?.mediaType==='text/plain'?await files.text(actor,caseId,row.document_id,versionId):null);if(text===null)throw new Fault(422,'INVALID_INPUT','In der Dateiansicht zuerst die lokale OCR ausführen und den Vorschlag speichern.');
 await files.entry(actor,caseId,row.document_id);return text;
 }};}
