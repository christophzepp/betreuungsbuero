import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp,readFile,rm,symlink,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {bankDirectory} from '@betreuungsbuero/persistence/fints-process';

test('FinTS directory lists only usable endpoints and matches operator overrides',()=>{
  const lookup=bankDirectory([
    '30000000=Bank Süd|Köln|ABC|09||https://example.org/private/endpoint|300|300|',
    '20000000=Testbank|Bonn||||https://bank.invalid/service',
    '40000000=Ohne FinTS|Bonn||||http://insecure.invalid/service',
    '50000000=Mit Zugang|Bonn||||',
    '10000000=Bank\u202e Nord|München||||https://normal.invalid/'
  ].join('\r\n'),{'20000000':'','30000000':'https://custom.invalid/new','50000000':'https://linked.invalid/',
    '60000000':'https://added.invalid/'});
  const rows=lookup.directory();
  assert.deepEqual(rows,[
    {blz:'10000000',name:'Bank Nord',city:'München',host:'normal.invalid'},
    {blz:'30000000',name:'Bank Süd',city:'Köln',host:'custom.invalid'},
    {blz:'50000000',name:'Mit Zugang',city:'Bonn',host:'linked.invalid'},
    {blz:'60000000',name:'',city:'',host:'added.invalid'}
  ]);
  for(const {blz,host} of rows)assert.equal(lookup(blz).hostname,host);
  for(const blz of ['20000000','40000000'])assert.throws(()=>lookup(blz));
  rows[0].host='wrong.invalid';
  assert.equal(lookup.directory()[0].host,'normal.invalid');
  assert.throws(()=>bankDirectory('',{'invalid':'https://bank.invalid/'}));
});

test('FinTS operator preview binds input, current directory and columns before atomic replacement',async t=>{
  const dir=await mkdtemp(resolve('integrations/fints/.directory-test-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const current=join(dir,'blz.properties'),input=join(dir,'import.csv');
  const before='10000000=Bank Süd|Köln||||https://one.invalid/old\n20000000=Bank West|Bonn||||https://west.invalid/\n';
  const csv='\ufeffOrt;BLZ;Name;URL\r\nKöln;10000000;"Bank Süd";https://one.invalid/new\r\n'+
    'Bonn;30000000;"Bank ""Neu""; AG";https://two.invalid:443/fints\r\nBonn;20000000;Bank West;\r\n';
  const invoke=(...flags:string[])=>spawnSync(process.execPath,['integrations/fints/release/directory.mjs',
    '--current',current,'--input',input,...flags],{encoding:'utf8',timeout:10000});
  const flags=['--columns','2,3,1,4','--separator',';','--header'];
  await writeFile(current,before);await writeFile(input,csv);
  const preview=invoke(...flags);
  assert.equal(preview.status,0,preview.stderr);
  const plan=JSON.parse(preview.stdout);
  assert.equal(plan.mode,'preview');
  assert.deepEqual(plan.format.columns,[2,3,1,4]);
  assert.deepEqual(plan.changes.map((item:{kind:string})=>item.kind),['endpoint','removed','added']);
  assert.equal(plan.changes[0].before.url,'https://one.invalid/old');
  assert.equal(plan.changes[0].after.url,'https://one.invalid/new');
  assert.equal(await readFile(current,'utf8'),before);
  const activate=[...flags,'--activate',plan.confirmation];
  await writeFile(input,csv.replace('one.invalid','changed.invalid'));
  assert.match(invoke(...activate).stderr,/STALE_PREVIEW/);
  await writeFile(input,csv);
  await writeFile(current,before+'# updated\n');
  assert.match(invoke(...activate).stderr,/STALE_PREVIEW/);
  await writeFile(current,before);
  assert.match(invoke(...activate,'--header').stderr,/DUPLICATE_FLAG/);
  assert.equal(await readFile(current,'utf8'),before);
  const applied=invoke(...activate);
  assert.equal(applied.status,0,applied.stderr);
  const receipt=JSON.parse(applied.stdout);
  assert.equal(receipt.mode,'activated');
  assert.equal(await readFile(receipt.backup,'utf8'),before);
  const next=bankDirectory(await readFile(current,'utf8'));
  assert.equal(next('10000000').href,'https://one.invalid/new');
  assert.equal(next('30000000').hostname,'two.invalid');
  assert.equal(next.directory()[1].name,'Bank "Neu"; AG');
  assert.throws(()=>next('20000000'));
  assert.match(invoke(...activate).stderr,/STALE_PREVIEW/);
});

test('FinTS operator import rejects ambiguous, malformed, unsafe and empty input without changing the catalog',async t=>{
  const dir=await mkdtemp(resolve('integrations/fints/.directory-test-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const current=join(dir,'blz.properties'),input=join(dir,'new.properties');
  const before='10000000=Bank Süd|Köln||||https://one.invalid/fints\n';
  const invoke=(...flags:string[])=>spawnSync(process.execPath,['integrations/fints/release/directory.mjs',
    '--current',current,'--input',input,...flags],{encoding:'utf8',timeout:10000});
  await writeFile(current,before);
  for(const url of ['http://one.invalid/','https://127.0.0.1/','https://user@one.invalid/','https://one.invalid:444/',
      'https://one.invalid?x','https://poison.local/','https://one.invalid/../','https://one.invalid/#path','']){
    await writeFile(input,'10000000=Bank|Ort||||'+url+'\n');
    assert.equal(invoke().status,1,url);
  }
  await writeFile(input,before.repeat(2));
  assert.match(invoke().stderr,/BLZ_LINE_2/);
  await writeFile(input,'10000000;"Bank;Ort;https://one.invalid/\n');
  assert.match(invoke('--columns','1,2,3,4').stderr,/CSV_LINE/);
  await writeFile(input,before.replace('one.invalid','two.invalid'));
  const preview=invoke();
  assert.equal(preview.status,0,preview.stderr);
  assert.equal(JSON.parse(preview.stdout).changes[0].kind,'endpoint');
  if(process.platform!=='win32'){
    const alias=join(dir,'linked.properties');
    await symlink(current,alias);
    await rm(input);await symlink(alias,input);
    assert.match(invoke().stderr,/DIRECTORY_FILE/);
  }
  assert.equal(await readFile(current,'utf8'),before);
});
