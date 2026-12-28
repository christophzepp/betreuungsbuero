import {pdfExportStore,fileAnnotationStore} from '@betreuungsbuero/pdf/export-store';
import {uuidPattern} from '@betreuungsbuero/contracts';
const [directory,id,...extra]=process.argv.slice(2);
if(!directory||!id||(extra.length>1||extra.length===1&&extra[0]!=='--annotations')||!uuidPattern.test(id))throw new Error('PDF_REPLAY_ARGUMENTS: export-directory export-id [--annotations]');
// Read-only operator command; it never replaces an existing output or publishes case data.
const result=await (extra[0]==='--annotations'?fileAnnotationStore:pdfExportStore)(directory).replay(id,new AbortController().signal);
console.log(JSON.stringify(result,null,2));
