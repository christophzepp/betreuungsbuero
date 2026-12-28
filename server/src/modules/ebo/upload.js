'use strict';
const {budget,wrapper}=require('./limits');
const {check,InputError}=require('./exchange');
const TYPE='application/vnd.betreuungsbuero.ebo';
const HEADER=2*1024*1024;

// Vier Byte Länge (network byte order), kleines JSON mit Dateigrößen, dann Rohdaten.
// Nur die Serverroutine erzeugt die Buffer, nie ein vom Client gesetztes JSON-Merkmal.
async function readUpload(req,allowOriginal) {
  const size=Number(req.get('Content-Length'));
  const invalid='Unvollständige oder widersprüchliche Dateiübertragung.';
  check(!req.get('Content-Encoding') && Number.isSafeInteger(size) && size>4,invalid);
  check(size<=(allowOriginal?budget.maxOriginalBytes:budget.maxBytes)+HEADER+4,'Dateiübertragung zu groß.',413);
  let target=Buffer.alloc(4),stage=0,offset=0,body,index=0;
  // Keine Vorabreservierung aller Dateigrößen über unvollständige Requests.
  for await (const chunk of req.iterator({destroyOnReturn:false})) {
    for(let i=0;i<chunk.length;) {
      check(target,invalid);
      const n=chunk.copy(target,offset,i,Math.min(chunk.length,i+target.length-offset));
      offset+=n;i+=n;
      if(offset!==target.length)continue;
      offset=0;
      if(stage===0) {
        const length=target.readUInt32BE();
        check(length>0 && length<=HEADER && length<=size-4,invalid);
        target=Buffer.alloc(length); stage=1;continue;
      }
      if(stage===1) {
        try { body=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(target)); }
        catch {throw new InputError(invalid);}
        check(body && Array.isArray(body.files),invalid);
        check(body.files.length<=budget.maxFiles,'Höchstens 1.000 Dateien auswählen.',413);
        let total=0;
        for(const file of body.files) {
          check(file && typeof file.name==='string' && Number.isSafeInteger(file.size) && file.size>0,invalid);
          total+=file.size;
        }
        check(total+target.length+4===size,invalid);
        const wrapped=allowOriginal && body.files.length===1 && wrapper(body.files[0].name);
        check(total<=(wrapped?budget.maxOriginalBytes:budget.maxBytes),'Anlagen zu groß.',413);
        stage=2;
      } else {
        const file=body.files[index];
        body.files[index++]={name:file.name,bytes:target};
      }
      target=index<body.files.length?Buffer.allocUnsafeSlow(body.files[index].size):null;
    }
  }
  check(stage===2 && !target && !req.aborted,invalid);
  return body;
}
module.exports={TYPE,readUpload};
