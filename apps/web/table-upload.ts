import {careInvalid} from '@betreuungsbuero/contracts/care';
export async function tableUpload(request:Request){
 if(!request.body)throw careInvalid();const reader=request.body.getReader(),chunks:Uint8Array[]=[];let size=0;
 try{while(true){const r=await reader.read();if(r.done)break;size+=r.value.length;if(size>9*1024*1024){await reader.cancel();throw careInvalid('Die Datei ist zu groß.');}chunks.push(r.value);}}finally{reader.releaseLock();}
 return new Response(Buffer.concat(chunks),{headers:{'content-type':request.headers.get('content-type')!}}).formData();
}
