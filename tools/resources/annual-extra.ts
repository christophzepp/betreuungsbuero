import type {PdfOverlay} from '../../packages/contracts/pdf-export.ts';
export function annualExtra(assets:boolean){
 const text:PdfOverlay['text']={},checks:PdfOverlay['checks']={},labels:Record<string,string>={};
 const txt=(id:string,label:string,page:number,x:number,y:number,width:number,maxLines=1,lineHeight=21)=>{labels[id]=label;text[id]={page,x,y,width,size:9,maxLines,lineHeight};};
 const check=(id:string,label:string,page:number,options:[string,number,number][])=>{labels[id]=label;checks[id]=Object.fromEntries(options.map(([key,x,y])=>[key,{page,x,y}]));};
 txt('care_other','Weitere Versorgung: Person oder Dienst',0,126,assets?318:276,386);
 txt('contact_other','Sonstiger zeitlicher Abstand: Text',1,126,assets?306:341,386);
 txt('condition_reason','Gründe der Zustandsänderung: Text',0,168,assets?100:114,347);
 check('condition_reason_mark','Gründe der Zustandsänderung: Auswahl',0,[['Gründe angegeben',109,assets?99:113]]);
 check('communication','Verständigung',0,[['möglich',353,assets?85:99],['nicht möglich',assets?427:424,assets?85:99],['eingeschränkt möglich',assets?122:119,assets?64:78]]);
 txt('communication_reason','Grund eingeschränkter Verständigung',0,111,assets?45:58,402,assets?1:2,21);
 if(assets)txt('communication_continued','Grund eingeschränkter Verständigung: Fortsetzung',1,111,789,402);
 check('orientation','Orientierung',1,[['zeitlich und örtlich orientiert',191,assets?752:773],['verwirrt',348,assets?752:773]]);
 txt('doctor','Hausarzt: Name, Anschrift und Telefon',1,111,assets?697:718,402);
 txt('doctor_other','Weiterer Arzt: erste Zeile',1,180,assets?657:678,336);
 txt('doctor_other_continued','Weiterer Arzt: zweite Zeile',1,111,assets?629:650,402);
 const page=assets?5:4,delta=assets?-45:0;
 check('allowance_decision','Aufwandspauschale: Antrag oder Verzicht',page,[['Antrag aufrechterhalten oder stellen',73,608+delta],['Verzicht ausdrücklich erklären',73,438+delta]]);
 check('allowance_treasury','Aufwandspauschale: Auszahlung aus der Staatskasse',page,[['Auszahlung aus der Staatskasse ausdrücklich beantragen',73,579+delta]]);
 txt('allowance_iban','Aufwandspauschale: eigene IBAN',page,122,539+delta,261);
 txt('allowance_bank','Aufwandspauschale: eigene Bank',page,127,511+delta,256);
 txt('allowance_bic','Aufwandspauschale: eigene BIC',page,116,483+delta,147);
 txt('allowance_place_date','Aufwandspauschale: Ort und Datum',page,75,314+delta,190);
 return {text,checks,labels};
}
