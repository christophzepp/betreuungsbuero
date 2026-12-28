import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
test('AP09: 256 MiB upload and integrity scan stay bounded in an isolated 96 MiB V8 process',{timeout:90000},async()=>{
  const {stdout}=await promisify(execFile)(process.execPath,['--max-old-space-size=96','--import','tsx','tests/harness/document-memory.ts'],{timeout:80000,maxBuffer:8192});
  const measurement=JSON.parse(stdout);assert.equal(measurement.bytes,256*1024*1024);
  assert.ok(measurement.rssGrowth<128*1024*1024,stdout);assert.ok(measurement.arrayBuffersPeak<96*1024*1024,stdout);
  console.log('AP09 streaming evidence '+JSON.stringify(measurement));
});
