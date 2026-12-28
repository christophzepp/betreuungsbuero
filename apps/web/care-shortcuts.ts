import {careLink,careSection,type CarePage} from '@betreuungsbuero/contracts/care';
export function careShortcuts(p:CarePage){const base='/faelle/'+p.caseId,sid=p.section,s=careSection(sid),links:{label:string;href:string}[]=[];
 if(['doctors','emergency'].includes(sid)&&p.canWrite)links.push({label:'Kontakt aus Adressbuch übernehmen',href:base+'/betreuung/'+sid+'/kontakte'});
 if(s.area==='gesundheit'&&p.record&&p.record.entry!=='new')for(const [kind,label] of [['event','Termin'],['task','Aufgabe'],['followup','Wiedervorlage']])links.push({label:label+' aus gespeicherten Angaben vorbereiten',href:'/organisation?'+new URLSearchParams({entry:'new',caseId:p.caseId,kind,careSection:sid,careEntry:careLink(p.record.entry,p.revision,sid,p.record.identity)})});
 if(sid.startsWith('linked-')&&p.record?.identity)links.push({label:'Kalender-/Aufgabenveröffentlichung prüfen',href:'/organisation?'+new URLSearchParams({caseId:p.caseId,link:p.record.identity,section:sid})});
 if(sid.startsWith('report-')){const type=sid.slice(7);if(['initial','annual_assets','annual_noassets','closing'].includes(type))links.push({label:'Gespeicherten Bericht als PDF vorbereiten',href:base+'/pdf-ausgaben?'+new URLSearchParams({template:'tpl_v159_'+type,source:'report'})});}
 if(s.area==='gesundheit'||s.area==='genehmigungen')links.push({label:'Falldokumente prüfen',href:'/dateien?scope='+p.caseId});
 return links;
}
