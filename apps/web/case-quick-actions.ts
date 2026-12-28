export function caseQuickActions(id:string){
 const base='/faelle/'+id,care=(section:string,newEntry=false)=>base+'/betreuung/'+section+(newEntry?'?entry=new':''),file=(kind:string)=>'/dateien?'+new URLSearchParams({scope:id,entry:'new',kind});
 return [
  ['Fallchronik',base+'/chronik'],['Als Arbeitsfall merken','/arbeitsfaelle?fall='+id],
  ['Notiz erfassen',care('documentation',true)],['Sprachmemo aufnehmen',file('file')+'&capture=audio'],['Transkript prüfen',file('file')],['Dateianlage erfassen',file('file')],
  ...[['followup','Wiedervorlage'],['event','Termin'],['task','Aufgabe'],['deadline','Frist']].map(([kind,label])=>[label+' anlegen','/organisation?'+new URLSearchParams({caseId:id,kind,entry:'new'})]),
  ...[['wish','Wunsch'],['goal','Ziel'],['need','Bedarf'],['measure','Maßnahme'],['decision','Entscheidung'],['review','Auswertung']].map(([type,label])=>[label+' planen',care('planning',true)+'&type='+type]),
  ['E-Mail vorbereiten','/kommunikation?'+new URLSearchParams({caseId:id,kind:'draft',entry:'new'})],['Kontakt anlegen','/kommunikation?'+new URLSearchParams({caseId:id,kind:'contact',entry:'new'})],
  ['Handkasse',base+'/finanzen/cash'],['Überweisung vorbereiten',base+'/ueberweisung'],['Bankkonten',base+'/finanzen/accounts'],['Vermögen',base+'/finanzen/assets-begin'],['Lebensunterhalt',care('income')],['Schulden',base+'/finanzen/debts'],
  ['Vergütung','/buero-verguetung?caseId='+id],['Fahrt erfassen','/buero/trip?entry=new&caseId='+id],['Gesundheit',care('health')],['Fähigkeiten und Alltag',care('abilities')],['Wohnen',care('housing')],
  ['Bericht oder Formular',base+'/pdf-ausgaben'],['Rechnungslegung',base+'/finanzen/snapshots'],['Betreuungsübersicht',care('care-overview')],['Genehmigung erfassen',care('approvals',true)],['Dokument schreiben',file('editor')],['Falldokumentation',care('documentation')],['Planungsverlauf',care('planning')]
 ].map(([label,href])=>({label,href}));
}
