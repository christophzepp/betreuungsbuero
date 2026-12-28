import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import {PDFDocument} from 'pdf-lib';
export async function coordinateSmoke(origin,headers,writeHeaders,caseId,caseRevision,worker){
 for(const [templateId,pages,values,signature,additionalSignatures]of [
  ['annual_assets_original_positions',6,{'stamm.personName':'Synthetischer Jahresbericht',asset_current_reference:'000123',asset_current_amount:'0,10'},{mode:'blank'},{allowance:{mode:'name',value:'Antragsname'}}],
  ['annual_noassets_original_positions',5,{'stamm.personName':'Synthetischer Jahresbericht',allowance_decision:'Antrag aufrechterhalten oder stellen'},{mode:'name',value:'Berichtsname'}],
  ['suggestion_original_positions',4,{sug_person:'Synthetische Anregung',sug_proposal_type:'schlage ich die unten genannte Person vor',sug_proposal_person:'Synthetische vorgeschlagene Person'},{mode:'blank'}],
  ['closing_original_positions',2,{'stamm.personName':'Synthetischer Schlussbericht',documents_status:'herausgegeben',documents_date:'2026-10-10'},{mode:'blank'}],
  ['initial_original_positions',5,{'stamm.personName':'Compiled Originalposition','stamm.personGeburtsdatum':'1980-01-02'},{mode:'name',value:'Erika Muster'}],
  ['death_notice_original_positions',1,{death_name:'Synthetische Originalposition',death_date:'2026-10-09'},{mode:'blank'}],
  ['funeral_original_positions',2,{fd_name:'Synthetische Originalposition',fd_burial_type:'Flussbestattung',fd_river:'Rhein'},{mode:'blank'}],
  ['extension_original_positions',4,{ext_name:'Synthetische Originalposition',ext_reference:'001/26',ext_extend_seven:'Monate',ext_extend_months:'6'},{mode:'blank'}],
 ]){
  const exportId=randomUUID(),path=origin+`/api/v2/cases/${caseId}/pdf-exports`;
  const queue=await fetch(path,{method:'POST',headers:{...writeHeaders,'content-type':'application/json'},body:JSON.stringify({exportId,caseId,caseRevision,templateId,source:{kind:'manual'},values,signature,...(additionalSignatures?{additionalSignatures}:{})})});assert.equal(queue.status,202,await queue.clone().text());
  for(let i=0;i<30;i++){await worker.once();if((await(await fetch(path+`/${exportId}/status`,{headers})).json()).status==='ready')break;}
  const output=await fetch(path+`/${exportId}/pdf`,{headers});assert.equal(output.status,200,await output.clone().text());assert.equal((await PDFDocument.load(await output.arrayBuffer())).getPageCount(),pages);
 }
}
