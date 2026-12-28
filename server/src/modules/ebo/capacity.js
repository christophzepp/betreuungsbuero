'use strict';
const {check}=require('./exchange');
// Gemeinsames Budget für in Bearbeitung befindliche Binärdaten. Für SQLite,
// Entschlüsselung, Worker und ZIP-Originale entstehen zusätzliche Kopien.
const budget=320_000_000;
let reserved=0;
function acquire(bytes){
  const n=Math.max(1_000_000,Math.min(budget,Number.isSafeInteger(bytes)?bytes:budget));
  check(n+reserved<=budget,'Eine große Nachricht wird gerade verarbeitet. Bitte erneut versuchen.',429);
  reserved+=n;
  let released=false;
  return ()=>{if(!released){released=true;reserved-=n;}};
}
function cost(entry){
  return entry.files.filter(f=>!f.receipt&&!f.original).reduce((n,f)=>Math.max(n,f.size),0);
}
module.exports={acquire,cost};
