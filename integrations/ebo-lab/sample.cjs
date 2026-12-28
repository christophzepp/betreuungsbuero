'use strict';
// Erzeugt ein öffentliches Testzertifikat und eine Signatur. Der private
// Wegwerfschlüssel bleibt im temporären Verzeichnis auf dem Entwicklungsrechner.
const {execFileSync}=require('node:child_process');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
function sample() {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'ebo-sample-'));
  const run=args=>execFileSync('openssl',args,{cwd:root,stdio:'ignore',timeout:30000});
  const read=file=>fs.readFileSync(path.join(root,file)).toString('base64');
  try{
    fs.copyFileSync(path.resolve(__dirname,'../ebo-osci/src/test/resources/probe/Antrag.pdf'),path.join(root,'sample.pdf'));
    run(['req','-new','-x509','-newkey','rsa:3072','-nodes','-days','6','-keyout','temp.key','-out','public.pem','-subj','/CN=Labor Signatur']);
    run(['smime','-binary','-sign','-in','sample.pdf','-signer','public.pem','-inkey','temp.key','-outform','DER','-out','detached.p7s','-md','sha256']);
    return {cert:read('public.pem'),pdf:read('sample.pdf'),sig:read('detached.p7s')};
  }finally{fs.rmSync(root,{recursive:true,force:true});}
}
module.exports={sample};
if(require.main===module)process.stdout.write(Buffer.from(JSON.stringify(sample())).toString('base64'));
