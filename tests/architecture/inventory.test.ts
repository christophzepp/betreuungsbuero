import {test} from 'node:test';
import assert from 'node:assert/strict';
import {accesses,htmlScripts,functionPaths} from '../../tools/architecture/legacy-access.ts';
test('AP00 syntax inventory distinguishes actual members from comments and literals and keeps dynamic keys explicit',()=>{
 const source='// c.secret = 1\nconst text="c.fake=2"; c.healthInfo.notes="x"; delete c.items[id]; saveCase(c); c.list.push({value:1}); const n=c?.healthInfo?.notes;';
 const rows=accesses(source);assert.ok(!rows.some(r=>r.path.includes('secret')||r.path.includes('fake')));assert.ok(rows.some(r=>r.path==='c.healthInfo.notes'&&r.kind==='write'&&r.line===2));assert.ok(rows.some(r=>r.path==='c.items.[]'&&r.kind==='delete'&&r.computed));assert.ok(rows.some(r=>r.path==='saveCase'&&r.kind==='call'));assert.ok(rows.some(r=>r.path==='c.list.push'&&r.kind==='call'));assert.ok(rows.some(r=>r.path==='c.healthInfo.notes'&&r.kind==='read'));
 const scoped=accesses('function save(){const state={health:{notes:""},items:[{id:"x"}]};state.health.notes="y"; later(()=>sendMail());}');
 assert.ok(scoped.some(r=>r.path==='state.health.notes'&&r.kind==='define'));
 assert.ok(scoped.some(r=>r.path==='state.items.[].id'&&r.kind==='define'));
 assert.ok(scoped.find(r=>r.path==='state.health.notes'&&r.kind==='write')?.scope?.startsWith('save@'));
 assert.ok(scoped.find(r=>r.path==='sendMail')?.scope?.startsWith('<callback>@'));
 const paths=functionPaths(scoped);assert.equal(paths.find(p=>p.name==='save')?.writes.length,1);assert.ok(!paths.find(p=>p.name==='save')?.effects.includes('network'));assert.ok(paths.find(p=>p.name==='<callback>')?.effects.includes('network'));
});
test('AP00 script extraction keeps original line numbers and ignores JSON payloads',()=>{
 const scripts=htmlScripts('<p>test</p>\n<script type="application/json">{"data":1}</script>\n<script>\nc.data=1;</script>');assert.equal(scripts.length,1);assert.equal(scripts[0].line,3);assert.equal(accesses(scripts[0].code,scripts[0].line)[0].line,4);assert.throws(()=>accesses('const = broken'));
});
