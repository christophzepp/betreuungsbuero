import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deflateRawSync,constants} from 'node:zlib';
import * as master from '../packages/contracts/care-master.ts';
import * as health from '../packages/contracts/care-health-housing.ts';
import * as planning from '../packages/contracts/care-planning.ts';
import * as reports from '../packages/contracts/care-report-catalog.ts';
import * as catalogue from '../packages/contracts/care-catalogue.ts';
import {careFollowUpSections} from '../packages/contracts/care-followups.ts';
import {careDocumentation} from '../packages/contracts/care-documentation.ts';
import {careLinkedSections} from '../packages/contracts/care-linked.ts';
import {isCareReport} from '../packages/contracts/care-reports.ts';
import {packCatalogue} from '../tools/build/care-catalog.ts';
import {inflateFixed} from '../tools/build/data-codec.ts';
test('AP01–23 care catalogue preserves all source fields, choices and Unicode without executable payload',()=>{
 for(const original of [catalogue,master,health,planning,reports,{text:'ÄÖÜß漢字\u0000😀'.repeat(4000)}]){
  const packed=packCatalogue(original),decoded=inflateFixed(Buffer.from(packed.base64,'base64'),packed.bytes);
  assert.deepEqual(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(decoded)),JSON.parse(JSON.stringify(original)));
  assert.ok(packed.base64.length<packed.bytes);
 }
});
test('Combined browser catalogue retains section order, planning links and report eligibility',()=>{
 const sections=[...careFollowUpSections,...reports.careReportSections,careDocumentation,master.customProvisions,
   ...master.masterSections,...master.provisionSections,...health.healthHousingSections,...planning.planningSections];
 const {base64,bytes}=packCatalogue(catalogue);
 const unpacked=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(inflateFixed(Buffer.from(base64,'base64'),bytes)));
 assert.deepEqual(unpacked.careSections,JSON.parse(JSON.stringify(sections)));
 assert.deepEqual(unpacked.carePlanningModules,planning.carePlanningModules);
 assert.deepEqual(unpacked.careLinkedSections,careLinkedSections);
 assert.deepEqual(unpacked.careReportIds,reports.careReportSections.map(section=>section.id));
 for(const section of sections){
   assert.equal(isCareReport(section.id),reports.careReportSections.some(r=>r.id===section.id));
   assert.ok(Object.hasOwn(unpacked.careAreas,section.area));
 }
 assert.equal(isCareReport('report-unknown'),false);
});
test('AP01–23 catalogue decoder rejects truncation, incompatible compression and invalid output size',()=>{
 const raw=Buffer.from('Gesundheitsnotiz und sämtliche Bestandsfelder '.repeat(100)),packed=deflateRawSync(raw,{strategy:constants.Z_FIXED});
 assert.throws(()=>inflateFixed(packed.subarray(0,packed.length-2),raw.length));
 assert.throws(()=>inflateFixed(packed,raw.length-1));assert.throws(()=>inflateFixed(packed,raw.length+1));
 assert.throws(()=>inflateFixed(Uint8Array.of(7),1));
 assert.deepEqual(Buffer.from(inflateFixed(deflateRawSync(raw,{level:0}),raw.length)),raw);
});
