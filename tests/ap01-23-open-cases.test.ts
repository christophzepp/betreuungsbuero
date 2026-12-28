import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {openCases,openCasesCookie,changeOpenCases} from '../apps/web/open-cases.ts';
test('AP01–23 working-case preference contains only bounded references, belongs to a login/installation and uses a secure session cookie',()=>{
 const request=new Request('https://buero.test/arbeitsfaelle'),id=randomUUID(),installation=randomUUID(),header=openCasesCookie(request,'1',installation,[id]);
 assert.match(header,/^__Host-bb-open-cases=/);assert.match(header,/HttpOnly; SameSite=Strict; Secure$/);assert.doesNotMatch(header,/Max-Age|Expires|Titel/);
 const next=new Request(request,{headers:{cookie:header.split(';')[0]}});assert.deepEqual(openCases(next,'1',installation),[id]);assert.deepEqual(openCases(next,'2',installation),[]);assert.deepEqual(openCases(next,'1',randomUUID()),[]);
 assert.deepEqual(changeOpenCases([id],'open',id),[id]);assert.deepEqual(changeOpenCases([id],'close',id),[]);assert.deepEqual(changeOpenCases([id],'clear',''),[]);
 assert.throws(()=>changeOpenCases(Array.from({length:12},()=>randomUUID()),'open',id));assert.throws(()=>changeOpenCases([],'open','javascript:alert(1)'));
 assert.deepEqual(openCases(new Request(request,{headers:{cookie:header.split(';')[0]+'; '+header.split(';')[0]}}),'1',installation),[]);
});
