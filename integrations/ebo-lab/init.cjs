'use strict';
const fs=require('node:fs'),path=require('node:path');
const {randomBytes}=require('node:crypto');
const root=process.env.EBO_LAB_DIR;
if(!root||!path.isAbsolute(root)||root.startsWith(path.resolve(__dirname,'../..')+path.sep))
  throw Error('EBO_LAB_DIR muss ein neues absolutes Testverzeichnis außerhalb des Projekts sein.');
fs.mkdirSync(root,{mode:0o700});
function save(name,data,mode=0o444) {
  const file=path.join(root,name);
  fs.writeFileSync(file,data,{flag:'wx',mode});fs.chmodSync(file,mode);
}
const secret=()=>randomBytes(32).toString('hex');
save('office.env',`SESSION_SECRET=${secret()}\nENCRYPTION_KEY=${secret()}\n`,0o600);
save('osci.token',secret());save('dss.token',secret());
const senderId='DE.Test.Buero',url='https://manager.labor.invalid/inbox';
const cert=()=>({trusted:true,revoked:false,validFrom:Date.now()-60000,validUntil:Date.now()+90*86400000,fingerprint:secret()});
const intermediary={url,certificate:cert()};
const record=(safeId,name,role,courtCode='')=>({safeId,registered:true,active:true,identified:true,revoked:false,
  card:{name,street:'Musterweg',houseNumber:'3',postalCode:'53111',city:'Bonn'},courtCode,roles:[role],certificate:cert(),intermediary});
save('directory.json',JSON.stringify({senderId,intermediaries:[url],records:[
  record(senderId,'Laborbüro','egvp_ebo'),record('DE.Test.Gericht','Amtsgericht Bonn','egvp_justiz','R3201')
]},null,2));
console.log('Privates Testverzeichnis für die isolierte Instanz angelegt.');
