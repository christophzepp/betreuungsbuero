
(function(){
'use strict';
/* Rückschreiben in die Stammdaten-Blätter „Vermögensaufstellung" (assets) und „Lebensunterhalt"
   (livelihood). Regeneriert das jeweilige Blatt mit den Stilen der Vorlage; die dynamische
   Import-Erkennung (parseAssets / Lebensunterhalt) liest es wieder ein. */
function xe(s){return ((typeof window!=='undefined'&&window.__xmlSauber)?window.__xmlSauber(s):String(s==null?'':s)).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
/* Zellbezuege sind im Blatt eindeutig - deshalb direkt nach der Zelle suchen. Die fruehere
   Fassung schnitt erst die Zeile heraus (<row r="N">…</row>). Bei einer SELBSTSCHLIESSENDEN
   Zeile (<row r="3" .../> - in der kuratierten Vorlage ist Zeile 3 genau das) lief dieser
   Schnitt bis zum Ende der NAECHSTEN Zeile und lieferte deren Stile: die Datenzeilen erbten
   den fetten Kopfstil, die Ueberschrift blieb mager (Nutzerfund 30.08.2026, Blatt
   „10 - Bedarfe & Wille"). */
function detectStyles(cur,keys){const sOf=(r,c)=>{const cm=cur.match(new RegExp('<c r="'+c+r+'"(?:"[^"]*"|[^>])*?\\bs="(\\d+)"'));return cm?+cm[1]:null;};const out={};for(const k in keys){out[k]=sOf(keys[k][0],keys[k][1]);}return out;}
function injectSheet(entries,fuzzy,defaultName,buildXml){
  try{
    const dec=new TextDecoder(),enc=new TextEncoder();
    const findE=n=>entries.find(x=>x.name===n);
    const wbE=findE('xl/workbook.xml'),relE=findE('xl/_rels/workbook.xml.rels'),ctE=findE('[Content_Types].xml');
    if(!wbE||!relE||!ctE)return false;
    let wb=dec.decode(wbE.data),rel=dec.decode(relE.data),ct=dec.decode(ctE.data);
    let partPath='',existing=null;
    for(const m of wb.matchAll(/<sheet\b[^>]*\/>/g)){const nm=((m[0].match(/name="([^"]*)"/)||[])[1]||'').replace(/&amp;/g,'&');if(norm(nm).includes(norm(fuzzy))){existing=m;break;}}
    if(existing){const ridM=existing[0].match(/r:id="([^"]+)"/);if(ridM){const relM=rel.match(new RegExp('<Relationship\\b[^>]*\\bId="'+ridM[1].replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'"[^>]*/>'));if(relM){const tM=relM[0].match(/Target="([^"]+)"/);if(tM)partPath='xl/'+tM[1].replace(/^\//,'').replace(/^xl\//,'');}}}
    if(!partPath){
      if(!/<\/sheets>/.test(wb)||!/<\/Relationships>/.test(rel)||!/<\/Types>/.test(ct))return false;
      let maxRid=0;for(const m of rel.matchAll(/Id="rId(\d+)"/g))maxRid=Math.max(maxRid,+m[1]);
      let maxSid=0;for(const m of wb.matchAll(/sheetId="(\d+)"/g))maxSid=Math.max(maxSid,+m[1]);
      const rid='rId'+(maxRid+1);let n=0;do{n++;partPath='xl/worksheets/sheet'+fuzzy+n+'.xml';}while(entries.some(x=>x.name===partPath));
      wb=wb.replace('</sheets>',`<sheet name="${xe(defaultName)}" sheetId="${maxSid+1}" r:id="${rid}"/></sheets>`);
      rel=rel.replace('</Relationships>',`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/${partPath.split('/').pop()}"/></Relationships>`);
      ct=ct.replace('</Types>',`<Override PartName="/${partPath}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`);
      wbE.data=enc.encode(wb);relE.data=enc.encode(rel);ctE.data=enc.encode(ct);
    }
    const partE=findE(partPath);
    const sheetXml=buildXml(partE?dec.decode(partE.data):'');
    if(partE)partE.data=enc.encode(sheetXml);else entries.push({name:partPath,data:enc.encode(sheetXml)});
    return true;
  }catch(e){try{console.error('Blatt-Injektion fehlgeschlagen ('+fuzzy+')',e)}catch(_e){}return false;}
}
function wsWrap(dim,cols,rows){return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="'+dim+'"/><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/>'+cols+'<sheetData>'+rows+'</sheetData></worksheet>';}

/* ===== Vermögensaufstellung ===== */
function vaData(){try{const a=state.caseData&&state.caseData.assets;if(a)return a;}catch(_e){}return {begin:[],end:[],debtsBegin:[],debtsEnd:[]};}
window.__vaHasData=function(){try{const a=vaData();return !!((a.begin&&a.begin.length)||(a.end&&a.end.length)||(a.debtsBegin&&a.debtsBegin.length)||(a.debtsEnd&&a.debtsEnd.length));}catch(_e){return false;}};
function vaCol(list){const rows=[],byCat={},order=[];(list||[]).forEach(e=>{const c=(e.category||'(ohne Kategorie)');if(!byCat[c]){byCat[c]=[];order.push(c);}byCat[c].push(e);});order.forEach(c=>{rows.push({cat:true,a:c});byCat[c].forEach(e=>rows.push({a:'',b:e.details||'',c:e.institution||'',d:(e.amount!=null&&e.amount!=='')?Number(e.amount):null}));});return rows;}
function vaSheetXml(cur){
  const s=detectStyles(cur,{title:[1,'A'],stich:[2,'A'],head:[4,'A'],catH:[5,'A'],catF:[5,'B'],text:[6,'A'],num:[6,'D']});
  const sm={title:s.title!=null?s.title:0,stich:s.stich!=null?s.stich:0,head:s.head!=null?s.head:0,catH:s.catH!=null?s.catH:0,catF:s.catF!=null?s.catF:0,text:s.text!=null?s.text:0,num:s.num!=null?s.num:0};
  const A=vaData();
  const tC=(ref,st,v)=>(v===''||v==null)?`<c r="${ref}" s="${st}"/>`:`<c r="${ref}" s="${st}" t="inlineStr"><is><t xml:space="preserve">${xe(v)}</t></is></c>`;
  const nC=(ref,st,v)=>(v==null)?`<c r="${ref}" s="${st}"/>`:`<c r="${ref}" s="${st}"><v>${Number(v)||0}</v></c>`;
  let rows='';
  rows+=`<row r="1">${tC('A1',sm.title,'1. Anfangsvermögen')}${tC('F1',sm.title,'2. Abschlussvermögen')}</row>`;
  rows+=`<row r="2">${tC('A2',sm.stich,'Stichtag:')}${tC('F2',sm.stich,'Stichtag:')}</row>`;
  const H=['Vermögensart','Details','Institut','Vermögenswert in €'];
  rows+=`<row r="4">${H.map((h,i)=>tC(String.fromCharCode(65+i)+'4',sm.head,h)).join('')}${H.map((h,i)=>tC(String.fromCharCode(70+i)+'4',sm.head,h)).join('')}</row>`;
  let r=5;
  const emit=(l,rt)=>{let c='';
    if(l){if(l.cat){c+=tC('A'+r,sm.catH,l.a)+`<c r="B${r}" s="${sm.catF}"/><c r="C${r}" s="${sm.catF}"/><c r="D${r}" s="${sm.catF}"/>`;}else{c+=tC('A'+r,sm.text,l.a)+tC('B'+r,sm.text,l.b)+tC('C'+r,sm.text,l.c)+nC('D'+r,sm.num,l.d);}}
    if(rt){if(rt.cat){c+=tC('F'+r,sm.catH,rt.a)+`<c r="G${r}" s="${sm.catF}"/><c r="H${r}" s="${sm.catF}"/><c r="I${r}" s="${sm.catF}"/>`;}else{c+=tC('F'+r,sm.text,rt.a)+tC('G'+r,sm.text,rt.b)+tC('H'+r,sm.text,rt.c)+nC('I'+r,sm.num,rt.d);}}
    rows+=`<row r="${r}">${c}</row>`;r++;};
  const left=vaCol(A.begin),right=vaCol(A.end),ld=vaCol(A.debtsBegin),rd=vaCol(A.debtsEnd);
  for(let i=0;i<Math.max(left.length,right.length);i++)emit(left[i],right[i]);
  if(ld.length||rd.length){emit({cat:true,a:'Schuldenart'},{cat:true,a:'Schuldenart'});for(let i=0;i<Math.max(ld.length,rd.length);i++)emit(ld[i],rd[i]);}
  const cols='<cols><col min="1" max="1" width="34"/><col min="2" max="2" width="24"/><col min="3" max="3" width="20"/><col min="4" max="4" width="16"/><col min="5" max="5" width="3"/><col min="6" max="6" width="34"/><col min="7" max="7" width="24"/><col min="8" max="8" width="20"/><col min="9" max="9" width="16"/></cols>';
  return wsWrap('A1:I'+Math.max(r-1,5),cols,rows);
}
// #29 Ansatz B: nur Werte in EXISTIERENDE Zellen der kuratierten Vorlage setzen (Stil je Zelle bleibt),
// Struktur (mergeCells/Formeln/x14) unangetastet. cellMap: {ref:{v, n?}}. Wird von Vermögen+Lebensunterhalt genutzt.
function setCuratedCells29(entries, matchKey, cellMap){
  const dec=new TextDecoder(),enc=new TextEncoder();
  const findE=n=>entries.find(x=>x.name===n);
  const wbE=findE('xl/workbook.xml'),relE=findE('xl/_rels/workbook.xml.rels');
  if(!wbE||!relE)return false;
  const wb=dec.decode(wbE.data),rel=dec.decode(relE.data);
  let partPath='';
  for(const m of wb.matchAll(/<sheet\b[^>]*\/>/g)){const nm=(m[0].match(/name="([^"]*)"/)||[])[1]||'';if(norm(nm).includes(matchKey)){const rid=m[0].match(/r:id="([^"]+)"/);if(rid){const rm=rel.match(new RegExp('Id="'+rid[1].replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'"[^>]*Target="([^"]+)"'));if(rm)partPath='xl/'+rm[1].replace(/^\//,'').replace(/^xl\//,'');}break;}}
  if(!partPath)return false;
  const partE=findE(partPath);if(!partE)return false;
  let xml=dec.decode(partE.data);
  const esc=s=>String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const colIdx=L=>{let n=0;for(const ch of L)n=n*26+(ch.charCodeAt(0)-64);return n;};
  const byRow={};
  for(const ref of Object.keys(cellMap)){const m=ref.match(/^([A-Z]+)(\d+)$/);if(!m)continue;(byRow[+m[2]]=byRow[+m[2]]||[]).push({ref,col:m[1],v:cellMap[ref].v,n:cellMap[ref].n});}
  for(const rn of Object.keys(byRow)){
    const rowRe=new RegExp('(<row\\b[^>]*\\br="'+rn+'"[^>]*>)([\\s\\S]*?)(</row>)');
    const rm=xml.match(rowRe); if(!rm)continue;
    let inner=rm[2];
    for(const cell of byRow[rn]){
      const cRe=new RegExp('<c r="'+cell.ref+'"((?:(?!\\/>|>)[\\s\\S])*)(?:\\/>|>[\\s\\S]*?<\\/c>)');
      const cm=inner.match(cRe);
      const s=cm?(cm[1].match(/\bs="(\d+)"/)||[])[1]:null; const sA=(s!=null)?` s="${s}"`:'';
      const newC = cell.n
        ? ((cell.v==null||cell.v==='')?`<c r="${cell.ref}"${sA}/>`:`<c r="${cell.ref}"${sA}><v>${Number(cell.v)||0}</v></c>`)
        : ((cell.v==null||cell.v==='')?`<c r="${cell.ref}"${sA}/>`:`<c r="${cell.ref}"${sA} t="inlineStr"><is><t xml:space="preserve">${esc(cell.v)}</t></is></c>`);
      if(cm){ inner=inner.replace(cRe,newC); }
      else { const ci=colIdx(cell.col); const cs=[...inner.matchAll(/<c r="([A-Z]+)\d+"/g)]; let pos=inner.length; for(const mm of cs){ if(colIdx(mm[1])>ci){ pos=mm.index; break; } } inner=inner.slice(0,pos)+newC+inner.slice(pos); }
    }
    xml=xml.replace(rowRe, rm[1]+inner+rm[3]);
  }
  partE.data=enc.encode(xml); return true;
}
// Feinkategorie/Freitext -> kuratierter Block (per Schlüsselwort; erster Treffer gewinnt, sonst letzter Block=Sammel).
// Summenformeln decken den GESAMTbereich ab -> Gesamtsumme immer korrekt, egal welcher Block; Dropdown erlaubt Umsortieren.
function matchBlock29(blocks,cat){const c=String(cat||'').toLowerCase();for(let i=0;i<blocks.length;i++){if(blocks[i].kw.some(k=>c.includes(k)))return i;}return blocks.length-1;}
function fillCuratedBlocks29(entries,matchKey,groups){
  const cellMap={};
  for(const g of groups){ // g: {items, blocks, cols:[art,det,inst,val]}
    const used=g.blocks.map(()=>0); const allRows=g.blocks.flatMap(b=>b.rows); let op=0;
    (g.items||[]).forEach(it=>{
      const hasNum=(it&&it.amount!=null&&it.amount!=='')||(it&&it.total!=null&&it.total!=='')||(it&&it.monthly!=null&&it.monthly!=='');
      if(!it||(!hasNum&&!it.details&&!it.institution&&!it.category&&it.description==null&&it.type==null))return;
      const bi=matchBlock29(g.blocks,it.category); let row;
      if(used[bi]<g.blocks[bi].rows.length)row=g.blocks[bi].rows[used[bi]++];
      else{while(op<allRows.length){const r=allRows[op++];if(!(g.cols[0]+r in cellMap)){row=r;break;}}if(!row)return;}
      const vals=g.map(it);
      g.cols.forEach((col,ci)=>{ if(col==null)return; const cv=vals[ci]; cellMap[col+row]={v:cv&&cv.n!=null?cv.v:cv, n:!!(cv&&typeof cv==='object'&&cv.n)}; });
    });
  }
  return setCuratedCells29(entries,matchKey,cellMap);
}
const VA_ASSET_BLOCKS=[
  {rows:[6,7,8,9,10],kw:['bargeld','konto','giro','spar','tagesgeld','festgeld','depot','genossenschaft','bauspar','paypal','guthaben','geld']},
  {rows:[12,13,14,15,16],kw:['aktie','anleihe','fonds','etf','wertpapier','zertifikat','beteiligung','unternehmen']},
  {rows:[18,19,20,21,22],kw:['lebensversicherung','rentenversicherung','kapital','unfallversicherung','altersvorsorge']},
  {rows:[24,25,26,27,28],kw:['immobilie','grundstück','eigenheim','eigentumswohnung','haus','erbbau','acker','wald','mietshaus']},
  {rows:[30,31,32,33,34],kw:['fahrzeug','pkw','auto','motorrad','wohnmobil','boot','schmuck','uhr','kunst','sammlung','möbel','wertgegenstand','tier','vorrat','beweglich']},
  {rows:[36,37,38,39,40],kw:['forderung','anspruch','darlehen an','kaution','steuererstattung','nachlass','erbansprüche','erbrecht','pflichtteil']},
  {rows:[42,43,44,45,46],kw:['nießbrauch','wohnrecht','lizenz','urheber','nutzungsrecht']},
  {rows:[48,49,50,51,52],kw:[]}
];
const VA_DEBT_BLOCKS=[
  {rows:[57,58,59,60,61],kw:['miet','nebenkosten','strom','gas','wasser','rundfunk','fernwärme','energie','wohnen']},
  {rows:[63,64,65,66,67],kw:['finanzamt','steuer','jobcenter','sozialamt','familienkasse','bußgeld','geldstrafe','gericht','rückforderung','öffentlich']},
  {rows:[69,70,71,72,73],kw:['kredit','hypothek','dispo','kreditkarte','raten','grundschuld','bank','darlehen']},
  {rows:[75,76,77,78,79],kw:['krankenkasse','pflegeversicherung','beitragsschuld','krankenversicherung','gesundheit','versicherung']},
  {rows:[81,82,83,84,85],kw:['abo','handy','mobilfunk','internet','versandhandel','online-shop','klarna','fitness','streaming','konsum','vertrag']},
  {rows:[87,88,89,90,91],kw:['unterhalt']},
  {rows:[93,94,95,96,97],kw:[]}
];
// Vermögen (#29 Ansatz B): assets{begin,end,debtsBegin,debtsEnd} in die festen kuratierten Blöcke von
// „05 - Vermögensaufstellung" (Anfangs A-D / Abschluss F-I; Schulden analog). Merges/Summenformeln/x14 bleiben.
window.__vaInjectSheet=function(entries){
  try{
    if(typeof setCuratedCells29==='function'){
      const A=vaData();
      const map=it=>[it.category||'', it.details||'', it.institution||'', {v:(it.amount!=null&&it.amount!=='')?Number(it.amount):null, n:true}];
      const ok=fillCuratedBlocks29(entries,'vermogensauf',[
        {items:A.begin,blocks:VA_ASSET_BLOCKS,cols:['A','B','C','D'],map},
        {items:A.end,blocks:VA_ASSET_BLOCKS,cols:['F','G','H','I'],map},
        {items:A.debtsBegin,blocks:VA_DEBT_BLOCKS,cols:['A','B','C','D'],map},
        {items:A.debtsEnd,blocks:VA_DEBT_BLOCKS,cols:['F','G','H','I'],map}
      ]);
      if(ok)return true;
    }
  }catch(e){try{console.error('Vermögen-Fill fehlgeschlagen',e)}catch(_e){}}
  return injectSheet(entries,'vermogensauf','05 - Vermögensaufstellung',vaSheetXml);
};

/* ===== Lebensunterhalt ===== */
function luData(){try{const l=state.caseData&&state.caseData.livelihood;if(l)return l;}catch(_e){}return {income:[],expenses:[]};}
window.__luHasData=function(){try{const l=luData();return !!((l.income&&l.income.length)||(l.expenses&&l.expenses.length));}catch(_e){return false;}};
function luGroup(list,map){const rows=[],by={},order=[];(list||[]).forEach(e=>{const c=(e.category||'(ohne Kategorie)');if(!by[c]){by[c]=[];order.push(c);}by[c].push(e);});order.forEach(c=>{rows.push({cat:true,val:c});by[c].forEach(e=>rows.push({vals:map(e)}));});return rows;}
function luSheetXml(cur){
  const s=detectStyles(cur,{title:[1,'A'],stand:[2,'A'],sec:[4,'A'],head:[5,'A'],incCat:[6,'A'],expCat:[6,'H'],nr:[11,'A'],text:[11,'B'],num:[11,'E'],status:[11,'N']});
  const g=(k,fb)=>s[k]!=null?s[k]:(fb!=null?fb:0);
  const sm={title:g('title'),stand:g('stand'),sec:g('sec',g('title')),head:g('head'),incCat:g('incCat',g('head')),expCat:g('expCat',g('incCat',g('head'))),nr:g('nr',g('text')),text:g('text'),num:g('num',g('text')),status:g('status',g('text'))};
  const L=luData();
  const tC=(ref,st,v)=>(v===''||v==null)?`<c r="${ref}" s="${st}"/>`:`<c r="${ref}" s="${st}" t="inlineStr"><is><t xml:space="preserve">${xe(v)}</t></is></c>`;
  const nC=(ref,st,v)=>(v==null||v==='')?`<c r="${ref}" s="${st}"/>`:`<c r="${ref}" s="${st}"><v>${Number(v)||0}</v></c>`;
  let rows='';
  rows+=`<row r="1">${tC('A1',sm.title,'1. Aktueller Stand über den monatlichen Lebensunterhalt')}</row>`;
  rows+=`<row r="2">${tC('A2',sm.stand,'Stand:')}</row>`;
  rows+=`<row r="4">${tC('A4',sm.sec,'Einkommen')}${tC('H4',sm.sec,'Ausgaben')}</row>`;
  const incH=['Nr.','Bezeichnung','Leistungsträger','Zahlungsfrequenz','Summe in € insgesamt','Summe monatlich in €'];
  const expH=['Nr.','Bezeichnung','Gläubiger','Zahlungsfrequenz','Summe in € insgesamt','Summe monatlich in €','Status / Stadium','Ratenzahlungsvereinbarung bis…'];
  rows+=`<row r="5">${incH.map((h,i)=>tC(String.fromCharCode(65+i)+'5',sm.head,h)).join('')}${expH.map((h,i)=>tC(String.fromCharCode(72+i)+'5',sm.head,h)).join('')}</row>`;
  const incRows=luGroup(L.income,e=>['', e.description||e.type||'', e.provider||'', e.frequency||'', e.total, (e.monthly!=null&&e.monthly!=='')?e.monthly:e.amount]);
  const expRows=luGroup(L.expenses,e=>['', e.description||'', e.creditor||'', e.frequency||'', e.total, e.monthly, e.status||'']);
  let r=6;
  const emit=(inc,exp)=>{let c='';
    if(inc){if(inc.cat){c+=tC('A'+r,sm.incCat,inc.val)+`<c r="B${r}" s="${sm.incCat}"/><c r="C${r}" s="${sm.incCat}"/><c r="D${r}" s="${sm.incCat}"/><c r="E${r}" s="${sm.incCat}"/><c r="F${r}" s="${sm.incCat}"/>`;}
      else{const v=inc.vals;c+=`<c r="A${r}" s="${sm.nr}"/>`+tC('B'+r,sm.text,v[1])+tC('C'+r,sm.text,v[2])+tC('D'+r,sm.text,v[3])+nC('E'+r,sm.num,v[4])+nC('F'+r,sm.num,v[5]);}}
    if(exp){if(exp.cat){c+=tC('H'+r,sm.expCat,exp.val)+`<c r="I${r}" s="${sm.expCat}"/><c r="J${r}" s="${sm.expCat}"/><c r="K${r}" s="${sm.expCat}"/><c r="L${r}" s="${sm.expCat}"/><c r="M${r}" s="${sm.expCat}"/><c r="N${r}" s="${sm.expCat}"/>`;}
      else{const v=exp.vals;c+=`<c r="H${r}" s="${sm.nr}"/>`+tC('I'+r,sm.text,v[1])+tC('J'+r,sm.text,v[2])+tC('K'+r,sm.text,v[3])+nC('L'+r,sm.num,v[4])+nC('M'+r,sm.num,v[5])+tC('N'+r,sm.status,v[6]);}}
    rows+=`<row r="${r}">${c}</row>`;r++;};
  for(let i=0;i<Math.max(incRows.length,expRows.length);i++)emit(incRows[i],expRows[i]);
  const cols='<cols><col min="1" max="1" width="6"/><col min="2" max="2" width="28"/><col min="3" max="3" width="22"/><col min="4" max="4" width="16"/><col min="5" max="6" width="16"/><col min="7" max="7" width="3"/><col min="8" max="8" width="6"/><col min="9" max="9" width="28"/><col min="10" max="10" width="22"/><col min="11" max="11" width="16"/><col min="12" max="13" width="16"/><col min="14" max="14" width="18"/><col min="15" max="15" width="20"/></cols>';
  return wsWrap('A1:O'+Math.max(r-1,6),cols,rows);
}
const LU_INCOME_BLOCKS=[
  {rows:[7,8,9,10,11],kw:['lohn','gehalt','minijob','selbstständ','freiberuf','werkstattlohn','erwerb','aufwandsentschädigung','übungsleiter','vermögenswirksam','beschäftigung']},
  {rows:[13,14,15,16,17],kw:['altersrente','erwerbsminderung','witwe','waise','betriebsrente','pension','rente']},
  {rows:[19,20,21,22,23],kw:['arbeitslosengeld','alg i','übergangsgeld','kurzarbeit','reha']},
  {rows:[25,26,27,28,29],kw:['bürgergeld','sozialhilfe','grundsicherung','asylbewerber','persönliches budget','sgb','wohngeld']},
  {rows:[31,32,33,34,35],kw:['pflegegeld','blindengeld','pflegezulage','pflegezuschlag','eingliederungshilfe']},
  {rows:[37,38,39,40,41],kw:['krankengeld','verletztengeld','unfallrente','berufsunfähigkeit','unfall','leibrente']},
  {rows:[43,44,45,46,47],kw:['kindergeld','kinderzuschlag','unterhaltsvorschuss','elterngeld','pflegekind']},
  {rows:[49,50,51,52,53],kw:['unterhalt','zuwendung','taschengeld']},
  {rows:[55,56,57,58,59],kw:['miete','pacht','zins','dividende','ertrag','vermietung','fonds','vermögen']}
];
const LU_EXPENSE_BLOCKS=[
  {rows:[7,8,9,10,11],kw:['miet','wohnen','unterkunft','nebenkosten','strom','gas','wasser','heizung','energie','fernwärme']},
  {rows:[13,14,15,16,17],kw:['gesundheit','pflege','medikament','arzt','therapie','kranken','zuzahlung']},
  {rows:[19,20,21,22,23],kw:['versicherung','vorsorge','haftpflicht','hausrat','rechtsschutz']},
  {rows:[25,26,27,28,29],kw:['mobilität','verkehr','auto','kfz','fahrkarte','ticket','benzin','öpnv','fahrzeug','tankstelle']},
  {rows:[31,32,33,34,35],kw:['kleidung','schuhe','ausstattung','bekleidung']},
  {rows:[37,38,39,40,41],kw:['freizeit','kultur','hobby','handy','telefon','internet','medien','abo','streaming','rundfunk','kommunikation','teilhabe']},
  {rows:[43,44,45,46,47],kw:['unterhalt','familie','kinder']},
  {rows:[49,50,51,52,53],kw:['steuer','abgabe','betreuung','verwaltung','gebühr','beitrag']},
  {rows:[55,56,57,58,59],kw:['schuld','rate','kredit','darlehen','verpflichtung','tilgung']}
];
// Lebensunterhalt (#29 Ansatz B): livelihood{income,expenses} in die festen kuratierten Blöcke von
// „06 - Lebensunterhalt" (Einkommen B-F, Ausgaben I-O). Merges/Summenformeln (F60/M60/F62)/x14 bleiben.
window.__luInjectSheet=function(entries){
  try{
    if(typeof setCuratedCells29==='function'){
      const L=luData();
      const nCell=v=>({v:(v!=null&&v!=='')?Number(v):null,n:true});
      const incMap=e=>[e.description||e.type||'', e.provider||'', e.frequency||'', nCell(e.total), nCell((e.monthly!=null&&e.monthly!=='')?e.monthly:e.amount)];
      const expMap=e=>[e.description||'', e.creditor||'', e.frequency||'', nCell(e.total), nCell(e.monthly), e.status||''];
      const ok=fillCuratedBlocks29(entries,'lebensunterhalt',[
        {items:L.income,blocks:LU_INCOME_BLOCKS,cols:['B','C','D','E','F'],map:incMap},
        {items:L.expenses,blocks:LU_EXPENSE_BLOCKS,cols:['I','J','K','L','M','N'],map:expMap}
      ]);
      if(ok)return true;
    }
  }catch(e){try{console.error('Lebensunterhalt-Fill fehlgeschlagen',e)}catch(_e){}}
  return injectSheet(entries,'lebensunterhalt','06 - Lebensunterhalt',luSheetXml);
};

/* ===== Fristen (03 - Fristen) - fallbezogen ins Stammdatenblatt (Nutzerwunsch: maßgebliche Ablage
   pro Fall, wie Genehmigungen/Vermögen/Lebensunterhalt). Fehlt das Blatt in der Vorlage, wird es
   automatisch angelegt; ist es vorhanden (später hand-kuratiertes Layout), werden dessen Stile
   übernommen. Quelle = state.caseData.fristen (aktueller Fall). ===== */
function frxData(){try{const f=state.caseData&&state.caseData.fristen;if(Array.isArray(f))return f;}catch(_e){}return [];}
window.__frxHasData=function(){try{return frxData().length>0;}catch(_e){return false;}};
const FRX_CAT={widerspruch:'Widerspruch / Rechtsmittel',antrag:'Antrag / Klage',anfangsbericht:'Anfangs-/Erstbericht',vermoegensverzeichnis:'Vermögensverzeichnis',jahresbericht:'Jahresbericht',rechnungslegung:'Rechnungslegung',verguetung:'Vergütung / Abrechnung',ueberpruefung:'Überprüfung / Verlängerung',genehmigung:'Betreuungsgerichtliche Genehmigung',behoerde:'Behörde / Sozialleistung',gesundheit:'Gesundheit / Reha / Pflege',steuer:'Steuer / Finanzamt',wiedervorlage:'Wiedervorlage / interne Prüfung',sonstige:'Sonstige Frist'};
const FRX_INT={'':'einmalig',weekly:'wöchentlich',biweekly:'14-tägig',monthly:'monatlich',quarterly:'vierteljährlich',halfyear:'halbjährlich',yearly:'jährlich'};
const FRX_ROUT={both:'Kalender + Aufgabe',calendar:'nur Kalender',todo:'nur Aufgabe',none:'nur Fristenliste'};
function frxDe(v){const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(v||''));return m?`${m[3]}.${m[2]}.${m[1]}`:String(v||'');}
function frxSheetXml(cur){
  // Stile aus einem ggf. vorhandenen Blatt übernehmen (Titel Z1, Kopfzeile Z3, Datenzeile Z4).
  const s=detectStyles(cur,{title:[1,'A'],head:[3,'A'],text:[4,'A']});
  const sm={title:s.title!=null?s.title:0,head:s.head!=null?s.head:0,text:s.text!=null?s.text:0};
  const tC=(ref,st,v)=>(v===''||v==null)?`<c r="${ref}" s="${st}"/>`:`<c r="${ref}" s="${st}" t="inlineStr"><is><t xml:space="preserve">${xe(v)}</t></is></c>`;
  const H=['Titel','Kategorie','Formular / Verfahren','Institution / Gegenüber','Bescheiddatum','Fällig am','Wiederholung','Eintrag in','Erinnerung vor Fristablauf (Tage)','Priorität','Status','Notiz'];
  const list=frxData().slice().sort((a,b)=>{const da=String(a.dueDate||''),db=String(b.dueDate||'');return da<db?-1:da>db?1:0;});
  let rows='';
  rows+=`<row r="1">${tC('A1',sm.title,'Fristen & Wiedervorlagen')}</row>`;
  rows+=`<row r="2">${tC('A2',sm.text,'Stand: '+new Date().toLocaleDateString('de-DE'))}</row>`;
  rows+=`<row r="3">${H.map((h,i)=>tC(String.fromCharCode(65+i)+'3',sm.head,h)).join('')}</row>`;
  let r=4;
  list.forEach(fr=>{
    const cells=[fr.title||FRX_CAT[fr.category]||'Frist',FRX_CAT[fr.category]||fr.category||'',fr.formName||'',fr.institution||'',frxDe(fr.baseDate),frxDe(fr.dueDate),FRX_INT[fr.interval||'']||'einmalig',FRX_ROUT[fr.routing||'both']||'Kalender + Aufgabe',String(Number(fr.remindDays)||0),fr.priority==='high'?'hoch':'normal',fr.status==='erledigt'?'erledigt':'offen',fr.note||''];
    rows+=`<row r="${r}">${cells.map((v,i)=>tC(String.fromCharCode(65+i)+r,sm.text,v)).join('')}</row>`;r++;
  });
  const cols='<cols><col min="1" max="1" width="30"/><col min="2" max="2" width="26"/><col min="3" max="4" width="24"/><col min="5" max="6" width="14"/><col min="7" max="8" width="18"/><col min="9" max="9" width="22"/><col min="10" max="11" width="12"/><col min="12" max="12" width="42"/></cols>';
  return wsWrap('A1:L'+Math.max(r-1,3),cols,rows);
}
// Fristen (#29 Ansatz B): in die kuratierte „03 - Fristen"-Struktur füllen (13 Spalten, Nr.+Status vorne –
// abweichend vom alten 12-Spalten-Injektor). Datumsspalten G/H als DE-Text. Dropdowns (x14) bleiben erhalten.
// Fällt bei fehlendem kuratierten Blatt (z.B. Lokal-Import alter Vorlage) auf das Alt-Verhalten zurück.
window.__frInjectSheet=function(entries){
  try{
    if(typeof window.__fillCuratedSheet==='function'){
      const list=frxData().slice().sort((a,b)=>{const da=String(a.dueDate||''),db=String(b.dueDate||'');return da<db?-1:da>db?1:0;});
      const rows=list.map((fr,i)=>[
        {v:i+1,n:true},                                              // A Nr.
        {v:fr.status==='erledigt'?'erledigt':'offen'},               // B Status
        {v:fr.title||FRX_CAT[fr.category]||'Frist'},                 // C Titel der Frist
        {v:FRX_CAT[fr.category]||fr.category||''},                   // D Kategorie
        {v:fr.formName||''},                                         // E Formular / Verfahren
        {v:fr.institution||''},                                      // F Institution / Gegenüber
        {v:frxDe(fr.baseDate)},                                      // G Auslöse-/Bescheiddatum
        {v:frxDe(fr.dueDate)},                                       // H Fällig am…
        {v:FRX_INT[fr.interval||'']||'einmalig'},                    // I Wiederholung
        {v:FRX_ROUT[fr.routing||'both']||'Kalender + Aufgabe'},      // J Eintragen in
        {v:String(Number(fr.remindDays)||0)},                       // K Erinnerung vor Fristablauf (Tage)
        {v:fr.priority==='high'?'hoch':'normal'},                    // L Priorität
        {v:fr.note||''}                                             // M Notiz
      ]);
      const stand='Stand: '+new Date().toLocaleDateString('de-DE');
      if(window.__fillCuratedSheet(entries,{matchKey:'fristen',headerLastRow:4,firstDataRow:5,rows,fixedCells:[{ref:'A2',v:stand}]}))return true;
    }
  }catch(e){try{console.error('Fristen-Fill fehlgeschlagen',e)}catch(_e){}}
  return injectSheet(entries,'fristen','03 - Fristen',frxSheetXml);
};

/* ===== Bedarfe & Wille (10 - Bedarfe & Wille) =====
   Lesbare Fachspalten plus vollständiger Datensatz in AJ. Die technische JSON-Spalte erhält
   verschachtelte SMART-/Entscheidungsdaten, Verknüpfungen und den Änderungsverlauf verlustfrei. */
function gdpData(){
  try{
    const value=state.caseData&&state.caseData.goalDecisionPlanning;
    if(value&&Array.isArray(value.records))return value;
  }catch(_e){}
  return {version:3,records:[],reportSelections:[],functionalProfile:{version:1,assessments:[],dailyLife:{},wishExpression:{},updatedAt:'',history:[]}};
}
window.__gdpHasData=function(){
  try{
    const data=gdpData();
    return data.records.length>0||(Array.isArray(data.reportSelections)&&data.reportSelections.length>0);
  }catch(_e){return false;}
};
const GDP_TYPE={wish:'Wunsch',goal:'Ziel',need:'Bedarf',measure:'Maßnahme',decision:'Entscheidung',review:'Prüfung'};
function gdpDe(value){
  const match=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(value||''));
  return match?`${match[3]}.${match[2]}.${match[1]}`:String(value||'');
}
function gdpCol(number){
  let out='';
  while(number){number--;out=String.fromCharCode(65+(number%26))+out;number=Math.floor(number/26);}
  return out;
}
function gdpJson(value){
  try{return JSON.stringify(value==null?null:value);}
  catch(_e){return '';}
}
function gdpExportRows(){
  const data=gdpData();
  const selected=new Set(Array.isArray(data.reportSelections)?data.reportSelections:[]);
  const rows=(data.records||[]).slice().sort((a,b)=>String(a.createdAt||'').localeCompare(String(b.createdAt||''))).map(record=>{
    const smart=record.smart||{},decision=record.decision||{};
    return [
      record.id||'',GDP_TYPE[record.type]||record.type||'',record.title||'',record.area||'',
      record.status||'',record.description||record.statement||'',record.priority||'',
      record.responsible||'',gdpDe(record.targetDate),gdpDe(record.reviewDate),record.source||'',
      record.progress==null?'':String(record.progress),record.favorite?'Ja':'Nein',
      selected.has(record.id)?'Ja':'Nein',smart.formulation||'',smart.specific||'',
      smart.measurable||'',smart.attractive||'',smart.realistic||'',smart.timeBound||'',
      decision.question||'',decision.will||'',decision.options||'',decision.support||'',
      decision.result||'',decision.reasoning||'',gdpDe(decision.decisionDate),
      gdpDe(record.createdAt),gdpDe(record.updatedAt),record.parentId||'',
      gdpJson(record.links||[]),gdpJson(record.linkedEntries||[]),gdpJson(record.history||[]),
      record.sourceReference||'',record.confidence==null?'':String(record.confidence),gdpJson(record)
    ];
  });
  if(data.functionalProfile&&typeof data.functionalProfile==='object'){
    const fpPayload={__kind:'functionalProfile',functionalProfile:data.functionalProfile};
    const values=Array(36).fill('');values[0]='__functional_profile__';values[1]='Profil';values[2]='Fähigkeiten & Alltag';values[5]='Strukturierte Einschätzungen, aktueller Alltag und Fähigkeit zur Wunschäußerung';values[13]='Nein';values[35]=gdpJson(fpPayload);
    rows.push(values);
  }
  return rows;
}
function gdpSheetXml(cur){
  /* Die kuratierte Vorlage fuehrt ihre FETTE Kopfzeile in Zeile 4 (Zeile 3 ist dort leer),
     eine bereits von uns geschriebene Mappe dagegen in Zeile 3 - deshalb erst A3, dann A4.
     Vorher holte der Bau den Kopfstil aus der leeren Zeile 3 und den Textstil aus Zeile 4:
     Die Datenzeilen wurden fett, die Ueberschrift blieb mager (Nutzerfund 30.08.2026).
     Datenzeilen erben bewusst keinen Stil - fett gehoert in die Tabellenkoepfe. */
  const styles=detectStyles(cur,{title:[1,'A'],kopf3:[3,'A'],kopf4:[4,'A']});
  const sm={
    title:styles.title!=null?styles.title:0,
    head:styles.kopf3!=null?styles.kopf3:(styles.kopf4!=null?styles.kopf4:0),
    text:0
  };
  const tC=(ref,style,value)=>(value===''||value==null)
    ?`<c r="${ref}" s="${style}"/>`
    :`<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xe(value)}</t></is></c>`;
  const headers=[
    'ID','Art','Titel','Lebensbereich','Status','Beschreibung','Priorität','Verantwortlich',
    'Zieldatum','Prüftermin / Wiedervorlage','Quelle','Fortschritt (%)','Favorit',
    'Für Berichte ausgewählt','SMART-Gesamtformulierung','SMART - Spezifisch',
    'SMART - Messbar','SMART - Attraktiv','SMART - Realistisch','SMART - Terminiert',
    'Entscheidungsfrage','Geäußerter Wille','Erörterte Optionen','Erforderliche Unterstützung',
    'Ergebnis','Begründung','Entscheidungsdatum','Erstellt am','Geändert am',
    'Übergeordneter Eintrag','Schnellzugriffe (JSON)','Verknüpfte Folgeeinträge (JSON)',
    'Änderungsverlauf (JSON)','Fundstelle / Beleg','Konfidenz','Technische Zusatzdaten (JSON)'
  ];
  const data=gdpData();
  const selected=new Set(Array.isArray(data.reportSelections)?data.reportSelections:[]);
  const records=(data.records||[]).slice().sort((a,b)=>String(a.createdAt||'').localeCompare(String(b.createdAt||'')));
  let rows=`<row r="1" ht="24" customHeight="1">${tC('A1',sm.title,'Bedarfe, Wille, Ziele und Entscheidungen')}</row>`;
  rows+=`<row r="2"></row>`;
  rows+=`<row r="3">${headers.map((header,index)=>tC(gdpCol(index+1)+'3',sm.head,header)).join('')}</row>`;
  let rowNumber=4;
  records.forEach(record=>{
    const smart=record.smart||{},decision=record.decision||{};
    const values=[
      record.id||'',GDP_TYPE[record.type]||record.type||'',record.title||'',record.area||'',
      record.status||'',record.description||record.statement||'',record.priority||'',
      record.responsible||'',gdpDe(record.targetDate),gdpDe(record.reviewDate),record.source||'',
      record.progress==null?'':String(record.progress),record.favorite?'Ja':'Nein',
      selected.has(record.id)?'Ja':'Nein',smart.formulation||'',smart.specific||'',
      smart.measurable||'',smart.attractive||'',smart.realistic||'',smart.timeBound||'',
      decision.question||'',decision.will||'',decision.options||'',decision.support||'',
      decision.result||'',decision.reasoning||'',gdpDe(decision.decisionDate),
      gdpDe(record.createdAt),gdpDe(record.updatedAt),record.parentId||'',
      gdpJson(record.links||[]),gdpJson(record.linkedEntries||[]),gdpJson(record.history||[]),
      record.sourceReference||'',record.confidence==null?'':String(record.confidence),gdpJson(record)
    ];
    rows+=`<row r="${rowNumber}">${values.map((value,index)=>tC(gdpCol(index+1)+rowNumber,sm.text,value)).join('')}</row>`;
    rowNumber++;
  });
  if(data.functionalProfile&&typeof data.functionalProfile==='object'){
    const fpPayload={__kind:'functionalProfile',functionalProfile:data.functionalProfile};
    const values=Array(headers.length).fill('');values[0]='__functional_profile__';values[1]='Profil';values[2]='Fähigkeiten & Alltag';values[5]='Strukturierte Einschätzungen, aktueller Alltag und Fähigkeit zur Wunschäußerung';values[13]='Nein';values[35]=gdpJson(fpPayload);
    rows+=`<row r="${rowNumber}">${values.map((value,index)=>tC(gdpCol(index+1)+rowNumber,sm.text,value)).join('')}</row>`;
    rowNumber++;
  }
  const widths=[
    [1,1,18],[2,2,15],[3,3,30],[4,5,22],[6,6,46],[7,8,18],[9,10,20],[11,11,26],
    [12,14,18],[15,20,30],[21,27,30],[28,30,20],[31,33,34],[34,34,24],[35,35,14],[36,36,60]
  ];
  const cols='<cols>'+widths.map(([min,max,width])=>`<col min="${min}" max="${max}" width="${width}" customWidth="1"/>`).join('')+'</cols>';
  return wsWrap('A1:AJ'+Math.max(rowNumber-1,3),cols,rows);
}
window.__gdpInjectSheet=function(entries){
  try{
    if(typeof window.__fillCuratedSheet==='function'){
      const rows=gdpExportRows().map(values=>values.map(value=>({v:value})));
      const stand='Stand: '+new Date().toLocaleDateString('de-DE');
      if(window.__fillCuratedSheet(entries,{matchKey:'bedarfe wille',headerLastRow:4,firstDataRow:5,rows,fixedCells:[{ref:'A2',v:stand}]}))return true;
    }
  }catch(e){try{console.error('Bedarfe-&-Wille-Fill fehlgeschlagen',e)}catch(_e){}}
  return injectSheet(entries,'bedarfe & wille','10 - Bedarfe & Wille',gdpSheetXml);
};
})();
