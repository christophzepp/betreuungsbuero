'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {Readable}=require('node:stream');
const {readUpload}=require('../src/modules/ebo/upload');

function encode(body,...parts) {
  const header=Buffer.isBuffer(body)?body:Buffer.from(JSON.stringify(body));
  const prefix=Buffer.alloc(4);
  prefix.writeUInt32BE(header.length);
  return Buffer.concat([prefix,header,...parts]);
}
function request(b,headers={},divide=false) {
  const stream=Readable.from(divide?Array.from(b,v=>Buffer.from([v])):[b]);
  const all={'Content-Length':String(b.length),...headers};
  stream.get=name=>all[name];
  return stream;
}
const file={name:'Ärztlicher_Bericht.pdf',size:3};
const raw=Buffer.from([0,255,1]);
const data=encode({files:[file]},raw);

test('Binärübertragung behält Rohdaten und UTF-8-Namen über Blockgrenzen hinweg',async()=>{
  const body={revision:2,files:[{...file,original:true,receipt:true,bytes:'fake'},{name:'B.pdf',size:1}]};
  const b=encode(body,raw,Buffer.from('x'));
  assert.deepEqual(await readUpload(request(b,{},true)),{revision:2,files:[
    {name:file.name,bytes:raw},{name:'B.pdf',bytes:Buffer.from('x')}]});
  assert.deepEqual(await readUpload(request(encode({files:[]}))),{files:[]});
});

test('Binärübertragung bricht bei Zusatzdaten, Abbruch, falschen Längen oder Kodierung ab',async()=>{
  for(const req of [
    request(data.subarray(0,-1),{'Content-Length':data.length}),
    request(Buffer.concat([data,raw]),{'Content-Length':data.length}),
    request(data,{'Content-Length':undefined}),request(data,{'Content-Encoding':'gzip'}),
    request(data,{'Content-Length':data.length+1}),request(encode(Buffer.from([0xff]))),
    request(encode({files:[null]})),request(encode({files:[{...file,size:-1}]})),
    request(encode({files:[{...file,size:0}]})),request(encode({files:[{...file,size:1.5}]})),
    request(Buffer.alloc(6)),Object.assign(request(data),{aborted:true})
  ])await assert.rejects(readUpload(req,true),{status:400});
});

test('Binärübertragung weist Überschreitungen vor Übernahme der Dateidaten ab',async()=>{
  await assert.rejects(readUpload(request(encode({files:Array(1001).fill(file)}))),{status:413});
  for(const [allow,name,size] of [[false,'Brief.zip',200000001],[true,'Brief.pdf',200000001],
    [true,'Brief.eml',300000001],[true,'Brief.zip',300000001]]) {
    const b=encode({files:[{name,size}]});
    await assert.rejects(readUpload(request(b,{'Content-Length':b.length+size}),allow),{status:413});
  }
});
