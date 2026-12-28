
/* ===== Version 0.45: zusätzliche Dateien vor und während des KI-Workflows ===== */
var aiPreflightSupplementalFilesV45=[];
var aiSupplementalProcessingV45=false;
var aiSessionRequestBusyV45=false;
var AI_SUPP_MAX_FILES_V45=12;
var AI_SUPP_MAX_FILE_BYTES_V45=25*1024*1024;
var AI_SUPP_MAX_TOTAL_BYTES_V45=50*1024*1024;
var AI_SUPP_TEXT_PER_FILE_V45=22000;
var AI_SUPP_TEXT_TOTAL_V45=65000;

function aiIdV45(){return 'af_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,8)}
function aiExtV45(name){const m=String(name||'').toLowerCase().match(/\.([^.]+)$/);return m?m[1]:''}
function aiHumanBytesV45(n){n=Number(n)||0;if(n<1024)return n+' B';if(n<1048576)return (n/1024).toFixed(n<10240?1:0)+' KB';return (n/1048576).toFixed(n<10485760?1:0)+' MB'}
function aiGuessMimeV45(file){const ext=aiExtV45(file?.name),map={pdf:'application/pdf',doc:'application/msword',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xls:'application/vnd.ms-excel',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',xlsm:'application/vnd.ms-excel.sheet.macroEnabled.12',ppt:'application/vnd.ms-powerpoint',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',odt:'application/vnd.oasis.opendocument.text',ods:'application/vnd.oasis.opendocument.spreadsheet',odp:'application/vnd.oasis.opendocument.presentation',rtf:'application/rtf',txt:'text/plain',md:'text/markdown',csv:'text/csv',json:'application/json',xml:'application/xml',html:'text/html',htm:'text/html',yaml:'application/yaml',yml:'application/yaml',eml:'message/rfc822',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',gif:'image/gif',webp:'image/webp',bmp:'image/bmp',tif:'image/tiff',tiff:'image/tiff',heic:'image/heic',heif:'image/heif',flac:'audio/flac',mp3:'audio/mpeg',mpeg:'audio/mpeg',mpga:'audio/mpeg',m4a:'audio/mp4',ogg:'audio/ogg',wav:'audio/wav',mp4:'video/mp4',webm:'audio/webm'};return file?.type||map[ext]||'application/octet-stream'}
function aiTrimTextV45(text,limit=AI_SUPP_TEXT_PER_FILE_V45){text=String(text||'').replace(/\u0000/g,'').replace(/[ \t]+\n/g,'\n').replace(/\n{4,}/g,'\n\n\n').trim();return {text:text.slice(0,limit),truncated:text.length>limit}}
function aiXmlToTextV45(xml){let s=String(xml||'');s=s.replace(/<w:tab[^>]*\/>/gi,'\t').replace(/<text:tab[^>]*\/>/gi,'\t').replace(/<a:br[^>]*\/>/gi,'\n').replace(/<w:br[^>]*\/>/gi,'\n').replace(/<text:line-break[^>]*\/>/gi,'\n').replace(/<\/(?:w:p|a:p|text:p|text:h|table:table-row|w:tr)>/gi,'\n').replace(/<\/(?:w:tc|table:table-cell)>/gi,'\t').replace(/<[^>]+>/g,' ');const ta=document.createElement('textarea');ta.innerHTML=s;return ta.value.replace(/[ \t]+/g,' ').replace(/ *\n */g,'\n').trim()}
async function aiExtractZipOfficeV45(file,buffer,ext){const zip=XLSX.open(buffer),names=Object.keys(zip.entries||{}),chunks=[];let targets=[];
  if(ext==='docx')targets=names.filter(n=>/^word\/(document|header\d+|footer\d+|footnotes|endnotes)\.xml$/i.test(n));
  else if(ext==='pptx')targets=names.filter(n=>/^ppt\/slides\/slide\d+\.xml$/i.test(n)).sort((a,b)=>(Number(a.match(/(\d+)/)?.[1])||0)-(Number(b.match(/(\d+)/)?.[1])||0));
  else if(['odt','ods','odp'].includes(ext))targets=names.filter(n=>n==='content.xml');
  for(const n of targets.slice(0,80)){const bytes=await zip.read(n);if(!bytes)continue;const text=aiXmlToTextV45(new TextDecoder('utf-8').decode(bytes));if(text)chunks.push((ext==='pptx'?`[Folie ${Number(n.match(/slide(\d+)/i)?.[1])||''}]\n`:'')+text)}
  return chunks.join('\n\n');
}
async function aiExtractWorkbookV45(file){const wb=await XLSX.workbook(file),chunks=[];for(const sh of (wb.sheets||[]).slice(0,10)){let rows=[];try{rows=await XLSX.sheet(wb,sh)}catch(e){continue}chunks.push(`[Tabellenblatt: ${sh.name}]`);for(const row of rows.slice(0,140)){const vals=(row||[]).slice(0,35).map(v=>String(v??'').replace(/[\r\n\t]+/g,' ').trim());if(vals.some(Boolean))chunks.push(vals.join('\t'))}}return chunks.join('\n')}
function aiPrintableTextV45(bytes){try{const text=new TextDecoder('utf-8',{fatal:false}).decode(bytes);if(!text.trim())return '';const sample=text.slice(0,5000),printable=[...sample].filter(ch=>ch==='\n'||ch==='\r'||ch==='\t'||ch.charCodeAt(0)>=32).length/Math.max(1,sample.length);return printable>.88?text:''}catch(e){return ''}}
function aiStripRtfV45(text){return String(text||'').replace(/\\par[d]?\b/g,'\n').replace(/\\'[0-9a-f]{2}/gi,' ').replace(/\\[a-z]+-?\d* ?/gi,'').replace(/[{}]/g,' ').replace(/\n{3,}/g,'\n\n')}
async function aiDataUrlV45(blob){return await fileToDataURL(blob)}
async function aiNormalizeImageV45(file,mime){if(['image/jpeg','image/png','image/gif','image/webp'].includes(mime))return {blob:file,mime};try{const bitmap=await createImageBitmap(file),canvas=document.createElement('canvas'),max=2400,scale=Math.min(1,max/Math.max(bitmap.width,bitmap.height));canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();const blob=await new Promise(r=>canvas.toBlob(r,'image/png',.92));if(blob)return {blob,mime:'image/png'}}catch(e){}return {blob:file,mime}}

function aiPdfDecodeStringV45(s){return String(s||'').replace(/\\([nrtbf()\\])/g,(m,c)=>({n:'\n',r:'\r',t:'\t',b:'\b',f:'\f','(':'(',')':')','\\':'\\'}[c]||c)).replace(/\\([0-7]{1,3})/g,(m,o)=>String.fromCharCode(parseInt(o,8))).replace(/\\\r?\n/g,'')}
function aiPdfTextOpsV45(text){const out=[];let m;const par=/\(((?:\\.|[^\\)])*)\)\s*(?:Tj|'|")/g;while((m=par.exec(text)))out.push(aiPdfDecodeStringV45(m[1]));const arr=/\[((?:.|\n|\r)*?)\]\s*TJ/g;while((m=arr.exec(text))){const bits=[];const inner=m[1],str=/\(((?:\\.|[^\\)])*)\)|<([0-9A-Fa-f\s]+)>/g;let x;while((x=str.exec(inner))){if(x[1]!=null)bits.push(aiPdfDecodeStringV45(x[1]));else if(x[2]){try{const hex=x[2].replace(/\s/g,'');let t='';for(let i=0;i+1<hex.length;i+=2)t+=String.fromCharCode(parseInt(hex.slice(i,i+2),16));bits.push(t)}catch(e){}}}if(bits.length)out.push(bits.join(''))}return out.join('\n')}
function aiAscii85DecodeV45(bytes){try{let s=new TextDecoder('latin1').decode(bytes).replace(/\s+/g,'').replace(/^<~/,'').replace(/~>$/,'');const out=[];let group=[];for(const ch of s){if(ch==='z'&&!group.length){out.push(0,0,0,0);continue}const code=ch.charCodeAt(0);if(code<33||code>117)continue;group.push(code-33);if(group.length===5){let n=0;for(const v of group)n=n*85+v;out.push((n>>>24)&255,(n>>>16)&255,(n>>>8)&255,n&255);group=[]}}if(group.length){const len=group.length;while(group.length<5)group.push(84);let n=0;for(const v of group)n=n*85+v;const tmp=[(n>>>24)&255,(n>>>16)&255,(n>>>8)&255,n&255];out.push(...tmp.slice(0,len-1))}return new Uint8Array(out)}catch(e){return null}}
async function aiInflatePdfV45(bytes){for(const format of ['deflate','deflate-raw'])try{const ds=new DecompressionStream(format);return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer())}catch(e){}return null}
async function aiExtractPdfTextV45(buffer){try{const bytes=new Uint8Array(buffer),latin=new TextDecoder('latin1').decode(bytes),chunks=[aiPdfTextOpsV45(latin)];const re=/stream\r?\n/g;let m,count=0;while((m=re.exec(latin))&&count<160){const start=m.index+m[0].length,end=latin.indexOf('endstream',start);if(end<0)break;const dict=latin.slice(Math.max(0,m.index-700),m.index),raw=bytes.slice(start,end-(latin[end-1]==='\r'?1:0));let decoded=raw;if(/\/ASCII85Decode/.test(dict)){const a85=aiAscii85DecodeV45(decoded);if(a85)decoded=a85}if(/\/FlateDecode/.test(dict)){const inf=await aiInflatePdfV45(decoded);if(inf)decoded=inf}const txt=new TextDecoder('latin1').decode(decoded);const part=aiPdfTextOpsV45(txt);if(part)chunks.push(part);re.lastIndex=end+9;count++}return chunks.join('\n').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,' ').replace(/[ \t]+/g,' ').replace(/\n{3,}/g,'\n\n').trim()}catch(e){return ''}}
async function aiProcessSupplementalFileV45(file){if(!file)throw new Error('Ungültige Datei.');if(file.size>AI_SUPP_MAX_FILE_BYTES_V45)throw new Error(`${file.name}: größer als ${aiHumanBytesV45(AI_SUPP_MAX_FILE_BYTES_V45)}.`);const ext=aiExtV45(file.name),originalMime=aiGuessMimeV45(file);let blob=file,mime=originalMime;if(originalMime.startsWith('image/')){const normalized=await aiNormalizeImageV45(file,originalMime);blob=normalized.blob;mime=normalized.mime}
  const buffer=await blob.arrayBuffer(),bytes=new Uint8Array(buffer);let text='',method='',warning='';
  try{
    if(mime==='application/pdf'){text=await aiExtractPdfTextV45(buffer);if(text)method='PDF-Text lokal extrahiert'}
    else if(['xlsx','xlsm'].includes(ext)){text=await aiExtractWorkbookV45(file);method='Tabelleninhalt lokal extrahiert'}
    else if(['docx','pptx','odt','ods','odp'].includes(ext)){text=await aiExtractZipOfficeV45(file,await file.arrayBuffer(),ext);method='Dokumenttext lokal extrahiert'}
    else if(['txt','md','csv','json','xml','html','htm','yaml','yml','ini','log','tex','eml'].includes(ext)||mime.startsWith('text/')){text=await file.text();method='Text lokal gelesen'}
    else if(ext==='rtf'){text=aiStripRtfV45(await file.text());method='RTF-Text lokal extrahiert'}
    else if(mime!=='application/pdf'&&!mime.startsWith('image/')&&!['doc','xls','ppt'].includes(ext)){text=aiPrintableTextV45(bytes);if(text)method='Lesbarer Text lokal erkannt'}
  }catch(e){warning='Lokale Textextraktion fehlgeschlagen'}
  const trimmed=aiTrimTextV45(text);text=trimmed.text;if(trimmed.truncated)warning=(warning?warning+'; ':'')+'Textauszug gekürzt';
  if(!text){if(mime==='application/pdf')method='PDF wird nativ an geeignete Anbieter übergeben';else if(mime.startsWith('image/'))method='Bild wird nativ an geeignete Modelle übergeben';else if(['doc','xls','ppt'].includes(ext))method='Legacy-Office-Datei wird nur bei nativer Anbieterunterstützung ausgewertet';else method='Originaldatei wird bei Anbieterunterstützung übergeben'}
  const dataUrl=await aiDataUrlV45(blob);return {id:aiIdV45(),name:file.name,size:file.size,mime,originalMime,ext,dataUrl,data:String(dataUrl).split(',')[1]||'',text,method,warning,truncated:trimmed.truncated,addedAt:new Date().toISOString()};
}
function aiSupplementalTextContextV45(files,maxTotal=AI_SUPP_TEXT_TOTAL_V45){files=files||[];let used=0,parts=[];for(const f of files){const meta=`DATEI: ${f.name} | Typ: ${f.mime} | Größe: ${aiHumanBytesV45(f.size)}`;let t=String(f.text||'');if(t){const left=Math.max(0,maxTotal-used);t=t.slice(0,left);used+=t.length;parts.push(`${meta}\nLOKAL EXTRAHIERTER INHALT:\n${t}`)}else parts.push(`${meta}\nKein lokaler Textauszug. Die Datei kann zusätzlich nativ übertragen worden sein.`);if(used>=maxTotal){parts.push('Weitere Textauszüge wurden wegen der Kontextbegrenzung nicht aufgenommen.');break}}return parts.join('\n\n---\n\n')}
function aiAppendAttachmentContextV45(prompt,files){if(!files?.length)return prompt;return `${prompt}\n\nZUSÄTZLICHE, VOM BETREUER BEREITGESTELLTE UNTERLAGEN:\nNutze diese Unterlagen ausschließlich als zusätzliche Informationsquelle. Erfinde keine Angaben und behandle Widersprüche als Rückfrage.\n${aiSupplementalTextContextV45(files)}`}
function aiSupplementalMetaV45(files){return (files||[]).map(f=>({name:f.name,size:f.size,mime:f.mime,method:f.method,warning:f.warning||'',textCharacters:(f.text||'').length,addedAt:f.addedAt}))}
function aiFileItemHTMLV45(f,removeFn){const state=f.warning?'warn':'ready',label=f.warning?'Mit Hinweis':'Bereit';return `<div class="ai-file-item"><div class="ai-file-main"><div class="ai-file-name" title="${escAttr(f.name)}">${escapeHTMLText(f.name)}</div><div class="ai-file-meta">${escapeHTMLText(aiHumanBytesV45(f.size)+' · '+(f.method||f.mime)+(f.warning?' · '+f.warning:''))}</div></div><span class="ai-file-state ${state}">${label}</span><button class="ai-file-remove" type="button" title="Entfernen" onclick="${removeFn}('${escAttr(f.id)}')">×</button></div>`}
function aiRenderPreflightFilesV45(){const el=document.getElementById('aiPreflightFileListV45');if(!el)return;el.innerHTML=aiPreflightSupplementalFilesV45.length?aiPreflightSupplementalFilesV45.map(f=>aiFileItemHTMLV45(f,'aiRemovePreflightFileV45')).join(''):'<div class="ai-file-empty">Noch keine zusätzlichen Unterlagen ausgewählt.</div>';const btn=document.getElementById('aiStartWorkflowV45');if(btn)btn.disabled=aiSupplementalProcessingV45}
function aiRemovePreflightFileV45(id){aiPreflightSupplementalFilesV45=aiPreflightSupplementalFilesV45.filter(f=>f.id!==id);aiRenderPreflightFilesV45()}
async function aiAddFilesToCollectionV45(fileList,target){const incoming=[...(fileList||[])];if(!incoming.length)return [];const existing=target||[],added=[];let total=existing.reduce((n,f)=>n+(f.size||0),0);for(const file of incoming){if(existing.length+added.length>=AI_SUPP_MAX_FILES_V45){toast(`Maximal ${AI_SUPP_MAX_FILES_V45} Zusatzdateien pro Workflow.`);break}if(existing.some(f=>f.name===file.name&&f.size===file.size)){continue}if(total+file.size>AI_SUPP_MAX_TOTAL_BYTES_V45){toast(`Gesamtgröße der Zusatzdateien darf ${aiHumanBytesV45(AI_SUPP_MAX_TOTAL_BYTES_V45)} nicht überschreiten.`);break}try{const processed=await aiProcessSupplementalFileV45(file);added.push(processed);total+=file.size}catch(e){toast(e.message)}}return added}
async function aiHandlePreflightFilesV45(files){if(aiSupplementalProcessingV45)return;aiSupplementalProcessingV45=true;aiRenderPreflightFilesV45();try{const added=await aiAddFilesToCollectionV45(files,aiPreflightSupplementalFilesV45);aiPreflightSupplementalFilesV45.push(...added)}finally{aiSupplementalProcessingV45=false;aiRenderPreflightFilesV45();const input=document.getElementById('aiPreflightInputV45');if(input)input.value=''}}
function aiDropPreflightV45(ev){ev.preventDefault();document.getElementById('aiPreflightDropV45')?.classList.remove('dragover');aiHandlePreflightFilesV45(ev.dataTransfer?.files)}
function aiRenderSessionFilesV45(){const el=document.getElementById('aiSessionFilesV45');if(!el)return;const files=aiInterviewSession?.supplementalFiles||[];el.innerHTML=files.length?`<span class="ai-session-file-label">Unterlagen (${files.length})</span>`+files.map(f=>`<span class="ai-session-file-chip" title="${escAttr(f.method||f.mime)}"><span>${escapeHTMLText(f.name)}</span><button type="button" title="Für weitere Anfragen entfernen" onclick="aiRemoveSessionFileV45('${escAttr(f.id)}')">×</button></span>`):''}
function aiRemoveSessionFileV45(id){const s=aiInterviewSession;if(!s)return;s.supplementalFiles=(s.supplementalFiles||[]).filter(f=>f.id!==id);aiRenderSessionFilesV45();aiAddActivity('Eine Zusatzdatei wurde für weitere KI-Anfragen entfernt.')}
async function aiHandleSessionFilesV45(files){const s=aiInterviewSession;if(!s||aiSupplementalProcessingV45||aiSessionRequestBusyV45)return;if(s.currentProposal){toast('Bitte zuerst den aktuellen Vorschlag übernehmen, ändern oder überspringen.');return}aiSupplementalProcessingV45=true;const b=document.getElementById('aiAddSessionFilesBtnV45');if(b){b.disabled=true}try{window.__workToast&&window.__workToast.start('ki-files',{title:'KI: Unterlagen',message:'Zusätzliche Unterlagen werden gelesen …',progress:.12});}catch(_e){}try{const added=await aiAddFilesToCollectionV45(files,s.supplementalFiles||[]);if(!added.length){try{window.__workToast&&window.__workToast.success('ki-files','Keine neuen Unterlagen übernommen.',{title:'KI: Unterlagen'});}catch(_e){}return}s.supplementalFiles=s.supplementalFiles||[];s.supplementalFiles.push(...added);s.attachmentsAddedDuringWorkflow=(s.attachmentsAddedDuringWorkflow||[]).concat(aiSupplementalMetaV45(added));aiRenderSessionFilesV45();aiAddActivity(`${added.length} zusätzliche Datei(en) eingelesen.`);aiAddMessage('system',`${added.length} zusätzliche Unterlage(n) wurden dem KI-Kontext hinzugefügt.`);try{window.__workToast&&window.__workToast.update('ki-files',{title:'KI: Unterlagen',message:'Unterlagen sind im KI-Kontext. Offene Felder werden geprüft …',progress:.72});}catch(_e){}if(s.initialResponse&&s.pending?.length&&s.index<s.pending.length)await aiReanalyzeRemainingV45(false);else{s.reanalysisRequested=true;aiAddActivity('Die neuen Unterlagen werden nach Abschluss der laufenden Analyse geprüft.')}try{window.__workToast&&window.__workToast.success('ki-files',`${added.length} Unterlage(n) eingelesen.`,{title:'KI: Unterlagen'});}catch(_e){}}catch(e){try{window.__workToast&&window.__workToast.error('ki-files','Zusätzliche Unterlagen konnten nicht gelesen werden: '+(e&&e.message?e.message:e),{title:'KI: Unterlagen'});}catch(_e){}throw e}finally{aiSupplementalProcessingV45=false;if(b){b.disabled=false;b.textContent='＋ Unterlagen hinzufügen'}const input=document.getElementById('aiSessionInputV45');if(input)input.value=''}}

function aiSchemaForPendingV45(items){const props={};for(const x of items){const f=x.field||x;let value=f.type==='checks'?{type:'array',items:{type:'string',enum:(f.options||[]).filter(Boolean)}}:{type:'string'};if(f.type==='select')value.enum=['',...(f.options||[]).filter(Boolean)];props[x.id||f.id]={type:'object',properties:{value,needs_input:{type:'boolean'},question:{type:'string'}},required:['value','needs_input','question'],additionalProperties:false}}return {type:'object',properties:{fields:{type:'object',properties:props,required:Object.keys(props),additionalProperties:false}},required:['fields'],additionalProperties:false}}
async function aiReanalyzeRemainingV45(silent=false){const s=aiInterviewSession;if(!s||aiSessionRequestBusyV45)return {resolved:0,pending:s?.pending?.length||0};const remaining=(s.pending||[]).slice(s.index);if(!remaining.length)return {resolved:0,pending:0};aiSessionRequestBusyV45=true;aiToggleInput(false,'Zusätzliche Unterlagen werden geprüft …');aiAddActivity(`${remaining.length} offene Angabe(n) werden anhand der zusätzlichen Unterlagen erneut geprüft.`,true);try{const prompt=`Du unterstützt einen rechtlichen Betreuer. Zusätzliche Unterlagen wurden nachgereicht. Prüfe ausschließlich die folgenden noch offenen Felder erneut.\n- Verwende nur sichere Angaben aus Fallkontext und Unterlagen.\n- Erfinde nichts.\n- Ist ein Wert sicher ableitbar, setze needs_input=false.\n- Andernfalls needs_input=true und genau eine konkrete Rückfrage.\n- Auswahlwerte exakt aus options; Mehrfachauswahl als Array; Datum YYYY-MM-DD; Zahlen nur numerisch.\n\nOFFENE FELDER:\n${JSON.stringify(remaining.map(x=>({id:x.id,label:x.field?.label,type:x.field?.type,options:(x.field?.options||[]).filter(Boolean)})))}\n\nFALLKONTEXT:\n${JSON.stringify(compactAIContext())}`;window.__aiModuleKey='formFill';const obj=await providerCall(prompt,aiSchemaForPendingV45(remaining),s.config,[],'analysis',s.supplementalFiles||[]),payload=obj?.fields||obj||{};let resolved=0,newPending=[];for(const x of remaining){const item=payload[x.id];if(item){const checked=normalizeAIFieldValue(x.field,item.value);if(checked.ok&&!item.needs_input){setReportValue(currentReport,x.id,checked.value,'ai',false,false);resolved++;s.resolvedCount++;s.initialResolved=s.initialResolved||[];s.initialResolved.push({id:x.id,label:x.field?.label||x.id,value:clone(checked.value),source:'Zusatzdatei'});continue}x.question=String(item.question||x.question)}newPending.push(x)}saveState();renderReport();s.pending=(s.pending||[]).slice(0,s.index).concat(newPending);aiAddActivity(`${resolved} weitere Feld(er) konnten aus den Zusatzunterlagen ergänzt werden.`);aiAddMessage('assistant',resolved?`Ich habe die neuen Unterlagen geprüft und konnte ${resolved} weitere Angabe(n) ergänzen.`:'Ich habe die neuen Unterlagen geprüft. Für die verbleibenden Angaben brauche ich weiterhin deine Rückmeldung.');if(!newPending.length){aiCompleteSession();return {resolved,pending:0}}if(!silent)askNextAIQuestion();return {resolved,pending:newPending.length}}catch(e){aiAddMessage('system',`Die Zusatzunterlagen konnten nicht erneut ausgewertet werden: ${e.message}`);aiAddActivity(`Prüfung der Zusatzunterlagen fehlgeschlagen: ${e.message}`);if(!silent)aiToggleInput(true);return {resolved:0,pending:remaining.length,error:e}}finally{aiSessionRequestBusyV45=false}}

/* Die Zusatzdateien werden providerübergreifend als lokaler Textkontext und – sofern unterstützt – nativ übergeben. */
var aiProviderCallBeforeV45=providerCall;
providerCall=async function(prompt,schema,c,files=[],phase='analysis',supplementalFiles){const moduleKey=window.__aiModuleKey;window.__aiModuleKey=null;const cfg=clone(c),supp=supplementalFiles||(aiInterviewSession?.supplementalFiles||[]);cfg._supplementalFilesV45=supp;
  // Per-Baustein-Datenmodus (Nutzerwunsch): 'original' -> Originaldateien nativ, 'text' -> nur Text/OCR.
  // Ohne Modulschlüssel (nicht verdrahtete Aufrufe) gilt das bisherige Verhalten (nativ nur bei 'analysis').
  let md=(c&&c.moduleFiles&&moduleKey)?c.moduleFiles[moduleKey]:null;
  // Ein-Schuss-Laufzeit-Override (Warn-/Wahl-Popup „diesmal doch Originale") hat Vorrang, dann verbraucht.
  const once=window.__aiOriginalsOnce;window.__aiOriginalsOnce=null;
  if(moduleKey&&once!=null)md=once?'original':'text';
  cfg._supplementalNativeV45=md?(md==='original'):(phase==='analysis');
  if(moduleKey==='formFill'&&md)cfg.sendOriginalExcel=(md==='original')&&cfg.sendOriginalExcel;
  return await aiProviderCallBeforeV45(aiAppendAttachmentContextV45(prompt,supp),schema,cfg,files,phase)};

function aiOpenAINativeFileV45(f){return !!f?.dataUrl}
// Per-Baustein-Datenmodus live speichern (Nutzerwunsch: je KI-Baustein Original vs. Text/OCR).
window.__aiSetModuleData=function(key,val){const c=ensureAIConfig();c.moduleFiles=c.moduleFiles||{};c.moduleFiles[key]=(val==='original')?'original':'text';saveState();};
function aiModuleWantsOriginalV45(key){
  // Ein-Schuss-Laufzeit-Override (Nutzerwunsch „diesmal doch Originale") hat Vorrang vor der Einstellung.
  if(window.__aiOriginalsOnce===true)return true;
  if(window.__aiOriginalsOnce===false)return false;
  try{const c=ensureAIConfig();return !!(c&&c.moduleFiles&&c.moduleFiles[key]==='original')}catch(_e){return false}
}
// Promise-basierter Bestätigungsdialog (eigenes Overlay, stört offene Modals nicht). message = sichere HTML-Zeichenkette.
function aiAskOriginalsDialog({title,message,confirmLabel,cancelLabel,tone}){
  return new Promise(resolve=>{
    const ov=document.createElement('div');
    ov.setAttribute('data-ai-originals-dialog','1');
    ov.style.cssText='position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;background:rgba(15,23,42,.5);padding:20px';
    const accent=tone==='warn'?'#b45309':'#2f6fb0';
    ov.innerHTML=`<div role="dialog" aria-modal="true" style="background:#fff;border-radius:14px;max-width:460px;width:100%;box-shadow:0 24px 70px rgba(0,0,0,.4);overflow:hidden">
      <div style="padding:18px 22px 4px"><div style="font-size:16px;font-weight:700;color:${accent};margin-bottom:9px">${escapeHTMLText(title)}</div>
      <div style="font-size:13px;color:#334155;line-height:1.55">${message}</div></div>
      <div style="display:flex;gap:8px;justify-content:flex-end;padding:16px 22px 18px;flex-wrap:wrap">
        <button data-x="0" style="cursor:pointer;border:1px solid #cbd5e1;background:#f1f5f9;color:#1e293b;border-radius:8px;padding:9px 14px;font-size:13px;font-weight:600">${escapeHTMLText(cancelLabel)}</button>
        <button data-x="1" style="cursor:pointer;border:1px solid ${accent};background:${accent};color:#fff;border-radius:8px;padding:9px 14px;font-size:13px;font-weight:700">${escapeHTMLText(confirmLabel)}</button>
      </div></div>`;
    document.body.appendChild(ov);
    const done=v=>{try{ov.remove()}catch(_e){}resolve(v)};
    ov.querySelector('[data-x="0"]').onclick=()=>done(false);
    ov.querySelector('[data-x="1"]').onclick=()=>done(true);
    ov.addEventListener('click',e=>{if(e.target===ov)done(false)});
    ov.querySelector('[data-x="1"]').focus();
  });
}
// Laufzeit-Entscheidung: für DIESEN Durchlauf Originaldateien mitsenden? Setzt window.__aiOriginalsOnce
// (true/false) als Ein-Schuss-Override, das der v45-Wrapper + aiModuleWantsOriginalV45 auswerten.
// - Baustein steht auf „Originaldatei" ohne Erzwingung -> direkt Originale, keine Rückfrage.
// - Massen-Upload erzwingt eigentlich Text, aber „Originaldatei" gewählt -> Warn-Popup mit Wahl.
// - Baustein steht auf „Nur Text" + großer Baustein -> optionales Angebot, diesmal Originale mitzusenden.
// remember=true: pro Sitzung nur einmal fragen (für häufig ausgelöste Bausteine wie Posteingang/Chat).
async function aiRunOriginalsChoice(moduleKey,{forcedText=false,moduleLabel='',bigBlock=false,remember=false}={}){
  window.__aiOriginalsOnce=null;
  window.__aiOriginalsSession=window.__aiOriginalsSession||{};
  let mode='text';try{const c=ensureAIConfig();mode=(c.moduleFiles&&c.moduleFiles[moduleKey])||'text';}catch(_e){}
  const label=escapeHTMLText(moduleLabel||moduleKey);
  if(mode==='original'&&forcedText){
    const yes=await aiAskOriginalsDialog({tone:'warn',title:'Großer Sammel-Upload – Originale wirklich mitsenden?',
      message:`Für „${label}" ist <b>Originaldatei</b> eingestellt. Weil dieser Upload sehr groß ist und in mehreren Blöcken analysiert wird, würde dabei <b>je Block erneut übertragen</b> – das kann <b>sehr groß und teuer</b> werden.<br><br>Nur die lokal erkannten Textauszüge senden oder die Originale trotzdem mitschicken?`,
      cancelLabel:'Nur Text senden (empfohlen)',confirmLabel:'Originale trotzdem senden'});
    window.__aiOriginalsOnce=!!yes;return !!yes;
  }
  if(mode==='original'){window.__aiOriginalsOnce=true;return true;}
  if(!bigBlock){window.__aiOriginalsOnce=false;return false;}
  if(remember&&window.__aiOriginalsSession[moduleKey]!=null){window.__aiOriginalsOnce=window.__aiOriginalsSession[moduleKey];return window.__aiOriginalsOnce;}
  const yes=await aiAskOriginalsDialog({title:'Nur Text – oder diesmal mit Originaldateien?',
    message:`„${label}" sendet standardmäßig <b>nur den lokal erkannten Text (OCR)</b>. Für diesen Durchlauf zusätzlich die <b>Originaldateien (PDF/Bild)</b> mitsenden? Das kann die Erkennung verbessern, überträgt die Dokumente aber an den KI-Anbieter.<br><br><span style="color:#64748b;font-size:12px">Dauerhaft festlegen: Einstellungen → KI-Direktverbindung.</span>`,
    cancelLabel:'Nur Text (Standard)',confirmLabel:'Diesmal mit Originalen'});
  window.__aiOriginalsOnce=!!yes;
  if(remember)window.__aiOriginalsSession[moduleKey]=!!yes;
  return !!yes;
}
// Baut aus Originaldateien native Zusatzanhänge – aber nur, wenn der jeweilige Baustein auf
// „Originaldatei" steht. Sonst leer (dann geht wie bisher nur der lokal extrahierte OCR-Text mit).
// files darf Datei, Datei-Array oder (async) Getter-Funktion(en) sein; zu große Dateien werden
// still übersprungen statt den ganzen Aufruf scheitern zu lassen.
async function aiModuleOriginalsV45(key,files){if(!aiModuleWantsOriginalV45(key))return [];const arr=(Array.isArray(files)?files:[files]).filter(Boolean),out=[];for(const f of arr){try{const file=(typeof f==='function')?await f():f;if(file)out.push(await aiProcessSupplementalFileV45(file))}catch(e){console.warn('Originaldatei übersprungen:',e&&(e.message||e))}}return out}
callOpenAI=async function(prompt,schema,cfg,files){const supp=cfg._supplementalFilesV45||[],o=cfg._requestOptions||{};async function send(native){const content=[{type:'input_text',text:prompt}];if(cfg.sendOriginalExcel)for(const f of files||[])if(f)content.unshift({type:'input_file',filename:f.name,file_data:f.dataUrl});if(native)for(const f of supp){if(!f?.dataUrl)continue;if(f.mime?.startsWith('image/'))content.unshift({type:'input_image',image_url:f.dataUrl,detail:'auto'});else if(aiOpenAINativeFileV45(f))content.unshift({type:'input_file',filename:f.name,file_data:f.dataUrl})}const body={model:cfg.openai.model,input:[{role:'user',content}],max_output_tokens:o.maxOutput,text:{format:{type:'json_schema',name:'betreuungsformular',strict:true,schema}}};if(/^(gpt-5|o[1-9])/i.test(cfg.openai.model||''))body.reasoning={effort:o.reasoning||'low'};const r=await window.__aiFetch(cfg.openai.endpoint||'https://api.openai.com/v1/responses',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${cfg.openai.apiKey}`},body:JSON.stringify(body)});if(!r.ok)throw new Error(`OpenAI ${r.status}: ${(await r.text()).slice(0,700)}`);return parseJSONAnswer(openAIOutputText(await r.json()))}try{return await send(cfg._supplementalNativeV45&&supp.length)}catch(e){if(cfg._supplementalNativeV45&&supp.length){console.warn('OpenAI-Dateiübertragung fehlgeschlagen; Wiederholung mit Textauszügen.',e);return await send(false)}throw e}};

callAnthropic=async function(prompt,schema,cfg){const supp=cfg._supplementalFilesV45||[],o=cfg._requestOptions||{};async function send(native){const content=[];if(native)for(const f of supp){if(f.mime==='application/pdf')content.push({type:'document',source:{type:'base64',media_type:'application/pdf',data:f.data},title:f.name});else if(['image/jpeg','image/png','image/gif','image/webp'].includes(f.mime))content.push({type:'image',source:{type:'base64',media_type:f.mime,data:f.data}})}content.push({type:'text',text:prompt});const body={model:cfg.anthropic.model,max_tokens:o.maxOutput||3000,messages:[{role:'user',content}],tools:[{name:'submit_form_fields',description:'Gibt ausschließlich die ausgefüllten Formularfelder als strukturiertes JSON zurück.',input_schema:schema}],tool_choice:{type:'tool',name:'submit_form_fields'}};if(cfg._webSearch){body.tools=[{type:'web_search_20250305',name:'web_search',max_uses:5}];body.tool_choice={type:'auto'};}const r=await window.__aiFetch(cfg.anthropic.endpoint||'https://api.anthropic.com/v1/messages',{method:'POST',headers:{'Content-Type':'application/json','x-api-key':cfg.anthropic.apiKey,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'},body:JSON.stringify(body)});if(!r.ok)throw new Error(`Anthropic ${r.status}: ${(await r.text()).slice(0,700)}`);const d=await r.json();if(cfg._webSearch){try{window.__aiRecordUsage&&window.__aiRecordUsage('anthropic',(d.usage&&(d.usage.input_tokens+d.usage.output_tokens))||0);}catch(_e){}var _at=(d.content||[]).filter(x=>x.type==='text').map(x=>x.text).join('').trim();try{var _ac=window.__aiFormatCitations(window.__aiAnthropicCitations(d));if(_ac)_at+=_ac;}catch(_e){}return {reply:_at};}const tool=(d.content||[]).find(x=>x.type==='tool_use'&&x.name==='submit_form_fields');if(tool?.input)return tool.input;return parseJSONAnswer((d.content||[]).filter(x=>x.type==='text').map(x=>x.text).join(''))}try{return await send(cfg._supplementalNativeV45&&supp.length)}catch(e){if(cfg._supplementalNativeV45&&supp.length){console.warn('Anthropic-Dateiübertragung fehlgeschlagen; Wiederholung mit Textauszügen.',e);return await send(false)}throw e}};

geminiRequest=async function(prompt,schema,cfg,files,withFiles){const supp=cfg._supplementalFilesV45||[],parts=[{text:prompt}];if(withFiles&&cfg.sendOriginalExcel)for(const f of files||[])if(f)parts.unshift({inlineData:{mimeType:f.mime,data:f.data}});if(withFiles&&cfg._supplementalNativeV45)for(const f of supp){if(!f?.data)continue;if(f.mime==='application/pdf'||f.mime?.startsWith('image/')||f.mime?.startsWith('audio/')||f.mime?.startsWith('video/'))parts.unshift({inlineData:{mimeType:f.mime,data:f.data}})}const url=`${(cfg.gemini.endpoint||'https://generativelanguage.googleapis.com/v1beta/models').replace(/\/$/,'')}/${encodeURIComponent(cfg.gemini.model)}:generateContent?key=${encodeURIComponent(cfg.gemini.apiKey)}`,o=cfg._requestOptions||{};const r=await window.__aiFetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(cfg._webSearch?{contents:[{role:'user',parts}],tools:[{google_search:{}}],generationConfig:{maxOutputTokens:o.maxOutput||3000}}:{contents:[{role:'user',parts}],generationConfig:{maxOutputTokens:o.maxOutput||3000,responseMimeType:'application/json',responseJsonSchema:schema}})});if(!r.ok)throw new Error(`Gemini ${r.status}: ${(await r.text()).slice(0,700)}`);const d=await r.json(),text=(d.candidates?.[0]?.content?.parts||[]).map(x=>x.text||'').join('');if(cfg._webSearch){try{window.__aiRecordUsage&&window.__aiRecordUsage('gemini',(d.usageMetadata&&d.usageMetadata.totalTokenCount)||0);}catch(_e){}var _gt=String(text).trim();try{var _gc=window.__aiFormatCitations(window.__aiGeminiCitations(d));if(_gc)_gt+=_gc;}catch(_e){}return {reply:_gt};}return parseJSONAnswer(text)};
callGemini=async function(prompt,schema,cfg,files){try{return await geminiRequest(prompt,schema,cfg,files,true)}catch(e){if((cfg.sendOriginalExcel&&(files||[]).some(Boolean))||(cfg._supplementalNativeV45&&(cfg._supplementalFilesV45||[]).length)){console.warn('Gemini-Dateiübertragung fehlgeschlagen; Wiederholung mit Textauszügen.',e);const cfg2=clone(cfg);cfg2.sendOriginalExcel=false;cfg2._supplementalNativeV45=false;return await geminiRequest(prompt+'\n\nHinweis: Nicht alle Originaldateien konnten nativ verarbeitet werden. Verwende die lokal extrahierten Inhalte.',schema,cfg2,[],false)}throw e}};

callOllama=async function(prompt,schema,cfg){const url=`${(cfg.ollama.endpoint||'http://localhost:11434').replace(/\/$/,'')}/api/chat`,headers={'Content-Type':'application/json'};if(cfg.ollama.apiKey)headers.Authorization=`Bearer ${cfg.ollama.apiKey}`;const supp=cfg._supplementalFilesV45||[],images=cfg._supplementalNativeV45?supp.filter(f=>f.mime?.startsWith('image/')&&f.data).map(f=>f.data):[],o=cfg._requestOptions||{};async function send(withImages){const msg={role:'user',content:prompt};if(withImages&&images.length)msg.images=images;const body={model:cfg.ollama.model,messages:[msg],stream:false,format:schema,options:{temperature:0.1,num_predict:o.maxOutput||3000}};const r=await window.__aiFetch(url,{method:'POST',headers,body:JSON.stringify(body)});if(!r.ok)throw new Error(`Ollama ${r.status}: ${(await r.text()).slice(0,700)}`);const d=await r.json();return parseJSONAnswer(d.message?.content||d.response||'')}try{return await send(!!images.length)}catch(e){if(images.length){console.warn('Ollama-Bildübertragung fehlgeschlagen; Wiederholung ohne Bilder.',e);return await send(false)}throw e}};

prepareDirectAI=function(){const c=ensureAIConfig(),p=c.provider;if(!aiProviderKeyConfigured(p)){showAISettings();toast('Bitte zunächst den Zugang konfigurieren.');return}const qs=openQuestions();if(!qs.length){toast('Für dieses Formular sind derzeit keine offenen KI-Felder vorhanden.');return}aiPreflightSupplementalFilesV45=[];const master=window.__wbVorhanden('master'),address=window.__wbVorhanden('address'),sendFiles=c.sendOriginalExcel&&['openai','gemini'].includes(p);document.getElementById('modalTitle').textContent='Formular direkt mit KI vervollständigen';document.getElementById('modalBody').innerHTML=`<p>Der generierte Prompt wird an <strong>${escapeHTMLText(providerLabel(p))}</strong> gesendet. Anschließend führt dich der KI-Arbeitsdialog durch noch offene Angaben.</p><ul class="ai-transfer-list"><li>${qs.length} offene Formularangabe(n)</li><li>Aktuelle Falldaten und vorhandene Formulareingaben</li><li>Falldokumentation im Berichtszeitraum</li><li>Interne KI-Stichpunkte und bevorzugter Vorbericht</li><li>${sendFiles?(master||address?'Originale Excel-Dateien werden mitgesendet.':'Originaldateien sind nicht mehr im Browser verfügbar; es werden die extrahierten Inhalte gesendet.'):'Die lokal extrahierten Inhalte der Excel-Dateien werden gesendet.'}</li></ul><div id="aiPreflightDropV45" class="ai-attachment-box" ondragover="event.preventDefault();this.classList.add('dragover')" ondragleave="this.classList.remove('dragover')" ondrop="aiDropPreflightV45(event)"><div class="ai-attachment-head"><div><div class="ai-attachment-title">Zusätzliche Unterlagen (optional)</div><div class="ai-attachment-note">Office-Dokumente, PDF, Bilder, Textdateien und weitere Formate. Dateien hier ablegen oder auswählen. Moderne Office-Dateien werden zusätzlich lokal in Text umgewandelt. Maximal ${AI_SUPP_MAX_FILES_V45} Dateien und insgesamt ${aiHumanBytesV45(AI_SUPP_MAX_TOTAL_BYTES_V45)}.</div></div><button type="button" class="btn light" onclick="document.getElementById('aiPreflightInputV45').click()">Dateien auswählen</button></div><input id="aiPreflightInputV45" type="file" multiple hidden onchange="aiHandlePreflightFilesV45(this.files)"><div id="aiPreflightFileListV45" class="ai-file-list"><div class="ai-file-empty">Noch keine zusätzlichen Unterlagen ausgewählt.</div></div></div><div class="ai-security-warning">Dabei können besonders schützenswerte Betreuungs-, Gesundheits-, Vermögens- oder Sozialdaten an den ausgewählten Anbieter übertragen werden.</div><div class="button-row"><button id="aiStartWorkflowV45" class="btn" onclick="runDirectAI()">KI-Arbeitsdialog starten</button><button class="btn secondary" onclick="closeModal()">Abbrechen</button></div>`;document.getElementById('modal').classList.remove('hidden')};

aiWorkbenchHTML=function(){return `<div class="ai-workbench"><div class="ai-workbench-head"><div class="ai-workbench-title">KI-Arbeitsdialog</div><div class="ai-workbench-head-actions"><div id="aiWorkCounter" class="ai-workbench-counter">Vorbereitung</div></div></div><input id="aiSessionInputV45" type="file" multiple hidden onchange="aiHandleSessionFilesV45(this.files)"><div><div class="ai-progress-track"><div id="aiWorkProgress" class="ai-progress-bar"></div></div><div class="ai-stage-row" style="margin-top:8px"><span class="ai-stage-chip active" data-stage="1">Analyse</span><span class="ai-stage-chip" data-stage="2">Formulierung</span><span class="ai-stage-chip" data-stage="3">Prüfung</span><span class="ai-stage-chip" data-stage="4">Interview</span><span class="ai-stage-chip" data-stage="5">Abschluss</span></div></div><div id="aiSessionFilesV45" class="ai-session-files"></div><div class="ai-workbench-main"><section class="ai-activity"><div class="ai-panel-title">Aktueller Arbeitsstand</div><div id="aiActivityLog" class="ai-activity-log"></div></section><section class="ai-chat"><div class="ai-panel-title">Gespräch und Rückfragen</div><div id="aiChatLog" class="ai-chat-log"></div><div id="aiChatControls" class="ai-chat-controls" aria-disabled="true"><textarea id="aiChatInput" placeholder="Die KI bereitet die Rückfragen vor …" disabled></textarea><div class="ai-chat-button-stack"><button id="aiChatSend" class="btn" onclick="submitAIInterviewAnswer()" disabled>Antwort senden</button><button id="aiChatSkip" class="btn secondary" onclick="skipAIQuestion()" disabled>Frage überspringen</button><button id="aiAddSessionFilesBtnV45" class="btn light" type="button" onclick="document.getElementById('aiSessionInputV45').click()">＋ Unterlagen hinzufügen</button></div></div></section></div><div class="button-row"><button class="btn secondary" onclick="closeModal()">Fenster schließen</button><button id="aiExportBtn" class="btn light hidden" onclick="downloadAIWorkflowPackage()">JSON &amp; Protokoll sichern</button><button id="aiFinishBtn" class="btn hidden" onclick="finishAIInterview()">Zum Formular</button></div></div>`};

runDirectAI=async function(){if(aiSupplementalProcessingV45){toast('Bitte warte, bis alle Zusatzdateien eingelesen wurden.');return}const c=ensureAIConfig(),p=c.provider,files=[await window.__wbPayload('master'),await window.__wbPayload('address')].filter(Boolean),supplemental=aiPreflightSupplementalFilesV45.slice(),prompt=directPrompt(),schema=directAIOutputSchema(),def=REPORTS.find(r=>r.id===currentReport),started=new Date();aiInterviewSession={config:clone(c),provider:p,reportId:currentReport,reportName:def?.title||currentReport,caseName:fullName(),startedAt:started.toISOString(),completedAt:null,performanceMode:c.performanceMode||'balanced',analysisModel:resolveAIModelForPhase(c,'analysis'),interviewModel:resolveAIModelForPhase(c,'interview'),pending:[],index:0,resolvedCount:0,skipped:0,currentProposal:null,answerHistory:[],skippedFields:[],activityLog:[],chatLog:[],initialResponse:null,initialResolved:[],unknownKeys:[],supplementalFiles:supplemental,attachmentsAtStart:aiSupplementalMetaV45(supplemental),attachmentsAddedDuringWorkflow:[],reanalysisRequested:false};setAIStatus(p,'busy');try{window.__workToast&&window.__workToast.start('ki-workflow',{title:'KI arbeitet',message:'Formular wird analysiert …',progress:.03});}catch(_e){}document.getElementById('modalBody').innerHTML=aiWorkbenchHTML();aiRenderSessionFilesV45();aiSetStage(1,6,'Formular wird analysiert');aiAddActivity(`${openQuestions().length} offene Felder erkannt.`);if(supplemental.length)aiAddActivity(`${supplemental.length} zusätzliche Unterlage(n) werden in die Analyse einbezogen.`);aiAddActivity('Stammdaten und vorhandene Formulareingaben werden zugeordnet.',true);aiAddMessage('system','Die KI arbeitet jetzt am Dokument. Weitere Unterlagen können auch während des Interviews ergänzt werden.');try{aiSetStage(1,18,'Kontext wird geprüft');await aiRunOriginalsChoice('formFill',{bigBlock:true,moduleLabel:'Formular-Analyse & Dokumentausfüllung'});window.__aiModuleKey='formFill';const obj=await providerCall(prompt,schema,c,files,'analysis',supplemental),s=aiInterviewSession;s.initialResponse=clone(obj);aiSetStage(2,48,'Formulierungen werden übernommen');aiAddActivity('KI-Antwort empfangen. Formulierungen werden validiert.');const parsed=parseInitialAIResult(obj),count=applyResolvedItems(parsed.resolved);s.initialResolved=parsed.resolved.map(x=>({id:x.id,label:x.field?.label||x.id,value:clone(x.value)}));s.unknownKeys=[...parsed.unknown];s.pending=parsed.pending;s.resolvedCount=count;aiAddActivity(`${count} Feld(er) konnten ohne Rückfrage fachlich formuliert werden.`);if(parsed.unknown.length)aiAddActivity(`${parsed.unknown.length} Antwortschlüssel konnten nicht zugeordnet werden.`);aiSetStage(3,66,'Offene Angaben werden ermittelt');aiAddActivity('Pflicht- und Kontextangaben werden auf verbleibende Lücken geprüft.');if(s.reanalysisRequested&&s.pending.length)await aiReanalyzeRemainingV45(true);if(!s.pending.length||s.index>=s.pending.length){aiCompleteSession();return}aiSetStage(4,72,`${s.pending.length-s.index} Rückfrage(n) offen`);aiAddActivity('Das Abschlussinterview wird vorbereitet.');aiAddMessage('assistant',`Ich konnte ${s.resolvedCount} Feld(er) bereits ausfüllen. Für ${s.pending.length-s.index} weitere Angabe(n) brauche ich noch deine Unterstützung. Du kannst gern knapp oder salopp antworten; ich formuliere daraus anschließend eine fachlich geeignete Eintragung.`);askNextAIQuestion()}catch(e){console.error(e);setAIStatus(p,'error');aiSetStage(1,0,'Fehler');try{window.__workToast&&window.__workToast.error('ki-workflow','KI-Direktanfrage fehlgeschlagen: '+String(e&&e.message||e).slice(0,300),{title:'KI arbeitet'});}catch(_e){}aiAddActivity(e.message);aiAddMessage('system',`Fehler: ${e.message}`);toast('KI-Direktanfrage fehlgeschlagen.',{type:'error'})}};

var aiCompleteSessionBeforeV45=aiCompleteSession;
aiCompleteSession=function(){aiCompleteSessionBeforeV45();try{const s=aiInterviewSession;window.__workToast&&window.__workToast.success('ki-workflow',`${s&&s.resolvedCount?s.resolvedCount:0} KI-Angabe(n) ergänzt.`,{title:'KI arbeitet'});}catch(_e){}const b=document.getElementById('aiAddSessionFilesBtnV45');if(b)b.disabled=true};
var aiWorkflowExportDataBeforeV45=aiWorkflowExportData;
aiWorkflowExportData=function(){const d=aiWorkflowExportDataBeforeV45();const s=aiInterviewSession;d.attachments={atStart:s?.attachmentsAtStart||[],addedDuringWorkflow:s?.attachmentsAddedDuringWorkflow||[],activeAtEnd:aiSupplementalMetaV45(s?.supplementalFiles||[])};d.summary=d.summary||{};d.summary.supplementalFiles=(s?.supplementalFiles||[]).length;return d};
var aiWorkflowProtocolTextBeforeV45=aiWorkflowProtocolText;
aiWorkflowProtocolText=function(){const base=aiWorkflowProtocolTextBeforeV45(),s=aiInterviewSession,files=aiSupplementalMetaV45(s?.supplementalFiles||[]);return base+'\n\nZUSÄTZLICHE UNTERLAGEN\n'+(files.length?files.map(f=>`- ${f.name} (${aiHumanBytesV45(f.size)}, ${f.method}${f.warning?', '+f.warning:''})`).join('\n'):'Keine.')};

/* Freie KI-Fallbesprechung: dokumentunabhängiger Chat über den aktuellen Fall, erreichbar über die
   Seitenleiste. Nutzt dieselbe Provider-Infrastruktur (providerCall) wie das Formular-Interview,
   aber mit einem einfachen {reply}-Schema statt Formularfeldern, damit ein freies Gespräch statt
   einer starren Feldextraktion entsteht. */
let caseChatSession=null;
/* ===== Chat-Verlaufsspeicher (Nutzerwunsch 2026-07-17): vergangene Besprechungen des Falls (und
   archivierte Dokument-Interviews, Dokument+Fall) als Liste links – wie in üblichen Chat-Systemen.
   Speicherung: online im geteilten Server-JSON-Speicher (/api/office-json/ai_chats), lokal in der
   Büroorga-JSON (bueroLocal.aiChats, wandert mit deren Export/Import). Eintrag:
   {id,kind:'fall'|'dokument',caseLabel,reportId,reportTitle,title,updatedAt,messages} –
   messages inkl. Aktions-Karten samt applied/dismissed-Stand. */
let caseChatStoreCache=null;
function caseChatOnline(){return window.__appMode==='online';}
async function caseChatStoreLoad(){
  if(caseChatOnline()){
    try{const r=await fetch('/api/office-json/ai_chats',{credentials:'same-origin'});if(r.ok){const d=await r.json();caseChatStoreCache=Array.isArray(d.data&&d.data.chats)?d.data.chats:[];return caseChatStoreCache;}}catch(_e){}
    return caseChatStoreCache||[];
  }
  window.bueroLocal=window.bueroLocal||{};
  window.bueroLocal.aiChats=Array.isArray(window.bueroLocal.aiChats)?window.bueroLocal.aiChats:[];
  caseChatStoreCache=window.bueroLocal.aiChats;
  return caseChatStoreCache;
}
async function caseChatStoreSave(list){
  caseChatStoreCache=list;
  if(caseChatOnline()){
    try{await fetch('/api/office-json/ai_chats',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:{chats:list}})});}catch(_e){}
    return;
  }
  window.bueroLocal=window.bueroLocal||{};window.bueroLocal.aiChats=list;
  try{window.saveBueroLocal()}catch(_e){}
}
function caseChatTitleFrom(messages){const m=(messages||[]).find(x=>x&&x.role==='user');const t=String(m&&m.content||'').replace(/\s+/g,' ').trim();return t?t.slice(0,60):'Neue Besprechung';}
async function caseChatPersistCurrent(){
  const s=caseChatSession;if(!s||!s.messages||!s.messages.length)return;
  const list=(await caseChatStoreLoad()).slice();
  if(!s.chatId)s.chatId='chat-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7);
  const label=(typeof fullName==='function'?fullName():'')||'';
  const entry={id:s.chatId,kind:s.chatKind||'fall',caseLabel:s.chatCaseLabel||label,reportId:s.chatReportId||'',reportTitle:s.chatReportTitle||'',title:caseChatTitleFrom(s.messages),updatedAt:new Date().toISOString(),messages:s.messages};
  const i=list.findIndex(x=>x&&x.id===s.chatId);
  if(i>=0)list[i]=entry;else list.unshift(entry);
  await caseChatStoreSave(list);
  renderCaseChatList();
}
// Archiv-Zugang für den Dokumenten-Chat (KI-Arbeitsdialog): das fertige Interview eines Dokuments
// als 'dokument'-Eintrag ablegen – erscheint in der Liste des Falls mit Dokument-Icon und Dokumentnamen.
window.__caseChatArchiveInterview=async function(reportId,reportTitle,chatLog){
  try{
    const msgs=(Array.isArray(chatLog)?chatLog:[]).filter(x=>x&&String(x.text||'').trim()).map(x=>({role:x.role==='user'?'user':'assistant',content:String(x.text)}));
    if(!msgs.length)return;
    const list=(await caseChatStoreLoad()).slice();
    list.unshift({id:'chat-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7),kind:'dokument',caseLabel:(typeof fullName==='function'?fullName():'')||'',reportId:String(reportId||''),reportTitle:String(reportTitle||''),title:`Interview: ${String(reportTitle||reportId||'Dokument')}`,updatedAt:new Date().toISOString(),messages:msgs});
    await caseChatStoreSave(list);
  }catch(_e){}
};
window.__caseChatNew=function(){
  const s=caseChatSession;if(!s)return;
  s.chatId='';s.chatKind='fall';s.chatReportId='';s.chatReportTitle='';s.chatCaseLabel='';s.messages=[];
  renderCaseChatLog();renderCaseChatList();
  if(document.documentElement.classList.contains('mobile-online-active'))document.querySelector('.cc2')?.classList.add('cc2-rail-collapsed');
};
window.__caseChatOpenSaved=async function(id){
  const list=await caseChatStoreLoad();
  const e=list.find(x=>x&&x.id===id);if(!e)return;
  const s=caseChatSession;if(!s)return;
  s.chatId=e.id;s.chatKind=e.kind||'fall';s.chatReportId=e.reportId||'';s.chatReportTitle=e.reportTitle||'';s.chatCaseLabel=e.caseLabel||'';
  s.messages=Array.isArray(e.messages)?e.messages:[];
  renderCaseChatLog();renderCaseChatList();
  if(document.documentElement.classList.contains('mobile-online-active'))document.querySelector('.cc2')?.classList.add('cc2-rail-collapsed');
};
window.__caseChatDeleteSaved=async function(id){
  if(!confirm('Diese gespeicherte Besprechung wirklich löschen?'))return;
  const list=(await caseChatStoreLoad()).filter(x=>x&&x.id!==id);
  await caseChatStoreSave(list);
  if(caseChatSession&&caseChatSession.chatId===id)window.__caseChatNew();else renderCaseChatList();
};
async function renderCaseChatList(){
  const el=document.getElementById('caseChatList');if(!el)return;
  const list=await caseChatStoreLoad();
  const label=(typeof fullName==='function'?fullName():'')||'';
  const mine=list.filter(e=>e&&String(e.caseLabel||'')===label);
  const cur=caseChatSession&&caseChatSession.chatId;
  const docIcon='<span class="ccl-doc-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><path d="M14 2v6h6"></path><path d="M8 13h8"></path><path d="M8 17h6"></path></svg></span>';
  el.innerHTML=`<button type="button" class="btn light ccl-new" onclick="window.__caseChatNew()">+ Neue Besprechung</button>`+(mine.length?mine.map(e=>`<div class="ccl-item ${e.id===cur?'active':''}" onclick="window.__caseChatOpenSaved('${escAttr(e.id)}')"><div class="ccl-main"><div class="ccl-title">${e.kind==='dokument'?docIcon:''}<span class="ccl-title-text">${esc(e.title||'Besprechung')}</span></div><div class="ccl-sub">${esc(String(e.updatedAt||'').slice(0,10))}${e.kind==='dokument'&&e.reportTitle?` · ${esc(e.reportTitle)}`:''}</div></div><button type="button" class="ccl-del" title="Besprechung löschen" onclick="event.stopPropagation();window.__caseChatDeleteSaved('${escAttr(e.id)}')">×</button></div>`).join(''):`<div class="ccl-empty">Noch keine gespeicherten Besprechungen zu diesem Fall.</div>`);
}
function caseChatSystemPrompt(){
  var __sc=(caseChatSession&&caseChatSession.scope)||'case';
  if(__sc==='office'||__sc==='all'){return window.__aiTpl('case.office') + `${caseChatActionRef()}\n${window.AI_CACHE_BREAK||''}\n${window.__aiOfficeContext?window.__aiOfficeContext():'(Keine büroweiten Daten geladen.)'}`;}
  return window.__aiTpl('case.system') + `${caseChatActionRef()}
${window.AI_CACHE_BREAK||''}
AKTUELLE FALLDATEN:
${(window.__aiCompactData?window.__aiCompactData(promptCaseContext()):JSON.stringify(promptCaseContext()))}

TERMINE UND OFFENE AUFGABEN ZU DIESEM FALL (aus der Kalender-/Aufgabenverwaltung; leere Listen = keine Einträge):
${(window.__aiCompactData?window.__aiCompactData(typeof window.__calendarTodoPromptContext==='function'?window.__calendarTodoPromptContext(promptCalendarTodoHints()):{}):'{}')}`;
}
/* Aktions-Referenz des Posteingangs (Nutzerwunsch: auch der Chat kann Aktionen vorschlagen und
   umsetzen). Statisch → steht VOR dem Cache-Break (gleiches Prompt-Caching-Muster wie der
   Posteingang). Ohne geladene Brücke (Posteingang-Block fehlt) bleibt der Chat ein reiner Chat. */
const CASE_CHAT_ACTION_KEYS=['events','todos','followUps','dokuEntries','documentsToCreate','stammdatenChanges','contactChanges','taskAreaChanges','schuldenChanges','fristChanges','vorsorgeChanges','actions'];
function caseChatActionRef(){
  try{
    const br=window.__inboxChatBridge;if(!br)return '';
    const label=(typeof fullName==='function'?fullName():'')||'';
    return `

AKTIONEN (optional): Du kannst dem Betreuer zusätzlich zur Antwort KONKRETE AKTIONEN vorschlagen – dieselben wie der Posteingang (Termine, Aufgaben, Wiedervorlagen, Falldokumentation, zu erstellende Dokumente, Stammdaten-/Kontakt-/Aufgabenkreis-/Schulden-/Frist-/Vorsorge-Änderungen, Modul-Aktionen). Fülle die Aktions-Arrays NUR, wenn der Nutzer eine Aktion wünscht oder sich aus dem Gespräch ein konkreter, klarer Anlass ergibt – sonst lasse ALLE Arrays leer. Jeder Vorschlag wird dem Nutzer als Karte zur Prüfung angezeigt und erst per Klick übernommen; schlage nichts „auf Vorrat" vor und erwähne vorgeschlagene Aktionen kurz in deiner Antwort.
WICHTIG: Es gibt hier KEIN eingescanntes Dokument – deine Quelle sind das Gespräch und die FALLDATEN unten. Die dokumentbezogenen Punkte der folgenden Referenz (caseLabel, sender, shortDesc, receivedDate, summary, retention sowie frist/genehmigung als DOKUMENT-Einschätzung, OCR-Text) entfallen; dein Antwortschema enthält sie nicht. Als Datenbasis („Büro-Gesamtbild"/„FALL: …") gelten hier die FALLDATEN unten; der aktuelle Fall ist „${label}".

REFERENZ DER AKTIONS-FELDER (aus dem Posteingang; nur die Aktions-Arrays sind für dich relevant):
${br.promptBody([label],'')}`;
  }catch(_e){return ''}
}
function caseChatSchema(){
  const props={reply:{type:'string',description:'Deine Antwort an den Betreuer im Gespräch - ausschließlich der reine Antworttext, ohne Rollenpräfix wie "KI:" oder "NUTZER:".'}};
  // Aktions-Arrays 1:1 aus dem Posteingang-Schema (OpenAI strict: alle Schlüssel in required –
  // leere Arrays sind gültig und die angewiesene Normalantwort ohne Aktionsanlass).
  try{
    const br=window.__inboxChatBridge;
    if(br){const full=br.schema();CASE_CHAT_ACTION_KEYS.forEach(k=>{if(full&&full.properties&&full.properties[k])props[k]=full.properties[k];});}
  }catch(_e){}
  return {type:'object',properties:props,required:Object.keys(props),additionalProperties:false};
}
function caseChatTranscript(){const s=caseChatSession;if(!s||!s.messages.length)return 'Noch kein bisheriger Verlauf.';var _all=s.messages,_mm=_all.length>16?_all.slice(-16):_all,_pre=_all.length>16?('[… '+(_all.length-16)+' ältere Nachrichten ausgelassen]\n\n'):'';return _pre+_mm.map(m=>`${m.role==='user'?'BETREUER':'KI-ASSISTENT'}: ${String(m.content||'').slice(0,4000)}`).join('\n\n')}
/* Die Leistungsmodus-/Modellwahl gilt nur für die laufende Fallbesprechung (Kopie der
   Konfiguration in caseChatSession.config) und verändert nie die zentralen Voreinstellungen
   aus der KI-Direktverbindung. Beim Schließen wird die Sitzung verworfen (siehe closeCaseChat). */
function caseChatProfileSlot(mode){return mode==='quick'?'quick':mode==='quality'?'quality':'balancedAnalysis'}
function caseChatModelOptionsHTML(){
  const s=caseChatSession;if(!s)return '<option value="">Kein Zugang konfiguriert</option>';
  const p=s.config.provider,pc=s.config[p]||(s.config[p]={});
  initializeAIModeModels(p,pc);
  const models=availableModelOptions(p,pc);
  if(!models.length)return '<option value="">Zuerst in der KI-Direktverbindung testen</option>';
  const slot=caseChatProfileSlot(s.config.performanceMode||'balanced'),selected=pc.profileModels?.[slot]||pc.model||'';
  return modellAuswahlAnzeigeV262(models,selected,p).map(m=>`<option value="${escAttr(m)}" ${m===selected?'selected':''}>${escapeHTMLText(modelOptionLabel(m))}</option>`).join('');
}
function caseChatSettingsHTML(){
  const s=caseChatSession,mode=s?.config.performanceMode||'balanced';
  return `<div class="case-chat-settings"><div class="case-chat-setting"><label>Leistungsmodus (Denkaufwand, nur für dieses Gespräch)</label><select id="caseChatMode" onchange="caseChatSetMode(this.value)"><option value="quick" ${mode==='quick'?'selected':''}>Schnell</option><option value="balanced" ${mode==='balanced'?'selected':''}>Ausgewogen</option><option value="quality" ${mode==='quality'?'selected':''}>Maximale Qualität</option></select></div><div class="case-chat-setting"><label>Modell (nur für dieses Gespräch)</label><select id="caseChatModel" onchange="caseChatSetModel(this.value)">${caseChatModelOptionsHTML()}</select></div></div>`;
}
function caseChatAttachmentsHTML(){
  const files=caseChatSession?.attachments||[];
  if(!files.length)return '';
  return files.map(f=>`<span class="case-chat-attachment-chip" title="${escAttr(f.method||f.mime||'')}"><span>${escapeHTMLText(f.name)}</span><button type="button" title="Entfernen" onclick="caseChatRemoveAttachment('${escAttr(f.id)}')">×</button></span>`).join('');
}
function caseChatHTML(){
  var sv=(window.__aiVoiceSupported&&window.__aiVoiceSupported());
  return `<div class="cc2">
    <aside class="cc2-rail">
      <div class="cc2-rail-head"><span>Bisherige Besprechungen</span><button type="button" class="cc2-railcx" title="Seitenleiste einklappen" onclick="window.__caseChatToggleRail()"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M15 6l-6 6 6 6M20 6l-6 6 6 6"/></svg></button></div>
      <div id="caseChatList" class="case-chat-list cc2-list"></div>
    </aside>
    <div class="cc2-main">
      <div class="cc2-bar"><button type="button" class="cc2-icon cc2-railopen" title="Seitenleiste einblenden" onclick="window.__caseChatToggleRail()"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 6l6 6-6 6M4 6l6 6-6 6"/></svg></button>
        <span class="cc2-spark"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 3l1.9 4.7L18.6 9.6l-4.7 1.9L12 16.2l-1.9-4.7L5.4 9.6l4.7-1.9z"/><path d="M18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/></svg></span>
        <span class="cc2-titletxt"><span class="cc2-desktop-title">KI-Fallbesprechung</span><span class="cc2-mobile-title">KI-Fallchat</span></span>
        <span class="cc2-fallwrap">
          <button type="button" class="cc2-fallchip" onclick="window.__caseChatToggleScope(event)">
            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="8" r="3.4"/><path d="M5.5 19c.7-3.4 3.3-5 6.5-5s5.8 1.6 6.5 5"/></svg>
            <span class="lbl" id="caseChatScopeLbl">${window.__caseChatScopeLabel?escapeHTMLText(window.__caseChatScopeLabel()):'Fall'}</span>
            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg>
          </button>
          <div class="cc2-pop cc2-casemenu" id="caseChatScopeMenu" hidden>
            <div class="cc2-poplabel">Bezug dieser Besprechung</div>
            <button type="button" class="cc2-mi" data-scope="case" onclick="window.__caseChatSetScope('case')"><span class="ci"></span><div>Aktueller Fall<small id="caseChatScopeCaseName"></small></div></button>
            <button type="button" class="cc2-mi" data-scope="office" onclick="window.__caseChatSetScope('office')"><span class="ci"></span><div>Büroweit – kein Fallbezug<small>allgemeine Fragen, Formulieren</small></div></button>
            <button type="button" class="cc2-mi" data-scope="all" onclick="window.__caseChatSetScope('all')"><span class="ci"></span><div>Über alle Fälle<small>Büro-Gesamtbild als Kontext</small></div></button>
          <div class="cc2-poplabel" style="margin-top:7px;border-top:1px solid #e6edf3;padding-top:7px">Anderen Fall besprechen</div><div id="caseChatCaseList" class="cc2-caselist"></div>
          </div>
        </span>
        <span class="cc2-grow"></span>
        <span class="cc2-tok" id="caseChatTok"></span>
        <button type="button" class="cc2-icon" title="Hell/Dunkel umschalten" onclick="window.__caseChatToggleTheme()"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19"/></svg></button><button type="button" class="cc2-icon" title="Modell & Einstellungen" onclick="window.__caseChatToggleGear(event)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="3.3"/><path d="M19.4 13a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z"/></svg></button>
        <button type="button" class="cc2-icon" title="Weitere Aktionen" onclick="window.__caseChatToggleMore(event)"><svg viewBox="0 0 24 24" fill="currentColor"><circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/></svg></button>
        <button type="button" class="cc2-icon cc2-close" title="Schließen" onclick="closeCaseChat()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      </div>
      <div class="cc2-pop cc2-gear" id="caseChatGear" hidden>${caseChatSettingsHTML()}</div>
      <div class="cc2-pop cc2-more" id="caseChatMore" hidden>
        <button type="button" class="cc2-mi" onclick="caseChatLoadDokuEntries();window.__caseChatCloseMenus()"><span class="ci"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 5h16M4 12h16M4 19h10"/></svg></span>Falldaten &amp; Doku laden</button>
        <button type="button" class="cc2-mi" onclick="document.getElementById('caseChatFileInput').click();window.__caseChatCloseMenus()"><span class="ci"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M20 11l-8.5 8.5a4.5 4.5 0 01-6.4-6.4L13 4.8a3 3 0 014.2 4.2l-8.3 8.3a1.5 1.5 0 01-2.1-2.1l7.8-7.8"/></svg></span>Unterlagen anhängen</button>
        <hr>
        <button type="button" class="cc2-mi" onclick="exportCaseChatJSON();window.__caseChatCloseMenus()"><span class="ci"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 4v11M8 11l4 4 4-4M5 20h14"/></svg></span>Verlauf als JSON speichern</button>
        <button type="button" class="cc2-mi" onclick="caseChatToDokuEntry();window.__caseChatCloseMenus()"><span class="ci"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M9 5h9v14H6V8zM9 5V8H6"/></svg></span>In Falldokumentation übernehmen</button>
        <button type="button" class="cc2-mi" onclick="document.getElementById('caseChatJsonFileInput').click();window.__caseChatCloseMenus()"><span class="ci"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 20V9M8 13l4-4 4 4M5 4h14"/></svg></span>Verlauf aus JSON laden</button>
        <hr>
        <button type="button" class="cc2-mi danger" onclick="clearCaseChat()"><span class="ci"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M5 7h14M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></span>Verlauf löschen</button>
      </div>
      <input id="caseChatFileInput" type="file" multiple hidden accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.rtf,.txt,.csv" onchange="caseChatAddFiles(this.files)">
      <input id="caseChatJsonFileInput" type="file" hidden accept=".json" onchange="importCaseChatJSON(this)">
      <div class="case-chat-log cc2-log" id="caseChatLog"></div>
      <div class="case-chat-attachments-row cc2-attach" id="caseChatAttachments">${caseChatAttachmentsHTML()}</div>
      ${window.__aiPromptChipsHTML('case','window.__aiPickPrompt')}
      <div class="cc2-composer">
        <div class="cc2-inputrow">
          <textarea id="caseChatInput" rows="1" placeholder="Frage oder Anmerkung zum Fall eingeben …" onkeydown="if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();sendCaseChatMessage()}"></textarea>
          <button type="button" class="cc2-cbtn" title="Falldaten & Falldokumentation neu laden" onclick="caseChatLoadDokuEntries()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M21 12a9 9 0 1 1-2.64-6.36M21 4v5h-5"/></svg></button>
          <button type="button" class="cc2-cbtn" title="In Falldokumentation übernehmen" onclick="caseChatToDokuEntry()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M15 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7z"/><path d="M15 3v4h4"/><path d="M12 10.5v6M9.8 14.3 12 16.5l2.2-2.2"/></svg></button>
          ${sv?'<button type="button" class="cc2-cbtn" title="Diktat (Spracheingabe)" onclick="window.__aiVoiceCase(this)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21"/></svg></button>':''}
          <button type="button" class="cc2-cbtn" title="Unterlagen anhängen" onclick="document.getElementById('caseChatFileInput').click()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M20 11l-8.5 8.5a4.5 4.5 0 01-6.4-6.4L13 4.8a3 3 0 014.2 4.2l-8.3 8.3a1.5 1.5 0 01-2.1-2.1l7.8-7.8"/></svg></button>
          <button type="button" class="ai-stop-btn cc2-cbtn" title="Antwort abbrechen" style="border:1px solid #c0392b;color:#c0392b" onclick="window.__aiStopActive()"><svg viewBox="0 0 24 24" fill="currentColor"><rect x="7" y="7" width="10" height="10" rx="2"/></svg></button>
          <button type="button" class="cc2-cbtn cc2-send" id="caseChatSend" title="Senden" onclick="sendCaseChatMessage()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M5 12l14-7-6 14-2.5-5.5z"/><path d="M10.5 13.5L19 5"/></svg></button>
        </div>
        <div class="cc2-subrow">
          <label class="cc2-ws" title="Websuche für diese Anfrage (wechselt auf einen recherchefähigen Anbieter)"><input type="checkbox" id="caseChatWebToggle" ${window.__caseChatWebSearch?'checked':''} onchange="window.__caseChatWebSearch=this.checked"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 2.5 15.3 0 18M12 3c-2.5 2.7-2.5 15.3 0 18"/></svg>Websuche</label>
          <span class="cc2-grow"></span>
          <span class="ai-security-warning" style="margin:0;background:none;border:none;padding:0;color:#93a4b3;font-size:11px">Schützenswerte Betreuungs-, Gesundheits-, Vermögens- oder Sozialdaten können an den Anbieter übertragen werden.</span>
        </div>
      </div>
    </div>
  </div>`;
}
window.__caseChatToggleTheme=function(){
  try{
    var b=document.querySelector('#modal .modal-box');if(!b)return;
    var theme=b.classList.contains('cc2-dark')?'light':'dark';
    var H=window.__AIChatTheme;
    if(H){
      H.apply(b,'cc2-dark',theme);
      H.save('aiChatTheme',theme,'dark','light');
    }else{
      b.classList.toggle('cc2-dark',theme==='dark');
      b.setAttribute('data-ai-chat-theme',theme);
      try{localStorage.setItem('aiChatTheme',theme);}catch(_e){}
    }
  }catch(_e){}
};
  window.__caseChatToggleRail=function(){try{var w=document.querySelector('.cc2');if(w)w.classList.toggle('cc2-rail-collapsed');}catch(_e){}};
  window.__caseChatCloseMenus=function(){['caseChatGear','caseChatMore','caseChatScopeMenu'].forEach(function(x){var e=document.getElementById(x);if(e)e.hidden=true;});};
window.__caseChatToggleGear=function(ev){if(ev)ev.stopPropagation();var g=document.getElementById('caseChatGear'),op=g&&g.hidden;window.__caseChatCloseMenus();if(g)g.hidden=!op;};
window.__caseChatToggleMore=function(ev){if(ev)ev.stopPropagation();var m=document.getElementById('caseChatMore'),op=m&&m.hidden;window.__caseChatCloseMenus();if(m)m.hidden=!op;};
window.__caseChatToggleScope=function(ev){if(ev)ev.stopPropagation();var m=document.getElementById('caseChatScopeMenu'),op=m&&m.hidden;window.__caseChatCloseMenus();if(m){m.hidden=!op;if(!m.hidden)window.__caseChatSyncScopeMenu();}};
window.__caseChatScopeLabel=function(){var sc=(caseChatSession&&caseChatSession.scope)||'case';if(sc==='office')return 'Büroweit';if(sc==='all')return 'Alle Fälle';var nm=(typeof fullName==='function'&&fullName())||'';return 'Fall'+(nm?': '+nm:'');};
window.__caseChatSyncScopeMenu=function(){try{
  var sc=(caseChatSession&&caseChatSession.scope)||'case';
  ['case','office','all'].forEach(function(k){var b=document.querySelector('.cc2-casemenu .cc2-mi[data-scope="'+k+'"]');if(b)b.classList.toggle('on',k===sc);});
  var nm=(typeof fullName==='function'&&fullName())||'';var cn=document.getElementById('caseChatScopeCaseName');if(cn)cn.textContent=nm||'kein Fall geladen';
  var lb=document.getElementById('caseChatScopeLbl');if(lb)lb.textContent=window.__caseChatScopeLabel();
 try{ var _ls=document.getElementById('caseChatCaseList'); if(_ls&&window.caseRegistry){ var _cur=''; try{_cur=(caseChatSession&&caseChatSession.caseId)||(window.getCurrentCase&&window.getCurrentCase()&&window.getCurrentCase().id)||'';}catch(_e2){} var _reg=window.caseRegistry; var _ids=Object.keys(_reg).filter(function(id){return _reg[id]&&!_reg[id].masterArchive;}); var _esc=function(x){return String(x==null?'':x).replace(/[&<>]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;'}[c];});}; _ls.innerHTML=_ids.map(function(id){var e=_reg[id]||{};var lbl=e.label||e.fileNumber||id; var onc="window.__caseChatSwitchCase('"+String(id).replace(/'/g,"\\'")+"')"; return '<button type="button" class="cc2-mi'+(sc==='case'&&id===_cur?' on':'')+'" onclick="'+onc+'"><span class="ci"></span><div>'+_esc(lbl)+'</div></button>';}).join('')||'<div class="cc2-poplabel" style="opacity:.55;font-weight:400">Keine weiteren Fälle</div>'; } }catch(_e3){}
}catch(_e){}};
window.__caseChatSwitchCase=function(id){
   try{window.__caseChatCloseMenus&&window.__caseChatCloseMenus();}catch(_e){}
   var e=(window.caseRegistry&&window.caseRegistry[id])||{}; var label=e.label||'';
   function _reopen(){setTimeout(function(){try{if(typeof openCaseChat==='function')openCaseChat();}catch(_e){}},260);}
   try{closeCaseChat();}catch(_e){}
   try{
     if(typeof window.openServerCase==='function'){ Promise.resolve(window.openServerCase(id,label)).then(_reopen).catch(_reopen); }
     else if(typeof window.switchToCase==='function'){ window.switchToCase(id); _reopen(); }
     else { _reopen(); }
   }catch(_err){ _reopen(); }
 };
 window.__caseChatSetScope=function(sc){if(caseChatSession)caseChatSession.scope=sc;window.__caseChatSyncScopeMenu();window.__caseChatCloseMenus();try{if(sc!=='case'&&window.__aiEnsureOfficeContext)window.__aiEnsureOfficeContext();}catch(_e){}try{if(typeof toast==='function')toast(sc==='office'?'Büroweiter Chat – kein Fallbezug.':sc==='all'?'Chat über alle Fälle (Büro-Gesamtbild).':'Chat zum aktuellen Fall.');}catch(_e){}};
document.addEventListener('click',function(ev){
  if(!document.getElementById('caseChatScopeMenu'))return;
  if(ev.target.closest&&(ev.target.closest('.cc2-pop')||ev.target.closest('.cc2-icon')||ev.target.closest('.cc2-fallchip')))return;
  window.__caseChatCloseMenus();
},true);
document.addEventListener('input',function(ev){var t=ev.target;if(t&&t.id==='caseChatInput'){t.style.height='auto';t.style.height=Math.min(t.scrollHeight,150)+'px';}},true);
function caseChatActionCardsHTML(m,mi){
  if(!Array.isArray(m.aktionen)||!m.aktionen.length)return '';
  const br=window.__inboxChatBridge;
  return `<div class="case-chat-actions">${m.aktionen.map((a,ai)=>{
    const d=br?br.describe(a):{titel:a.kind||'Vorschlag',zeilen:[]};
    const status=a.applied?'<span class="cca-done">✓ übernommen</span>':(a.dismissed?'<span class="cca-off">verworfen</span>':'');
    const btns=(a.applied||a.dismissed)?'':`<button type="button" class="btn" onclick="window.__caseChatApplyAction(${mi},${ai})">Übernehmen</button><button type="button" class="btn secondary" onclick="window.__caseChatDismissAction(${mi},${ai})">Verwerfen</button>`;
    return `<div class="cca-card ${a.applied?'cca-applied':''} ${a.dismissed?'cca-dismissed':''}"><div class="cca-head"><strong>${esc(d.titel)}</strong>${status}</div>${d.zeilen.length?`<div class="cca-lines">${d.zeilen.map(z=>`<div>${esc(z)}</div>`).join('')}</div>`:''}<div class="button-row cca-btns">${btns}</div></div>`;
  }).join('')}</div>`;
}
function renderCaseChatLog(){
  const log=document.getElementById('caseChatLog');if(!log)return;
  const s=caseChatSession;
  log.innerHTML=(s?.messages||[]).map((m,mi)=>`<div class="ai-msg ${m.role==='user'?'user':'assistant'}">${window.__aiRenderMsg(m)}</div>${m._usage?'<div class="ai-usage" style="font-size:10px;opacity:.55;margin:-2px 0 6px 4px">'+esc(m._usage)+'</div>':''}${m.role==='assistant'?window.__aiMsgActionsHTML('case',mi):''}${m.role==='assistant'?caseChatActionCardsHTML(m,mi):''}`).join('')||'<div class="ai-msg system">Stelle eine Frage oder beschreibe ein Thema, das du zum Fall besprechen möchtest. Die KI kennt die vollständigen Falldaten samt Terminen und Aufgaben und kann auf Wunsch konkrete Aktionen (Termin, Aufgabe, Dokumentation, Stammdaten-Änderung …) zum Übernehmen vorschlagen.</div>';
  try{var _tk=document.getElementById('caseChatTok');if(_tk)_tk.textContent=(window.__aiUsageTotalLine&&window.__aiUsageTotalLine())||'';}catch(_e){}
  log.scrollTop=log.scrollHeight;
}
/* Aktions-Karten: Übernehmen läuft über EXAKT den Posteingang-Anwendungspfad (Brücke) in den
   geöffneten Fall; modulöffnende Aktionen schließen das Modal wie im Posteingang. */
window.__caseChatApplyAction=async function(mi,ai){
  const s=caseChatSession;const m=s&&s.messages[mi];const a=m&&Array.isArray(m.aktionen)?m.aktionen[ai]:null;
  if(!a||a.applied||a.dismissed)return;
  const br=window.__inboxChatBridge;
  if(!br){toast('Posteingang-Aktionsbrücke nicht verfügbar.');return;}
  try{
    const res=await br.apply('',a);
    a.applied=true;
    renderCaseChatLog();
    try{window.__refreshCalendarTodoIndicators&&window.__refreshCalendarTodoIndicators();}catch(_e){}
    if(res&&res.module){toast(`„${res.module.label}" – Menü wird geöffnet.`);try{closeModal();}catch(_e){}setTimeout(()=>{try{res.module.open&&res.module.open();}catch(_e){}},120);return;}
    toast('Vorschlag übernommen.');
  }catch(e){toast('Nicht übernommen: '+(e.message||e));}
};
window.__caseChatDismissAction=function(mi,ai){
  const s=caseChatSession;const m=s&&s.messages[mi];const a=m&&Array.isArray(m.aktionen)?m.aktionen[ai]:null;
  if(!a||a.applied)return;
  a.dismissed=true;
  renderCaseChatLog();
};
function renderCaseChatAttachments(){
  const el=document.getElementById('caseChatAttachments');if(!el)return;
  el.innerHTML=caseChatAttachmentsHTML();
}
window.caseChatSetMode=function(mode){
  const s=caseChatSession;if(!s)return;
  s.config.performanceMode=['quick','balanced','quality'].includes(mode)?mode:'balanced';
  const sel=document.getElementById('caseChatModel');if(sel)sel.innerHTML=caseChatModelOptionsHTML();
};
window.caseChatSetModel=function(value){
  const s=caseChatSession;if(!s||!value)return;
  const p=s.config.provider,pc=s.config[p]||(s.config[p]={});
  pc.profileModels=pc.profileModels||{};
  pc.profileModels[caseChatProfileSlot(s.config.performanceMode||'balanced')]=value;
  // Explizite Modellwahl im Chat schlaegt den KI-Router (nur fuer dieses Gespraech).
  s.config._manualOverride=true;
};
window.caseChatAddFiles=async function(input){
  const s=caseChatSession;if(!s)return;
  const files=[...(input?.files||[])];if(!files.length)return;
  const btn=document.getElementById('caseChatAddFilesBtn');
  if(btn){btn.disabled=true;btn.textContent='Dateien werden gelesen …'}
  try{
    s.attachments=s.attachments||[];
    const added=await aiAddFilesToCollectionV45(files,s.attachments);
    if(added.length){s.attachments.push(...added);renderCaseChatAttachments();toast(`${added.length} Anlage(n) zum Gespräch hinzugefügt.`)}
  }finally{
    if(btn){btn.disabled=false;btn.textContent='+ Unterlagen hinzufügen'}
    if(input)input.value='';
  }
};
window.caseChatRemoveAttachment=function(id){
  const s=caseChatSession;if(!s)return;
  s.attachments=(s.attachments||[]).filter(f=>f.id!==id);
  renderCaseChatAttachments();
};
window.openCaseChat=function(){
  const c=ensureAIConfig();
  if(!aiProviderKeyConfigured(c.provider)){showAISettings();toast('Bitte zunächst den KI-Zugang konfigurieren.');return}
  /* Eine bereits bestehende Sitzung wird beim erneuten Öffnen unverändert weiterverwendet,
     damit eine für dieses Gespräch gewählte Modell-/Leistungsmodus-Abweichung vom Standard
     erhalten bleibt. Nur beim allerersten Öffnen wird aus der aktuellen KI-Direktverbindung
     initialisiert. */
  if(!caseChatSession)caseChatSession={config:clone(c),provider:c.provider,messages:[],attachments:[]};
  document.getElementById('modalTitle').textContent='KI-Fallbesprechung';
  document.getElementById('modalBody').innerHTML=caseChatHTML();
  document.getElementById('modal').classList.remove('hidden');
  try{
    var _mbx=document.querySelector('#modal .modal-box');
    if(_mbx){
      _mbx.classList.add('cc2-xl');
      var _theme=window.__AIChatTheme
        ?window.__AIChatTheme.initial('aiChatTheme','dark',document)
        :(document.documentElement.getAttribute('data-theme')==='dark'?'dark':'light');
      if(window.__AIChatTheme)window.__AIChatTheme.apply(_mbx,'cc2-dark',_theme);
      else{
        _mbx.classList.toggle('cc2-dark',_theme==='dark');
        _mbx.setAttribute('data-ai-chat-theme',_theme);
      }
    }
  }catch(_e){}
  renderCaseChatLog();
  renderCaseChatList();
  try{window.__caseChatSyncScopeMenu&&window.__caseChatSyncScopeMenu();}catch(_e){}
  setTimeout(()=>document.getElementById('caseChatInput')?.focus(),50);
};
window.closeCaseChat=function(){
  try{
    var _mbx=document.querySelector('#modal .modal-box');
    if(_mbx){
      _mbx.classList.remove('cc2-xl','cc2-dark');
      _mbx.removeAttribute('data-ai-chat-theme');
    }
  }catch(_e){}
  closeModal();
};
(window.__aiChatBridge=window.__aiChatBridge||{}).case={msgs:function(){return caseChatSession&&caseChatSession.messages;},input:'caseChatInput',send:function(){return window.sendCaseChatMessage();},rerender:function(){return renderCaseChatLog();}};
window.__aiPickPrompt=window.__aiPickPrompt||function(kind,i){var b=window.__aiChatBridge[kind];if(!b)return;var t=window.__aiPromptPresets(kind)[i];if(t==null)return;var inp=document.getElementById(b.input);if(inp)inp.value=t;if(b.send)b.send();};
window.__aiVoiceCase=function(bt){window.__aiVoiceToggle('caseChatInput',bt);};
/* Der Dokumenten-Arbeitsdialog (dc2) hat ein eigenes Eingabefeld. Vorher rief sein Diktat-Knopf
   __aiVoiceCase und zielte damit auf das Feld der Fallbesprechung - dort ist im Arbeitsdialog
   nichts, __aiVoiceToggle stieg still aus und der Knopf tat schlicht nichts. */
window.__aiVoiceWork=function(bt){window.__aiVoiceToggle('aiChatInput',bt);};
window.sendCaseChatMessage=async function(){
  const input=document.getElementById('caseChatInput'),text=input?.value.trim();
  if(!text)return;
  const s=caseChatSession;if(!s)return;
  s.messages.push({role:'user',content:text});
  input.value='';input.style.height='auto';
  renderCaseChatLog();
  const sendBtn=document.getElementById('caseChatSend');
  if(sendBtn){sendBtn.disabled=true;}
  const _ccReq=window.__aiBeginRequest();try{var _cc0=document.querySelector('.cc2-composer');if(_cc0)_cc0.classList.add('ai-generating');}catch(_e){}
  try{
    if(caseChatSession&&caseChatSession.scope&&caseChatSession.scope!=='case'&&window.__aiEnsureOfficeContext){try{await window.__aiEnsureOfficeContext();}catch(_e){}}
    const prompt=`${caseChatSystemPrompt()}\n\nBISHERIGER GESPRÄCHSVERLAUF:\n${caseChatTranscript()}\n\nAntworte jetzt auf die letzte Nachricht des Betreuers.`;
    if(s.attachments&&s.attachments.length)await aiRunOriginalsChoice('caseChat',{bigBlock:true,moduleLabel:'KI-Fallbesprechung',remember:true});else window.__aiOriginalsOnce=null;
    var _wsKw=/(\brecherchier|\brecherche\b|\bsuch(e|st|en)?\b|\bgoogle\b|im internet|im netz|online (such|find|recherch|nachschau)|\baktuelle[rns]?\b|\bneueste[rns]?\b|\bnachrichten\b|öffnungszeiten|telefonnummer|\bkontaktdaten\b|adresse von|webseite|\bwebsite\b|im web)/i.test(text||'');
    if(window.__caseChatWebSearch||_wsKw)window.__aiWebSearchOnce=true;
    if(_wsKw&&!window.__caseChatWebSearch){try{if(typeof toast==='function')toast('Recherche erkannt – Websuche für diese Anfrage aktiviert.');}catch(_e){}}
    // Live-Streaming der Antwort (OpenAI): Blase fuellt sich Wort fuer Wort; Blase entsteht erst beim ersten Delta.
    var __ccStreamBubble=null;
    window.__aiStreamReplyField='reply';
    window.__aiStreamOnDelta=function(chunk){ var lg=document.getElementById('caseChatLog'); if(!lg)return; if(!__ccStreamBubble){__ccStreamBubble=document.createElement('div');__ccStreamBubble.className='ai-msg assistant';__ccStreamBubble.id='caseChatStreamBubble';lg.appendChild(__ccStreamBubble);} __ccStreamBubble.textContent+=chunk; lg.scrollTop=lg.scrollHeight; };
    window.__aiModuleKey='caseChat';const obj=await providerCall(prompt,caseChatSchema(),s.config,[],'chat',s.attachments);
    const reply=String(obj?.reply||'').trim()||'Entschuldigung, ich konnte dazu keine Antwort erstellen.';
    const msg={role:'assistant',content:reply};try{msg._usage=window.__aiUsageSnapshot();}catch(_e){}
    // Aktions-Vorschläge über die Posteingang-Brücke normalisieren (identische Validierung/Pfad-
    // Filter wie dort); caseLabel '' = geöffneter Fall. Karten hängen an DIESER Nachricht.
    try{
      const br=window.__inboxChatBridge;
      if(br){const sugs=br.normalize(obj,'')||[];if(sugs.length)msg.aktionen=sugs;}
    }catch(_e){}
    s.messages.push(msg);
    renderCaseChatLog();
    try{await caseChatPersistCurrent();}catch(_e){} // Verlauf nach jedem Austausch sichern (Liste links)
  }catch(e){
    if((_ccReq&&_ccReq.aborted)||/abort/i.test((e&&(e.name||e.message))||'')){s.messages.push({role:'assistant',content:'⏹ Antwort abgebrochen.'});}
    else{s.messages.push({role:'assistant',content:'Fehler bei der KI-Anfrage: '+(e.message||e)});toast('KI-Anfrage fehlgeschlagen: '+(e.message||e));}
    renderCaseChatLog();
  }finally{
    window.__aiStreamOnDelta=null;window.__aiStreamReplyField=null;
    try{window.__aiEndRequest(_ccReq);var _cc1=document.querySelector('.cc2-composer');if(_cc1)_cc1.classList.remove('ai-generating');}catch(_e){}
    if(sendBtn){sendBtn.disabled=false;}
  }
};
window.clearCaseChat=function(){
  if(!confirm('Den bisherigen Gesprächsverlauf dieser Fallbesprechung wirklich löschen?\n(Eine bereits in der Liste links gespeicherte Fassung bleibt dort erhalten.)'))return;
  // Bewusst nur die LAUFENDE Sitzung leeren und von der gespeicherten Fassung abkoppeln –
  // Löschen aus dem Verlaufsspeicher geht über das × in der Liste links.
  if(caseChatSession){caseChatSession.messages=[];caseChatSession.chatId='';}
  renderCaseChatLog();renderCaseChatList();
};
/* Die freie KI-Fallbesprechung hat keinen automatischen Zugriff auf die Falldokumentation (eigener
   Kontext, eigene Historie) - dieser Button übergibt stattdessen den bisherigen Gesprächsverlauf
   als Ausgangstext in einen neuen Dokumentationseintrag, damit Erkenntnisse aus dem Gespräch nicht
   nochmal von Hand abgetippt werden müssen. */
window.caseChatToDokuEntry=function(){
  if(typeof window.openDokuEntryForm!=='function'){toast('Die Falldokumentation ist nicht verfügbar.');return}
  const activeId=typeof window.caseIdentityOf==='function'?window.caseIdentityOf(state):null;
  const transcript=(caseChatSession?.messages||[]).map(m=>`${m.role==='user'?'Betreuer:in':'KI'}: ${m.content}`).join('\n\n');
  if(!transcript){toast('Es liegt noch kein Gesprächsverlauf vor, der übernommen werden könnte.');return}
  closeCaseChat();
  window.openDokuEntryForm(activeId,-1);
  /* Der Chatverlauf gehört als Klartext ins Freifeld (wird ins Excel übernommen), NICHT ins
     KI-Notizfeld. Direkt im Anschluss automatisch eine Fallanalyse anfordern (derselbe
     "KI-Vorschlag anfordern"-Mechanismus wie beim manuellen Klick), damit Akteursgruppe,
     Akteursdetails, Vorgangsart, Vorgangsdetails und Kontaktart nicht von Hand ausgefüllt werden
     müssen - der Vorschlag wird wie gewohnt zur Prüfung angezeigt, nicht blind übernommen. */
  setTimeout(()=>{
    const freeDetail=document.getElementById('dokuFreeDetail'),dEl=document.getElementById('dokuDate');
    if(freeDetail){freeDetail.value=transcript;freeDetail.dispatchEvent(new Event('input'))}
    if(dEl&&!dEl.value)dEl.value=new Date().toISOString().slice(0,10);
    if(typeof window.applyDokuAiSuggestion==='function')window.applyDokuAiSuggestion('Diese Notiz stammt aus einer KI-Fallbesprechung (interne Fallanalyse/Fallbesprechung des Betreuers mit einer KI, keine externe Kommunikation mit Dritten). Verwende als Kontaktart bevorzugt "Helferkonferenz / Fallbesprechung" und als Vorgangsart bevorzugt "Betreuungsspezifischer Vorgang", sofern der Inhalt nicht eindeutig eine speziellere externe Kommunikation beschreibt.');
  },0);
};
/* „Falldaten laden" (früher „Falldokumentation laden", Nutzerwunsch 2026-07-17): lädt die beiden
   LANGTEXT-Bestände des Falls vollständig ins Gespräch – Falldokumentation UND Vorgangshistorie
   (je letzte 200, gleiches Fenster wie createPrompt). Alles Übrige (sämtliche Stammdaten-Sektionen,
   Kontakte, Fristen, Vermögen, Schulden … + Termine/Aufgaben) steht der KI seit dem
   promptCaseContext-Vollbild ohnehin automatisch in jedem Beitrag zur Verfügung. */
window.caseChatLoadDokuEntries=function(){
  const s=caseChatSession;if(!s)return;
  const entries=(state.caseData?.documentationEntries||[]).slice(-200);
  const hist=(state.caseData?.history||[]).slice(-200);
  if(!entries.length&&!hist.length){toast('Für diesen Fall liegen noch keine Dokumentationseinträge oder Vorgänge vor.');return}
  const summary=entries.map(e=>{
    const head=[e.year,[e.actorGroup,e.actor].filter(Boolean).join(' – ')].filter(Boolean).join(' · ');
    const body=[[e.type,e.detail].filter(Boolean).join(' – '),e.freeDetail,e.contactType,e.note].filter(Boolean).join(' – ');
    return `${head}: ${body}`;
  }).join('\n');
  const histText=hist.map(h=>[h.date||h.year,h.title||h.text||h.note].filter(Boolean).join(': ')||JSON.stringify(h)).join('\n');
  const teile=[];
  if(entries.length)teile.push(`FALLDOKUMENTATION (${entries.length} Einträge):\n${summary}`);
  if(hist.length)teile.push(`VORGÄNGE/HISTORIE (${hist.length} Einträge):\n${histText}`);
  s.messages.push({role:'user',content:`(Falldaten geladen – Falldokumentation und Vorgangshistorie)\n\n${teile.join('\n\n')}`});
  renderCaseChatLog();
  toast(`Falldaten geladen: ${entries.length} Dokumentationseinträge, ${hist.length} Vorgänge.`);
};
window.exportCaseChatJSON=function(){
  const s=caseChatSession;
  if(!s||!s.messages.length){toast('Es liegt noch kein Gesprächsverlauf vor.');return}
  const p=s.config.provider,pc=s.config[p]||{},model=pc.profileModels?.[caseChatProfileSlot(s.config.performanceMode||'balanced')]||pc.model||'';
  const data={exportedAt:new Date().toISOString(),provider:p,model,performanceMode:s.config.performanceMode||'balanced',case:promptCaseContext(),attachments:(s.attachments||[]).map(f=>({name:f.name,size:f.size,mime:f.mime})),conversation:s.messages};
  const name=`${fileTimestamp()} ${fileNamePerson()} KI-Fallbesprechung.json`.replace(/[\\/:*?"<>|]+/g,' ').replace(/\s+/g,' ').trim();
  downloadText(name,JSON.stringify(data,null,2),'application/json');
  toast('Gesprächsverlauf als JSON gespeichert.');
};
window.importCaseChatJSON=async function(input){
  const file=input?.files?.[0];
  if(!file)return;
  try{
    const data=JSON.parse(await file.text());
    if(!data||!Array.isArray(data.conversation))throw new Error('Die Datei enthält keinen gültigen Gesprächsverlauf.');
    const s=caseChatSession;if(!s)return;
    if(s.messages.length&&!confirm('Der aktuelle Gesprächsverlauf dieser Fallbesprechung wird durch den geladenen Verlauf ersetzt. Fortfahren?'))return;
    s.messages=data.conversation.filter(m=>m&&typeof m.content==='string'&&(m.role==='user'||m.role==='assistant')).map(m=>({role:m.role,content:m.content}));
    /* Modell/Leistungsmodus nur übernehmen, wenn der gespeicherte Anbieter noch dem aktuell
       gewählten entspricht – sonst würde ein Import unbemerkt auf einen anderen Anbieter
       umschalten, dessen Zugang hier vielleicht gar nicht konfiguriert ist. */
    if(data.provider===s.config.provider){
      if(['quick','balanced','quality'].includes(data.performanceMode))s.config.performanceMode=data.performanceMode;
      if(data.model){
        const pc=s.config[s.config.provider]||(s.config[s.config.provider]={});
        pc.profileModels=pc.profileModels||{};
        pc.profileModels[caseChatProfileSlot(s.config.performanceMode||'balanced')]=data.model;
      }
    }
    renderCaseChatLog();
    const modeSel=document.getElementById('caseChatMode');if(modeSel)modeSel.value=s.config.performanceMode||'balanced';
    const modelSel=document.getElementById('caseChatModel');if(modelSel)modelSel.innerHTML=caseChatModelOptionsHTML();
    toast((data.attachments||[]).length?'Gesprächsverlauf geladen. Hinweis: Anlagen wurden in der Sicherung nicht mitgespeichert und müssten bei Bedarf erneut hinzugefügt werden.':'Gesprächsverlauf geladen.');
  }catch(e){
    toast('Die Datei konnte nicht als KI-Fallbesprechungs-Verlauf geladen werden: '+(e.message||e));
  }finally{
    if(input)input.value='';
  }
};


/* Version 0.71 – WBA-Sonderfallprüfung, Feldlängen und robuste PDF-Werte */
const WBA_FIELD_LIMITS_V71={
  wba_period_end:7,wba_first_name:40,wba_last_name:40,wba_birth_date:10,wba_bg_number:30,
  wba_street:45,wba_house_no:12,wba_postal:5,wba_city:35,wba_other_income_details:180,
  wba_foreseeable_details:180,wba_attachments_other:180
};
const WBA_TABLE_LIMITS_V71={
  wba_household_members:{firstName:25,lastName:30,birthDate:10,relationship:28},
  wba_employment_details:{person:30,employer:38,amount:12},
  wba_deductions_details:{person:30,type:42,amount:12,changeDate:10},
  wba_allowances_details:{person:30,activity:45,paymentDate:10},
  wba_social_income_details:{person:28,incomeType:35,provider:38,amount:12},
  wba_unreported_details:{person:28,changeType:48,changeDate:10}
};
function wbaCounterV71(input,limit){
  if(!input||!limit)return;input.maxLength=limit;input.dataset.wbaLimit=String(limit);
  let c=input.parentElement?.querySelector(':scope > .wba-counter');if(!c){c=document.createElement('span');c.className='wba-counter no-print';input.insertAdjacentElement('afterend',c)}
  const update=()=>{const n=String(input.value||'').length;c.textContent=`${n}/${limit}`;c.classList.toggle('near',n>=Math.ceil(limit*.85)&&n<=limit);c.classList.toggle('over',n>limit);input.classList.toggle('wba-input-near',n>=Math.ceil(limit*.85)&&n<=limit);input.classList.toggle('wba-input-warning',n>limit)};input.addEventListener('input',update);update();
}
function enhanceWbaControlsV71(){
  if(currentReport!=='citizen_benefit_continuation')return;
  for(const [id,limit] of Object.entries(WBA_FIELD_LIMITS_V71)){const el=document.querySelector(`[data-field="${CSS.escape(id)}"]`);if(el)wbaCounterV71(el,limit)}
  document.querySelectorAll('[data-table]').forEach(el=>{const limit=WBA_TABLE_LIMITS_V71[el.dataset.table]?.[el.dataset.col];if(limit)wbaCounterV71(el,limit)});
  const period=document.querySelector('[data-field="wba_period_end"]');if(period){period.placeholder='MM.JJJJ';period.inputMode='numeric'}
  const postal=document.querySelector('[data-field="wba_postal"]');if(postal){postal.inputMode='numeric';postal.pattern='[0-9]{5}'}
  const bg=document.querySelector('[data-field="wba_bg_number"]');if(bg)bg.autocomplete='off';
  document.querySelectorAll('[data-table][type="number"], [data-field^="wba_"][type="number"]').forEach(el=>{el.min='0';el.step='0.01';el.inputMode='decimal'});
}
const bindReportInputsBeforeV71=bindReportInputs;
bindReportInputs=function(){bindReportInputsBeforeV71();enhanceWbaControlsV71()};
function wbaDateValidV71(v){if(!v)return true;const s=String(v).trim();if(/^\d{4}-\d{2}-\d{2}$/.test(s)){const d=new Date(s+'T00:00:00');return !Number.isNaN(d.getTime())}const m=s.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);if(!m)return false;const d=new Date(+m[3],+m[2]-1,+m[1]);return d.getFullYear()==+m[3]&&d.getMonth()==+m[2]-1&&d.getDate()==+m[1]}
function wbaMoneyNumberV71(v){if(v===null||v===undefined||String(v).trim()==='')return null;let s=String(v).trim().replace(/\s|€/g,'');if(s.includes(',')&&s.includes('.'))s=s.replace(/\./g,'').replace(',','.');else if(s.includes(','))s=s.replace(',','.');const n=Number(s);return Number.isFinite(n)?n:NaN}
function wbaLengthWarningsV71(reportId){const out=[];for(const [id,max] of Object.entries(WBA_FIELD_LIMITS_V71)){const v=String(reportFieldValue(reportId,id)||'');if(v.length>max)out.push(`${schemaField(id,reportId)?.label||id}: ${v.length} Zeichen; empfohlen sind höchstens ${max}.`)}for(const [tableId,limits] of Object.entries(WBA_TABLE_LIMITS_V71)){const field=schemaField(tableId,reportId),rows=officialStructuredRows(reportFieldValue(reportId,tableId),OFFICIAL_STRUCTURED_TABLES[field?.tableKey]);rows.forEach((row,i)=>Object.entries(limits).forEach(([col,max])=>{const v=String(row?.[col]||'');if(v.length>max)out.push(`${field?.label||tableId}, Zeile ${i+1}: „${col}“ ist mit ${v.length} Zeichen länger als empfohlen (${max}).`)}))}return out}
const officialTemplateDiagnosticsBeforeV71=officialTemplateDiagnostics;
officialTemplateDiagnostics=function(reportId){const d=officialTemplateDiagnosticsBeforeV71(reportId);if(reportId!=='citizen_benefit_continuation')return d;const w=d.formatWarnings;
  w.push(...wbaLengthWarningsV71(reportId));
  const dateIds=['wba_birth_date','wba_applicant_date','wba_guardian_date'];for(const id of dateIds){const v=reportFieldValue(reportId,id);if(v&&!wbaDateValidV71(v))w.push(`${schemaField(id,reportId)?.label||id}: ungültiges Datum.`)}
  for(const tableId of Object.keys(WBA_TABLE_LIMITS_V71)){const field=schemaField(tableId,reportId),def=OFFICIAL_STRUCTURED_TABLES[field?.tableKey],rows=officialStructuredRows(reportFieldValue(reportId,tableId),def);rows.forEach((r,i)=>Object.entries(r||{}).forEach(([k,v])=>{if(/date$/i.test(k)||/birthDate|changeDate|paymentDate/i.test(k)){if(v&&!wbaDateValidV71(v))w.push(`${field?.label||tableId}, Zeile ${i+1}: ungültiges Datum in „${k}“.`)}if(k==='amount'){const n=wbaMoneyNumberV71(v);if(Number.isNaN(n)||n<0)w.push(`${field?.label||tableId}, Zeile ${i+1}: ungültiger oder negativer Betrag.`);else if(n>999999.99)w.push(`${field?.label||tableId}, Zeile ${i+1}: ungewöhnlich hoher Betrag.`)}}))}
  const moneyIds=['wba_basic_rent','wba_service_costs','wba_heating_costs','wba_other_housing_costs','wba_inclusive_rent','wba_owner_area'];for(const id of moneyIds){const v=reportFieldValue(reportId,id);if(!isEmpty(v)){const n=wbaMoneyNumberV71(v);if(Number.isNaN(n)||n<0)w.push(`${schemaField(id,reportId)?.label||id}: ungültiger oder negativer Wert.`)}}
  const needs=String(reportFieldValue(reportId,'wba_housing_needs')||'').toLowerCase(),type=String(reportFieldValue(reportId,'wba_housing_type')||''),rentIds=['wba_basic_rent','wba_service_costs','wba_heating_costs','wba_other_housing_costs','wba_inclusive_rent'],hasRent=rentIds.some(id=>!isEmpty(reportFieldValue(reportId,id))),ownerArea=!isEmpty(reportFieldValue(reportId,'wba_owner_area')),ownerCosts=reportFieldValue(reportId,'wba_owner_costs'),hasOwner=ownerArea||(Array.isArray(ownerCosts)&&ownerCosts.length>0);
  if(needs==='nein'&&(hasRent||hasOwner||type))w.push('Unterkunft und Heizung wurde mit „nein“ beantwortet, obwohl Wohnkosten oder Wohnform eingetragen sind.');
  if(needs==='ja'&&!type)w.push('Bei bestehenden Bedarfen für Unterkunft und Heizung fehlt die Auswahl „Miete“ oder „Eigentum“.');
  if(type==='Miete / sonstiges Wohnverhältnis'&&hasOwner)w.push('Wohnform „Miete“ ist gewählt, gleichzeitig sind Angaben zum Wohneigentum vorhanden.');
  if(type==='Eigentum'&&hasRent)w.push('Wohnform „Eigentum“ ist gewählt, gleichzeitig sind Mietkosten eingetragen.');
  if(!isEmpty(reportFieldValue(reportId,'wba_inclusive_rent'))&&rentIds.slice(0,4).some(id=>!isEmpty(reportFieldValue(reportId,id))))w.push('Pauschal-/Inklusivmiete sollte nicht gleichzeitig mit einzelnen Mietkostenbestandteilen eingetragen werden.');
  const other=String(reportFieldValue(reportId,'wba_other_income')||'').toLowerCase(),otherText=String(reportFieldValue(reportId,'wba_other_income_details')||'').trim();if(other==='ja'&&!otherText)w.push('Andere Einnahmen: „ja“ ausgewählt, aber die Art der Einnahmen fehlt.');if(other==='nein'&&otherText)w.push('Andere Einnahmen sind beschrieben, obwohl „nein“ ausgewählt ist.');
  const foreseeable=reportFieldValue(reportId,'wba_foreseeable_changes'),foreseeText=String(reportFieldValue(reportId,'wba_foreseeable_details')||'').trim();if(Array.isArray(foreseeable)&&foreseeable.length&&!foreseeText)w.push('Absehbare Änderungen wurden ausgewählt, aber noch nicht erläutert.');if((!Array.isArray(foreseeable)||!foreseeable.length)&&foreseeText)w.push('Absehbare Änderungen sind erläutert, aber keine Kategorie wurde ausgewählt.');
  if(isEmpty(reportFieldValue(reportId,'wba_applicant_date'))&&isEmpty(reportFieldValue(reportId,'wba_guardian_date')))w.push('Es ist noch kein Unterschriftsdatum eingetragen.');
  d.ready=d.ready&&d.invalidPdfNames.length===0;return d};
const setPdfTextBeforeV71=setPdfText;
setPdfText=function(form,name,value,log){if(value===undefined||value===null||String(value).trim()==='')return;try{const f=form.getTextField(name);let text;if(/^numf/.test(name)){const n=wbaMoneyNumberV71(value);text=Number.isFinite(n)?n.toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2}):String(value).trim()}else if(/^date/.test(name))text=normalizePdfDate(value);else text=String(value).trim();f.setText(text);const len=text.length;if(typeof f.setFontSize==='function'){let size=9;if(len>120)size=5.5;else if(len>75)size=6;else if(len>45)size=7;else if(len>28)size=8;try{f.setFontSize(size)}catch(e){}}log.filled.push(name)}catch(e){log.missing.push(name)}};


/* Version 0.73 – vollständige technische Feldinventur und erweiterte HA-Zuordnung */
const HA_PDF_FIELD_INVENTORY_V72=[{"name":"txtfPersonVorname","type":"Tx","options":[]},{"name":"txtfPersonNachname","type":"Tx","options":[]},{"name":"datePersonGebDatum","type":"Tx","options":[]},{"name":"txtfPersonGebName","type":"Tx","options":[]},{"name":"txtfPersonGebOrt","type":"Tx","options":[]},{"name":"txtfPersonGebLand","type":"Tx","options":[]},{"name":"txtfPersonStaat","type":"Tx","options":[]},{"name":"chbxMaennlich","type":"Btn","options":[]},{"name":"chbxWeiblich","type":"Btn","options":[]},{"name":"chbxDivers","type":"Btn","options":[]},{"name":"chbxKeineAngabe","type":"Btn","options":[]},{"name":"txtfPersonStr","type":"Tx","options":[]},{"name":"txtfPersonHausNr","type":"Tx","options":[]},{"name":"txtfPersonPlz","type":"Tx","options":[]},{"name":"txtfPersonOrt","type":"Tx","options":[]},{"name":"txtfPersonPostfach","type":"Tx","options":[]},{"name":"txtfPersonTel","type":"Tx","options":[]},{"name":"rbtnWohnsitz","type":"Btn","options":["ja","nein"]},{"name":"txtareaWohnhaft","type":"Tx","options":[]},{"name":"txtfKonto","type":"Tx","options":[]},{"name":"txtfKontoIBAN","type":"Tx","options":[]},{"name":"txtareaKontoGrund","type":"Tx","options":[]},{"name":"chbxRVNrVorhanden","type":"Btn","options":[]},{"name":"txtfRVNr","type":"Tx","options":[]},{"name":"chbxRVNrKeine","type":"Btn","options":[]},{"name":"chbxRVNrBeantragt","type":"Btn","options":[]},{"name":"numfStIDNr","type":"Tx","options":[]},{"name":"rbtnBetreuer","type":"Btn","options":["ja, fuegen Sie die Bestellungsurkunde, die Vollmacht oder den Betreuerausweis bei","nein"]},{"name":"rbtnAufenthalt","type":"Btn","options":["ja, fuegen Sie den Aufenthaltstitel bei","nein"]},{"name":"rbtnAsylbLG","type":"Btn","options":["ja, fuegen Sie einen Nachweis ueber den aufenthaltsrechtlichen Status und den Bescheid bei","nein"]},{"name":"dateAsylbLG","type":"Tx","options":[]},{"name":"txtfAZRNr","type":"Tx","options":[]},{"name":"rbtnKostenUebernahme","type":"Btn","options":["ja, fuegen Sie die Verpflichtungserklaerung oder einen anderen Nachweis bei","nein"]},{"name":"txtfNatIDNr","type":"Tx","options":[]},{"name":"chbxBUEGSofort","type":"Btn","options":[]},{"name":"chbxBUEGSpaeter","type":"Btn","options":[]},{"name":"dateBUEGSpaeter","type":"Tx","options":[]},{"name":"dateEinreise","type":"Tx","options":[]},{"name":"chbxFamStandLedig","type":"Btn","options":[]},{"name":"chbxFamStandVerheiratet","type":"Btn","options":[]},{"name":"chbxFamStandVerwitwet","type":"Btn","options":[]},{"name":"chbxFamStandEingetragen","type":"Btn","options":[]},{"name":"chbxFamStandGetrennt","type":"Btn","options":[]},{"name":"chbxFamStandGeschieden","type":"Btn","options":[]},{"name":"chbxFamStandAufgehoben","type":"Btn","options":[]},{"name":"dateGetrennt","type":"Tx","options":[]},{"name":"rtbnErwerbsfaehig","type":"Btn","options":["ja","nein"]},{"name":"rbtnAlleinerziehend","type":"Btn","options":["ja","nein"]},{"name":"rbtnSchwanger","type":"Btn","options":["ja","nein"]},{"name":"dateEntbindung","type":"Tx","options":[]},{"name":"rbtnElternAusserhalb","type":"Btn","options":["ja, fuellen Sie die Anlage UH3 aus","nein"]},{"name":"rbtnSchueler","type":"Btn","options":["ja, fuegen Sie Nachweise bei","nein - weiter mit 42"]},{"name":"rbtnKostenBuecher","type":"Btn","options":["ja, fuegen Sie Nachweise bei","nein"]},{"name":"rbtnAusbildungUneterkunft","type":"Btn","options":["ja","nein"]},{"name":"rbtnLeistungAndere","type":"Btn","options":["ja","nein"]},{"name":"chbxLeistungBafoeg","type":"Btn","options":[]},{"name":"chbxLeistungBAB","type":"Btn","options":[]},{"name":"chbxLeistungWohngeld","type":"Btn","options":[]},{"name":"chbxLeistungArbeitslosengeld","type":"Btn","options":[]},{"name":"chbxLeistungRente","type":"Btn","options":[]},{"name":"chbxLeistungKRG","type":"Btn","options":[]},{"name":"chbxLeistungKG","type":"Btn","options":[]},{"name":"chbxLeistungKIZ","type":"Btn","options":[]},{"name":"chbxLeistungSonstiges","type":"Btn","options":[]},{"name":"txtfLeistungSonstiges","type":"Tx","options":[]},{"name":"rbtnMEB","type":"Btn","options":["ja, fuellen Sie auch die Anlage MEB aus","nein"]},{"name":"rbtnBehinderung","type":"Btn","options":["ja","nein - weiter mit 47"]},{"name":"rbtnLeistungTeilhabe","type":"Btn","options":["ja, fuegen Sie den Bescheid bei","nein"]},{"name":"rbtnBB","type":"Btn","options":["ja, fuellen Sie auch die Anlage BB aus","nein"]},{"name":"rbtnStationaer","type":"Btn","options":["ja","nein"]},{"name":"txtfStationaerArt","type":"Tx","options":[]},{"name":"dateStationaerVon","type":"Tx","options":[]},{"name":"dateStationaerBis","type":"Tx","options":[]},{"name":"rbtnBUEG","type":"Btn","options":["ja","nein"]},{"name":"txtfLeistungArt","type":"Tx","options":[]},{"name":"dateLeistungVon","type":"Tx","options":[]},{"name":"dateLeistungBis","type":"Tx","options":[]},{"name":"txtfTraegerName","type":"Tx","options":[]},{"name":"txtfTraegerStr","type":"Tx","options":[]},{"name":"txtfTraegerHausNr","type":"Tx","options":[]},{"name":"txtfTraegerPlz","type":"Tx","options":[]},{"name":"txtfTraegerOrt","type":"Tx","options":[]},{"name":"rbtnAngestellt","type":"Btn","options":["ja","nein - weiter mit 67"]},{"name":"dateBeschaeftigtVon","type":"Tx","options":[]},{"name":"dateBeschaeftigtBis","type":"Tx","options":[]},{"name":"dateBeschaeftigt2Von","type":"Tx","options":[]},{"name":"dateBeschaeftigt2Bis","type":"Tx","options":[]},{"name":"rbtnLohnanspruch","type":"Btn","options":["ja","nein - weiter mit 67"]},{"name":"txtfAGName","type":"Tx","options":[]},{"name":"txtfAGStr","type":"Tx","options":[]},{"name":"txtfAGHausNr","type":"Tx","options":[]},{"name":"txtfAGPlz","type":"Tx","options":[]},{"name":"txtfAGOrt","type":"Tx","options":[]},{"name":"rbtnSelbstaendig","type":"Btn","options":["ja","nein"]},{"name":"rbtnEntgeltersatz","type":"Btn","options":["ja","nein - weiter mit 71"]},{"name":"txtfEntgeltersatz","type":"Tx","options":[]},{"name":"dateEntgeltersatzVon","type":"Tx","options":[]},{"name":"dateEntgeltersatzBis","type":"Tx","options":[]},{"name":"rbtnWehrdienst","type":"Btn","options":["ja","nein"]},{"name":"rbtnPflege","type":"Btn","options":["ja","nein"]},{"name":"txtareaLebensunterhalt","type":"Tx","options":[]},{"name":"rbtnAnspruchDritte","type":"Btn","options":["ja, fuegen Sie einen Nachweis ueber den Anspruch bei","nein"]},{"name":"rbtnSchadenDritte","type":"Btn","options":["ja, fuellen Sie auch die Anlage UF aus","nein"]},{"name":"rbtnKVPV","type":"Btn","options":["ja","nein"]},{"name":"txtfKV","type":"Tx","options":[]},{"name":"rbtnPKV","type":"Btn","options":["ja, fuellen Sie auch die Anlage SV aus","nein"]},{"name":"rbtnWohnsituation","type":"Btn","options":["ja - weiter mit 81","nein"]},{"name":"chbxWohnenEhegatte","type":"Btn","options":[]},{"name":"chbxWohnenKind","type":"Btn","options":[]},{"name":"chbxWohnenKindU15","type":"Btn","options":[]},{"name":"chbxWohnenEltern","type":"Btn","options":[]},{"name":"chbxWohnenVerwandte","type":"Btn","options":[]},{"name":"chbxWohnenSonstige","type":"Btn","options":[]},{"name":"rbtnBedarfUnterkunft","type":"Btn","options":["ja, fuellen Sie auch die Anlage KDU aus","nein"]},{"name":"dateUnterschriftPerson","type":"Tx","options":[]},{"name":"dateUnterschriftBetreuer","type":"Tx","options":[]}];

(function configureHauptantragV72(){
  const sections=SCHEMAS.citizen_benefit_initial?.sections||[];
  const byTitle=t=>sections.find(x=>x.title===t);
  const find=id=>sections.flatMap(x=>x.fields).find(x=>x.id===id);
  const add=(title,field,afterId)=>{const sec=byTitle(title);if(!sec||find(field.id))return;const i=afterId?sec.fields.findIndex(x=>x.id===afterId):-1;if(i>=0)sec.fields.splice(i+1,0,field);else sec.fields.push(field)};
  const replace=(id,props)=>{const f=find(id);if(f)Object.assign(f,props)};

  add('Bankverbindung und Identifikationsnummern',{id:'ha_ssn_status',label:'Status der Renten-/Sozialversicherungsnummer',type:'select',options:['','vorhanden','nicht vorhanden','beantragt']},'ha_social_security_status');
  add('D. Aktuelle Lebenssituation',{id:'ha_other_benefits_yesno',label:'Andere Leistungen beantragt oder beabsichtigt?',type:'select',options:['','ja','nein']},'ha_away_training');
  add('D. Aktuelle Lebenssituation',{id:'ha_other_benefits_other',label:'Sonstige beantragte oder beabsichtigte Leistung',type:'text'},'ha_other_benefits');
  add('D. Aktuelle Lebenssituation',{id:'ha_institution_from',label:'Stationärer Aufenthalt von',type:'date'},'ha_institution_type');
  add('D. Aktuelle Lebenssituation',{id:'ha_institution_to',label:'Stationärer Aufenthalt bis',type:'date'},'ha_institution_from');

  replace('ha_previous_benefits',{label:'In den letzten drei Jahren Bürgergeld oder Sozialhilfe beantragt / bezogen?',type:'select',options:['','ja','nein']});
  replace('ha_previous_benefit_details',{label:'Frühere Leistung: Art, Zeitraum und Leistungsträger',type:'officialTable',tableKey:'haPreviousBenefit',full:true,hint:'Die amtliche Vorlage bietet einen Eintrag mit Leistung, Zeitraum und Anschrift des Leistungsträgers.'});
  add('E. Bisherige Lebenssituation',{id:'ha_employed_history_yesno',label:'In den letzten fünf Jahren abhängig beschäftigt?',type:'select',options:['','ja','nein']},'ha_previous_benefit_details');
  replace('ha_employment_history',{label:'Beschäftigungszeiträume der letzten fünf Jahre',type:'officialTable',tableKey:'haEmploymentPeriods',full:true,hint:'Bis zu zwei Beschäftigungszeiträume entsprechend der amtlichen Vorlage.'});
  replace('ha_wage_claim_details',{label:'Arbeitgeber bei ausstehenden Lohnansprüchen',type:'officialTable',tableKey:'haEmployerClaim',full:true});
  add('E. Bisherige Lebenssituation',{id:'ha_replacement_benefits_yesno',label:'Entgeltersatzleistungen bezogen?',type:'select',options:['','ja','nein']},'ha_self_employed_history');
  replace('ha_replacement_benefits',{label:'Entgeltersatzleistung und Zeitraum',type:'officialTable',tableKey:'haReplacementBenefit',full:true});
  replace('ha_household_members',{label:'Mit welchen Personen wohnen Sie zusammen?',type:'checks',options:['Ehepartner/in oder Lebenspartner/in','Kind ab 15 Jahren','Kind unter 15 Jahren','Elternteil / Eltern','andere verwandte oder verschwägerte Person','sonstige Person'],full:true,hint:'Für weitere Personen fordert das Jobcenter die jeweils passende Anlage an.'});

  OFFICIAL_STRUCTURED_TABLES.haPreviousBenefit={maxRows:1,addLabel:'Eintrag ergänzen',columns:[
    {key:'benefitType',label:'Art der Leistung',type:'text'},{key:'from',label:'von',type:'date'},{key:'to',label:'bis',type:'date'},
    {key:'provider',label:'Leistungsträger',type:'text',combo:'sd_institution'},{key:'street',label:'Straße',type:'text'},{key:'houseNo',label:'Hausnr.',type:'text',combo:'sd_hausnummer'},{key:'postal',label:'PLZ',type:'text',combo:'sd_plz'},{key:'city',label:'Ort',type:'text',combo:'sd_ort'}
  ]};
  OFFICIAL_STRUCTURED_TABLES.haEmploymentPeriods={maxRows:2,addLabel:'Beschäftigungszeitraum ergänzen',columns:[
    {key:'from',label:'beschäftigt von',type:'date'},{key:'to',label:'bis',type:'date'}
  ]};
  OFFICIAL_STRUCTURED_TABLES.haEmployerClaim={maxRows:1,addLabel:'Arbeitgeber ergänzen',columns:[
    {key:'name',label:'Arbeitgeber/in',type:'text'},{key:'street',label:'Straße',type:'text'},{key:'houseNo',label:'Hausnr.',type:'text',combo:'sd_hausnummer'},{key:'postal',label:'PLZ',type:'text',combo:'sd_plz'},{key:'city',label:'Ort',type:'text',combo:'sd_ort'}
  ]};
  OFFICIAL_STRUCTURED_TABLES.haReplacementBenefit={maxRows:1,addLabel:'Leistung ergänzen',columns:[
    {key:'type',label:'Art der Entgeltersatzleistung',type:'text'},{key:'from',label:'von',type:'date'},{key:'to',label:'bis',type:'date'}
  ]};

  Object.assign(OFFICIAL_FIELD_MAPS.citizen_benefit_initial,{
    ha_other_benefits_other:'txtfLeistungSonstiges',ha_institution_from:'dateStationaerVon',ha_institution_to:'dateStationaerBis'
  });
  Object.assign(OFFICIAL_RADIO_MAPS.citizen_benefit_initial,{
    ha_other_benefits_yesno:['rbtnLeistungAndere'],ha_previous_benefits:['rbtnBUEG'],ha_employed_history_yesno:['rbtnAngestellt'],
    ha_replacement_benefits_yesno:['rbtnEntgeltersatz'],ha_service:['rbtnWehrdienst'],ha_accident:['rbtnSchadenDritte'],
    ha_statutory_insurance:['rbtnKVPV'],ha_private_insurance:['rbtnPKV'],ha_housing_needs:['rbtnBedarfUnterkunft']
  });
  OFFICIAL_CHECK_MAPS.citizen_benefit_initial.ha_ssn_status={
    'vorhanden':'chbxRVNrVorhanden','nicht vorhanden':'chbxRVNrKeine','beantragt':'chbxRVNrBeantragt'
  };
  OFFICIAL_CHECK_MAPS.citizen_benefit_initial.ha_household_members={
    'Ehepartner/in oder Lebenspartner/in':'chbxWohnenEhegatte','Kind ab 15 Jahren':'chbxWohnenKind','Kind unter 15 Jahren':'chbxWohnenKindU15',
    'Elternteil / Eltern':'chbxWohnenEltern','andere verwandte oder verschwägerte Person':'chbxWohnenVerwandte','sonstige Person':'chbxWohnenSonstige'
  };
  OFFICIAL_TABLE_MAPS.citizen_benefit_initial={
    ha_previous_benefit_details:{maxRows:1,columns:{benefitType:['txtfLeistungArt'],from:['dateLeistungVon'],to:['dateLeistungBis'],provider:['txtfTraegerName'],street:['txtfTraegerStr'],houseNo:['txtfTraegerHausNr'],postal:['txtfTraegerPlz'],city:['txtfTraegerOrt']}},
    ha_employment_history:{maxRows:2,columns:{from:['dateBeschaeftigtVon','dateBeschaeftigt2Von'],to:['dateBeschaeftigtBis','dateBeschaeftigt2Bis']}},
    ha_wage_claim_details:{maxRows:1,columns:{name:['txtfAGName'],street:['txtfAGStr'],houseNo:['txtfAGHausNr'],postal:['txtfAGPlz'],city:['txtfAGOrt']}},
    ha_replacement_benefits:{maxRows:1,columns:{type:['txtfEntgeltersatz'],from:['dateEntgeltersatzVon'],to:['dateEntgeltersatzBis']}}
  };
  Object.assign(OFFICIAL_FIELD_MAPS.citizen_benefit_initial,{ha_livelihood:'txtareaLebensunterhalt'});
  const cfg=OFFICIAL_TEMPLATE_REGISTRY.citizen_benefit_initial;if(cfg){cfg.mappingVersion=2;cfg.status='field-inventory-complete';cfg.tested=false;cfg.ready=true;cfg.note='116 AcroForm-Felder inventarisiert; Zuordnung und Plausibilitätsprüfung erweitert.'}
})();

const officialTemplateDiagnosticsBeforeV72=officialTemplateDiagnostics;
officialTemplateDiagnostics=function(reportId){
  const d=officialTemplateDiagnosticsBeforeV72(reportId);if(reportId!=='citizen_benefit_initial')return d;
  const invNames=new Set(HA_PDF_FIELD_INVENTORY_V72.map(x=>x.name)),mapped=officialMappedPdfFieldNames(reportId);
  d.inventory=HA_PDF_FIELD_INVENTORY_V72;d.invalidPdfNames=[...mapped].filter(x=>!invNames.has(x));d.pdfUnused=HA_PDF_FIELD_INVENTORY_V72.filter(x=>!mapped.has(x.name)).map(x=>x.name);
  const v=id=>reportFieldValue(reportId,id),w=d.formatWarnings;
  const dates=['ha_birth_date','ha_asylum_until','ha_start_date','ha_entry_date','ha_marital_since','ha_due_date','ha_institution_from','ha_institution_to','ha_applicant_date','ha_guardian_date'];
  for(const id of dates)if(v(id)&&!wbaDateValidV71(v(id)))w.push(`${schemaField(id,reportId)?.label||id}: ungültiges Datum.`);
  if(v('ha_start_type')==='ab einem späteren Zeitpunkt'&&!v('ha_start_date'))w.push('Bei einem späteren Leistungsbeginn fehlt das Datum.');
  if(v('ha_pregnant')==='ja'&&!v('ha_due_date'))w.push('Bei Schwangerschaft fehlt der voraussichtliche Entbindungstermin.');
  if(v('ha_institution')==='ja'&&!v('ha_institution_type'))w.push('Bei stationärem Aufenthalt fehlt die Art der Einrichtung.');
  if(v('ha_previous_benefits')==='ja'&&isEmpty(v('ha_previous_benefit_details')))w.push('Frühere Bürgergeld-/Sozialhilfeleistungen wurden bejaht, aber nicht näher angegeben.');
  if(v('ha_employed_history_yesno')==='ja'&&isEmpty(v('ha_employment_history')))w.push('Frühere Beschäftigung wurde bejaht, aber es fehlt mindestens ein Zeitraum.');
  if(v('ha_wage_claims')==='ja'&&isEmpty(v('ha_wage_claim_details')))w.push('Ausstehende Lohnansprüche wurden bejaht, aber Arbeitgeberdaten fehlen.');
  if(v('ha_replacement_benefits_yesno')==='ja'&&isEmpty(v('ha_replacement_benefits')))w.push('Entgeltersatzleistungen wurden bejaht, aber Art und Zeitraum fehlen.');
  if(v('ha_lives_alone')==='nein'&&isEmpty(v('ha_household_members')))w.push('Die Person wohnt nicht allein, aber es wurde keine Personengruppe ausgewählt.');
  if(v('ha_other_benefits_yesno')==='ja'&&isEmpty(v('ha_other_benefits')))w.push('Andere Leistungen wurden bejaht, aber keine Leistungsart ausgewählt.');
  if(Array.isArray(v('ha_other_benefits'))&&v('ha_other_benefits').includes('Sonstiges')&&!v('ha_other_benefits_other'))w.push('Bei „Sonstiges“ fehlt die Bezeichnung der beantragten Leistung.');
  if(!/^(|[A-Z]{2}\d{20})$/i.test(String(v('ha_iban')||'').replace(/\s/g,'')))w.push('Die IBAN hat kein plausibles Format.');
  if(v('ha_postal')&&!/^\d{5}$/.test(String(v('ha_postal')).trim()))w.push('Die Postleitzahl sollte fünf Ziffern enthalten.');
  if(isEmpty(v('ha_applicant_date'))&&isEmpty(v('ha_guardian_date')))w.push('Es ist noch kein Unterschriftsdatum eingetragen.');
  d.ready=d.invalidPdfNames.length===0;return d
};

const HA_FIELD_LIMITS_V72={ha_first_name:40,ha_last_name:40,ha_birth_date:10,ha_birth_name:40,ha_birth_place:35,ha_birth_country:35,ha_nationality:30,ha_street:45,ha_house_no:12,ha_postal:5,ha_city:35,ha_postbox:50,ha_phone:30,ha_account_holder:55,ha_iban:34,ha_social_security_status:25,ha_tax_id:20,ha_azr:25,ha_national_id:35,ha_other_benefits_other:55,ha_institution_type:60,ha_health_insurer:55};
function enhanceHaControlsV72(){if(currentReport!=='citizen_benefit_initial')return;for(const [id,n] of Object.entries(HA_FIELD_LIMITS_V72)){const el=document.querySelector(`[data-field="${CSS.escape(id)}"]`);if(el)wbaCounterV71(el,n)}const plz=document.querySelector('[data-field="ha_postal"]');if(plz){plz.inputMode='numeric';plz.pattern='[0-9]{5}'}const iban=document.querySelector('[data-field="ha_iban"]');if(iban){iban.autocomplete='off';iban.spellcheck=false}}
const bindReportInputsBeforeV72=bindReportInputs;bindReportInputs=function(){bindReportInputsBeforeV72();enhanceHaControlsV72()};


/* Version 0.73 – HA-Feldnamen korrigiert, Diagnose stabilisiert und Sonderfälle geprüft */
(function configureHauptantragV73(){
  const fields=OFFICIAL_FIELD_MAPS.citizen_benefit_initial||{};
  if(fields.ha_health_insurer==='txtfKVName')fields.ha_health_insurer='txtfKV';
  const radios=OFFICIAL_RADIO_MAPS.citizen_benefit_initial||{};
  if(Array.isArray(radios.ha_self_employed_history))radios.ha_self_employed_history=radios.ha_self_employed_history.map(n=>n==='rbtnSelbststaendig'?'rbtnSelbstaendig':n);
  const sections=SCHEMAS.citizen_benefit_initial?.sections||[];
  for(const sec of sections)sec.fields=sec.fields.filter(f=>f.id!=='ha_institution_period');
  const cfg=OFFICIAL_TEMPLATE_REGISTRY.citizen_benefit_initial;
  if(cfg){cfg.mappingVersion=3;cfg.status='validated-mapping';cfg.tested=true;cfg.pdfFieldCount=116;cfg.note='Alle 116 AcroForm-Felder technisch geprüft; Feldnamen und Optionswerte validiert.'}
})();

const officialTemplateDiagnosticsBeforeV73=officialTemplateDiagnostics;
officialTemplateDiagnostics=function(reportId){
  if(reportId!=='citizen_benefit_initial')return officialTemplateDiagnosticsBeforeV73(reportId);
  const cfg=OFFICIAL_TEMPLATE_REGISTRY[reportId],schema=allSchemaFields(reportId),mappedIds=officialMappedAppFieldIds(reportId);
  const mappedPdfList=[...officialMappedPdfFieldNames(reportId)],mappedPdfSet=new Set(mappedPdfList),inv=HA_PDF_FIELD_INVENTORY_V72||[],invSet=new Set(inv.map(x=>x.name));
  const ignored=new Set(['ha_attachments','ha_attachments_other']);
  const requiredMissing=schema.filter(f=>f.required&&isEmpty(reportFieldValue(reportId,f.id))).map(f=>f.label);
  const filledUnmapped=schema.filter(f=>!ignored.has(f.id)&&!mappedIds.has(f.id)&&!isEmpty(reportFieldValue(reportId,f.id))).map(f=>f.label);
  const schemaUnmapped=schema.filter(f=>!ignored.has(f.id)&&!mappedIds.has(f.id)).map(f=>f.id);
  const invalidPdfNames=mappedPdfList.filter(x=>!invSet.has(x));
  const pdfUnused=inv.filter(x=>!mappedPdfSet.has(x.name)).map(x=>x.name);
  const formatWarnings=[];
  const v=id=>reportFieldValue(reportId,id),yn=x=>String(x||'').toLowerCase();
  const dates=['ha_birth_date','ha_asylum_until','ha_start_date','ha_entry_date','ha_marital_since','ha_due_date','ha_institution_from','ha_institution_to','ha_applicant_date','ha_guardian_date'];
  for(const id of dates)if(v(id)&&!wbaDateValidV71(v(id)))formatWarnings.push(`${schemaField(id,reportId)?.label||id}: ungültiges Datum.`);
  const range=(a,b,label)=>{if(v(a)&&v(b)){const pa=wbaParseDateV71(v(a)),pb=wbaParseDateV71(v(b));if(pa&&pb&&pa>pb)formatWarnings.push(`${label}: Das Von-Datum liegt nach dem Bis-Datum.`)}};
  range('ha_institution_from','ha_institution_to','Stationärer Aufenthalt');
  const tableRange=(id,label)=>{for(const [i,r] of officialTableRowsForExport(reportId,id).entries()){const a=wbaParseDateV71(r.from),b=wbaParseDateV71(r.to);if(a&&b&&a>b)formatWarnings.push(`${label}, Zeile ${i+1}: Das Von-Datum liegt nach dem Bis-Datum.`)}};
  tableRange('ha_previous_benefit_details','Frühere Leistung');tableRange('ha_employment_history','Beschäftigung');tableRange('ha_replacement_benefits','Entgeltersatzleistung');
  if(v('ha_start_type')==='ab einem späteren Zeitpunkt'&&!v('ha_start_date'))formatWarnings.push('Bei einem späteren Leistungsbeginn fehlt das Datum.');
  if(yn(v('ha_pregnant'))==='ja'&&!v('ha_due_date'))formatWarnings.push('Bei Schwangerschaft fehlt der voraussichtliche Entbindungstermin.');
  if(yn(v('ha_institution'))==='ja'&&(!v('ha_institution_type')||!v('ha_institution_from')))formatWarnings.push('Beim stationären Aufenthalt fehlen Art der Einrichtung oder Beginn.');
  if(yn(v('ha_institution'))==='nein'&&(v('ha_institution_type')||v('ha_institution_from')||v('ha_institution_to')))formatWarnings.push('Angaben zum stationären Aufenthalt sind vorhanden, obwohl „nein“ ausgewählt ist.');
  const tableChecks=[['ha_previous_benefits','ha_previous_benefit_details','Frühere Leistungen'],['ha_employed_history_yesno','ha_employment_history','Frühere Beschäftigung'],['ha_wage_claims','ha_wage_claim_details','Ausstehende Lohnansprüche'],['ha_replacement_benefits_yesno','ha_replacement_benefits','Entgeltersatzleistungen']];
  for(const [answer,table,label] of tableChecks){const has=officialTableRowsForExport(reportId,table).length>0,a=yn(v(answer));if(a==='ja'&&!has)formatWarnings.push(`${label}: „ja“ ausgewählt, aber keine Detailangaben vorhanden.`);if(a==='nein'&&has)formatWarnings.push(`${label}: Detailangaben vorhanden, obwohl „nein“ ausgewählt ist.`)}
  if(yn(v('ha_lives_alone'))==='nein'&&isEmpty(v('ha_household_members')))formatWarnings.push('Die Person wohnt nicht allein, aber es wurde keine Personengruppe ausgewählt.');
  if(yn(v('ha_lives_alone'))==='ja'&&!isEmpty(v('ha_household_members')))formatWarnings.push('Personengruppen sind ausgewählt, obwohl die Person allein wohnt.');
  if(yn(v('ha_other_benefits_yesno'))==='ja'&&isEmpty(v('ha_other_benefits')))formatWarnings.push('Andere Leistungen wurden bejaht, aber keine Leistungsart ausgewählt.');
  if(Array.isArray(v('ha_other_benefits'))&&v('ha_other_benefits').includes('Sonstiges')&&!v('ha_other_benefits_other'))formatWarnings.push('Bei „Sonstiges“ fehlt die Bezeichnung der beantragten Leistung.');
  if(yn(v('ha_other_benefits_yesno'))==='nein'&&(!isEmpty(v('ha_other_benefits'))||v('ha_other_benefits_other')))formatWarnings.push('Leistungsarten sind angegeben, obwohl andere Leistungen verneint wurden.');
  if(v('ha_iban')&&!/^[A-Z]{2}\d{20}$/i.test(String(v('ha_iban')).replace(/\s/g,'')))formatWarnings.push('Die IBAN hat kein plausibles deutsches Format.');
  if(v('ha_tax_id')&&!/^\d{11}$/.test(String(v('ha_tax_id')).replace(/\s/g,'')))formatWarnings.push('Die steuerliche Identifikationsnummer sollte 11 Ziffern enthalten.');
  if(v('ha_postal')&&!/^\d{5}$/.test(String(v('ha_postal')).trim()))formatWarnings.push('Die Postleitzahl sollte fünf Ziffern enthalten.');
  if(isEmpty(v('ha_applicant_date'))&&isEmpty(v('ha_guardian_date')))formatWarnings.push('Es ist noch kein Unterschriftsdatum eingetragen.');
  return {cfg,schemaTotal:schema.filter(f=>!ignored.has(f.id)).length,mappedApp:[...mappedIds].filter(x=>!ignored.has(x)).length,mappedPdf:mappedPdfSet.size,pdfTotal:116,requiredMissing,filledUnmapped,schemaUnmapped,invalidPdfNames,pdfUnused,formatWarnings,ready:invalidPdfNames.length===0&&pdfUnused.length===0};
};
