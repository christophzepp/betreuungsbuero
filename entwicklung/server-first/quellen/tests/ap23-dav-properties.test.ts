import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {blankFile} from '@betreuungsbuero/contracts/files';
import {requestedProperties} from '../apps/server/dav-properties.ts';
import {caseId} from '../tools/test-lab/fixture.ts';
import {integrationFixture} from './helpers/integration-fixture.ts';

test('AP23 DAV distinguishes property names, default namespaces and unavailable names',()=>{
 const parse=(s:string)=>requestedProperties(Buffer.from(s));
 assert.equal(parse(''),'allprop');
 assert.equal(parse('<?xml version="1.0" encoding="utf-8"?>\n<D:propfind xmlns:D="DAV:"><D:propname /></D:propfind>'),'propname');
 assert.equal(parse('<propfind xmlns="DAV:"><allprop></allprop></propfind>'),'allprop');
 assert.deepEqual(parse('<propfind xmlns="DAV:"><prop> <displayname/> <x:tag xmlns:x="urn:ext"/> <displayname/> </prop></propfind>'),
  [{name:'displayname',space:'DAV:'},{name:'tag',space:'urn:ext'}]);
 for(const malformed of ['<propfind/>','<!DOCTYPE x><propfind/>','<x:propfind xmlns:x="DAV:"><x:prop/></x:propfind>',
  '<propfind xmlns="DAV:"><allprop/><allprop/></propfind>','<propfind xmlns="DAV:"><allprop/></x:propfind>',
  '<propfind xmlns="other"><propname/></propfind>','<propfind xmlns="DAV:"><prop><name>text</name></prop></propfind>',
  '<propfind xmlns="DAV:"><prop><unknown:a/></prop></propfind>','<propfind xmlns="DAV:"><prop><a/>',
  '<propfind xmlns="DAV:"><allprop/></propfind>trailing','<propfind xmlns="DAV:"><prop>'+Array.from({length:49},(_,i)=>'<n'+i+'/>').join('')+'</prop></propfind>']){
  assert.throws(()=>parse(malformed));
 }
 assert.throws(()=>requestedProperties(Buffer.from([0xff])));
});

test('AP23 DAV supports JAXB declarations without enabling other XML constructs',()=>{
 const body='<propfind xmlns="DAV:"><allprop/></propfind>';
 const read=(prefix:string)=>requestedProperties(Buffer.from(prefix+body));
 assert.equal(read('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'),'allprop');
 for(const quote of ["'",'"'])for(const standalone of ['yes','no']){
  const value=quote+standalone+quote;
  assert.equal(read(`<?xml version = '1.0' encoding = "uTf-8" standalone = ${value} ?>`),'allprop');
  assert.equal(read(`<?xml\nversion="1.0"\tstandalone=\r\n${value}?>`),'allprop');
 }
 for(const prefix of [
  '<?xml version="1.1" standalone="yes"?>','<?xml version="1.0" encoding="UTF-16"?>',
  '<?xml version="1.0" standalone="YES"?>','<?xml version="1.0" standalone="no" encoding="UTF-8"?>',
  '<?xml version="1.0" standalone="yes" standalone="no"?>','<?xml standalone="yes"?>',
  `<?xml version="1.0" standalone='yes"?>`,'<?xml version="1.0"\u00a0standalone="no"?>',
  '<?xml version="1.0" standalone="yes"?><?xml version="1.0"?>',
  '<?xml version="1.0" standalone="no"?><!DOCTYPE propfind>',
  '<?xml version="1.0" standalone="yes"?><?other instruction?>',
  '<?xml version="1.0" standalone="yes"?><!ENTITY sample "text">'
 ])assert.throws(()=>read(prefix));
});

test('AP23 DAV reports matching properties on folder and individual reads after a version change',async t=>{
 const f=await integrationFixture(t),g=await f.issue('webdav',{scopes:['documents:read','documents:write']});
 const base=f.server.origin+'/dav/v2/'+caseId+'/',auth={authorization:'Bearer '+g.token};
 const id=randomUUID(),version=randomUUID(),next=randomUUID(),url=base+id;
 await f.files.change('100',{id,scope:caseId,action:'save',expectedRevision:(await f.files.read('100',caseId)).revision,
   mutationId:randomUUID(),value:{...blankFile(),name:'Übung & Größe.txt'}});
 const put=(ver:string,body:string,tag:Record<string,string>)=>fetch(url,{method:'PUT',headers:{...auth,...tag,'idempotency-key':ver},body});
 assert.equal((await put(version,'Öl',{'if-none-match':'*'})).status,204);
 // Exact XML emitted by the Sardine 5.14.1 list() call.
 const probe=await fetch(base,{method:'PROPFIND',headers:{...auth,depth:'1','content-type':'application/xml; charset=UTF-8'},
  body:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><propfind xmlns="DAV:"><allprop/></propfind>'});
 assert.equal(probe.status,207);
 assert.match(await probe.text(),/<d:displayname>Übung &amp; Größe.txt<\/d:displayname>/);
 const request=(target:string,child:string)=>fetch(target,{method:'PROPFIND',headers:{...auth,depth:target===base?'1':'0'},body:
   '<?xml version="1.0"?>\n<D:propfind xmlns:D="DAV:" xmlns:x="urn:example">'+child+'</D:propfind>'});
 const properties='<D:prop><D:getetag/><D:getcontentlength/><D:getlastmodified/><D:getcontenttype/><x:getetag/></D:prop>';
 for(const target of [base,url]){
  const result=await request(target,properties);
  assert.equal(result.status,207);
  const xml=await result.text();
  assert.ok(xml.includes(version));
  assert.match(xml,/<d:getcontentlength>3<\/d:getcontentlength>/);
  assert.match(xml,/<d:getlastmodified>[^<]+ GMT<\/d:getlastmodified>/);
  assert.match(xml,/application\/octet-stream/);
  assert.match(xml,/<p:getetag xmlns:p="urn:example"\/>/);
  assert.match(xml,/HTTP\/1.1 404 Not Found/);
  assert.doesNotMatch(xml,/displayname|Übung/);
 }
 const names=await(await request(url,'<D:propname/>')).text();
 assert.match(names,/<d:displayname\/>/);
 assert.doesNotMatch(names,/Übung|octet-stream/);
 assert.equal((await put(next,'zweite Fassung',{'if-match':'"'+version+'"'})).status,204);
 const updated=await(await request(url,'<D:allprop/>')).text();
 assert.ok(updated.includes(next)&&!updated.includes(version));
 assert.match(updated,/Übung &amp; Größe/);
 assert.match(updated,/<d:getcontentlength>14<\/d:getcontentlength>/);
 assert.equal((await request(url,'<D:prop><D:unknown>text</D:unknown></D:prop>')).status,422);
 assert.equal((await request(base,'<!DOCTYPE xml>')).status,422);
 assert.equal((await f.files.entry('100',caseId,id)).bytes,undefined);
});
