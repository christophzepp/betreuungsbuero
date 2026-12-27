'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../frontend/addressbook-contact-tools.js'),'utf8');
function load(crypto){
 const context={window:{},crypto};
 vm.runInNewContext(source,context);
 return context.window.__abContactTools;
}
test('Adressbuch verwendet die native UUID, sofern vorhanden',()=>{
 const crypto={randomUUID(){assert.equal(this,crypto);return 'native'}};
 assert.equal(load(crypto).newId(),'native');
});
test('Büro-HTTP ohne randomUUID erzeugt UUID v4 für Kontakte und Signaturen',()=>{
 let n=0;
 const tools=load({getRandomValues(bytes){assert.equal(bytes.length,16);return bytes.fill(n++)}});
 assert.equal(tools.newId(),'00000000-0000-4000-8000-000000000000');
 const patch=tools.signaturePatch({},{email:'post@example.org'});
 assert.equal(patch.contactWays[0].id,'01010101-0101-4101-8101-010101010101');
 assert.throws(()=>load(undefined).newId(),/Zufallszahlengenerator/);
});
test('Der ausgelieferte Adressbuchblock verwendet durchgehend denselben Helfer',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html'),'utf8');
 const block=html.split('/* ADDRESSBOOK-MODERN-JS-START */')[1].split('/* ADDRESSBOOK-MODERN-JS-END */')[0];
 assert.ok(block.includes(source));
 assert.doesNotMatch(block,/\bcrypto\.randomUUID\s*\(/);
 assert.ok(block.includes('creationId:window.__abContactTools.newId()'));
});
