'use strict';

const crypto = require('node:crypto');
const dns = require('node:dns');
const https = require('node:https');
const ipaddr = require('ipaddr.js');
const webpush = require('web-push');
const db = require('../../database/index');
const barrier = require('../../middleware/application-write-barrier');
const { encrypt, decryptStrict } = require('../../security/crypto');
const { fail } = require('./reminder-model');
const { actor, summary, resolveWarning } = require('./reminder-service');

const digest = value => crypto.createHash('sha256').update(value).digest('hex');
const services = new Map([
  ['web.push.apple.com', /^\/[a-zA-Z0-9._~%:-]+$/],
  ['fcm.googleapis.com', /^\/(?:fcm\/send|wp\/[^/]+)\/[a-zA-Z0-9._~%:-]+$/],
  ['updates.push.services.mozilla.com', /^\/wpush\/v[12]\/[a-zA-Z0-9._~%:-]+$/],
  ['wns2-bl2p.notify.windows.com', /^\/w\/[a-zA-Z0-9._~%:-]+$/]
]);
function validateSubscription(input) {
  const { endpoint,keys } = input || {};
  let url;
  try { url = new URL(endpoint); } catch { fail('Keine gültige Push-Adresse.'); }
  if (typeof endpoint!=='string' || endpoint.length>4096 || url.protocol!=='https:' || url.port || url.username || url.password ||
      url.hash || url.search || url.href!==endpoint || !services.get(url.hostname)?.test(url.pathname)) {
    fail('Dieser Benachrichtigungsdienst wird nicht unterstützt.');
  }
  if (![keys?.p256dh,keys?.auth].every(k=>typeof k==='string' && /^[\w-]{20,100}$/.test(k)) ||
      Buffer.from(keys.p256dh,'base64url').length!==65 || Buffer.from(keys.auth,'base64url').length!==16) fail('Die Geräteanmeldung ist unvollständig.');
  try { crypto.ECDH.convertKey(Buffer.from(keys.p256dh,'base64url'),'prime256v1'); }
  catch { fail('Der Geräteschlüssel ist ungültig.'); }
  return {endpoint,keys:{p256dh:keys.p256dh,auth:keys.auth}};
}
// Auch der tatsächlich vom TLS-Socket verwendete DNS-Eintrag muss öffentlich sein.
// Kein Proxy, keine Weiterleitungen und keine frei wählbare Ziel-URL.
function publicAddress(address) {
  try { return ipaddr.process(address).range()==='unicast'; } catch { return false; }
}
const agent = new https.Agent({
  keepAlive:false,
  lookup(host,options,callback) {
    if (!services.has(host)) return callback(new Error('Unbekannter Push-Dienst.'));
    dns.lookup(host,{...options,all:true},(error,list)=>{
      if (error || !list?.length || list.some(x=>!publicAddress(x.address))) return callback(new Error('Keine öffentliche Push-Adresse.'));
      if (options.all) return callback(null,list);
      callback(null,list[0].address,list[0].family);
    });
  }
});
function subject() {
  let url;
  try { url = new URL(process.env.PUBLIC_BASE_URL); } catch {}
  if (!url || url.protocol!=='https:' || url.username || url.password || ['localhost','127.0.0.1','[::1]'].includes(url.hostname)) {
    fail('Für Handy-Hinweise die öffentliche HTTPS-Adresse des Büros als PUBLIC_BASE_URL konfigurieren.',409);
  }
  return url.origin;
}
const loadKey = db.prepare('SELECT * FROM calendar_reminder_keys WHERE id=1');
const publicKey = db.transaction(() => {
  subject();
  const old=loadKey.get();
  if (old) { decryptStrict(old.private_encrypted); return old.public_key; }
  const pair=webpush.generateVAPIDKeys();
  db.prepare('INSERT INTO calendar_reminder_keys VALUES(1,?,?)').run(pair.publicKey,encrypt(pair.privateKey));
  return pair.publicKey;
}).immediate;
const device = db.prepare('SELECT * FROM calendar_reminder_devices WHERE id=? AND user_id=?');
const remove = db.prepare('DELETE FROM calendar_reminder_devices WHERE id=? AND user_id=?');
const enroll = db.transaction((userId,input,now = new Date())=>{
  actor(userId);
  subject();
  const sub=validateSubscription(input.subscription), key=loadKey.get();
  if (!key || input.publicKey!==key.public_key) fail('Geräteanmeldung ist veraltet. Bitte erneut einschalten.',409);
  const id=digest(sub.endpoint);
  const prior=db.prepare('SELECT * FROM calendar_reminder_devices WHERE id=?').get(id);
  if (prior) {
    if (prior.user_id!==userId || JSON.stringify(sub)!==decryptStrict(prior.subscription_encrypted)) {
      fail('Dieses Gerät ist anderweitig angemeldet. Bitte die alte Anmeldung im Browser entfernen.',409);
    }
    return {id};
  }
  if (db.prepare('SELECT count(*) n FROM calendar_reminder_devices WHERE user_id=?').get(userId).n>=10) {
    fail('Bitte zuerst ein nicht mehr genutztes Gerät abmelden.',409);
  }
  db.prepare('INSERT INTO calendar_reminder_devices(id,user_id,subscription_encrypted,created_at) VALUES(?,?,?,?)')
    .run(id,userId,encrypt(JSON.stringify(sub)),+now);
  return {id};
}).immediate;
function devices(userId) {
  actor(userId);
  return db.prepare('SELECT id,created_at AS createdAt,last_ok AS lastOk,last_error AS lastError,error_status AS errorStatus '+
    'FROM calendar_reminder_devices WHERE user_id=? ORDER BY created_at DESC').all(userId);
}
function revoke(userId,id) {
  actor(userId);
  if (!remove.run(id,userId).changes) fail('Gerät nicht mehr angemeldet.',404);
}
const reserve = db.prepare('INSERT INTO calendar_reminder_sent(device_id,user_id,case_id,deadline_id,due_date,warning_day,warning_time,token_hash,started_at) '+
  'VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(device_id,case_id,deadline_id,due_date,warning_day,warning_time) DO UPDATE SET '+
  'token_hash=excluded.token_hash,started_at=excluded.started_at,attempts=attempts+1 '+
  'WHERE accepted_at IS NULL AND displayed_at IS NULL AND started_at<=excluded.started_at-min(3600000,60000*(1 << min(attempts,6)))');
function canDeliver(userId,ref,now) {
  try {
    const {fr,day}=resolveWarning(userId,ref,now);
    return day===ref.day && fr.calendarPlan===1 && fr.critical===true;
  } catch { return false; }
}
const authorizeDisplay = db.transaction((userId,token,now = new Date())=>{
  if (typeof token!=='string' || !/^[\w-]{43}$/.test(token)) return false;
  const hash=digest(token);
  const row=db.prepare('SELECT case_id AS caseId,deadline_id AS deadlineId,due_date AS dueDate,'+
    'warning_day AS day,warning_time AS time FROM calendar_reminder_sent '+
    'WHERE token_hash=? AND user_id=? AND displayed_at IS NULL AND started_at>=?').get(hash,userId,+now-600000);
  if (!row || !canDeliver(userId,row,now)) return false;
  return !!db.prepare('UPDATE calendar_reminder_sent SET displayed_at=? WHERE token_hash=? AND displayed_at IS NULL').run(+now,hash).changes;
}).immediate;
async function deliver(id,userId,ref,now,send) {
  const d=device.get(id,userId);
  if (!d || !canDeliver(userId,ref,now)) return;
  const token=crypto.randomBytes(32).toString('base64url'), hash=digest(token);
  if (!reserve.run(id,userId,ref.caseId,ref.deadlineId,ref.dueDate,ref.day,ref.time,hash,+now).changes) return;
  try {
    const sub=validateSubscription(JSON.parse(decryptStrict(d.subscription_encrypted))), key=loadKey.get();
    const vapidDetails={subject:subject(),publicKey:key.public_key,privateKey:decryptStrict(key.private_encrypted)};
    // Nur ein zufälliger Einmalschlüssel. Auch Titel und Text entstehen erst im Worker.
    await send(sub,JSON.stringify({token}),{TTL:300,urgency:'high',timeout:8000,agent,vapidDetails});
    db.prepare('UPDATE calendar_reminder_sent SET accepted_at=? WHERE token_hash=?').run(+now,hash);
    db.prepare('UPDATE calendar_reminder_devices SET last_ok=?,error_status=NULL WHERE id=? AND user_id=?').run(+now,id,userId);
  } catch (error) {
    const status=Number(error.statusCode)||0;
    if (status===404 || status===410) remove.run(id,userId);
    else db.prepare('UPDATE calendar_reminder_devices SET last_error=?,error_status=? WHERE id=? AND user_id=?').run(+now,status,id,userId);
  }
}
// Einmalige Taktung pro Prozess, zusätzlich eine atomare Versandreservierung pro Gerät.
// Vor jedem Netzaufruf Zustand erneut lesen. Die Sicherung wartet maximal auf einen Sendevorgang je Schleife.
async function tick(clock = ()=>new Date(), send=webpush.sendNotification.bind(webpush)) {
  const byUser=new Map();
  for (const {id,user_id} of db.prepare('SELECT id,user_id FROM calendar_reminder_devices').all()) {
    if (!byUser.has(user_id)) byUser.set(user_id,[]);
    byUser.get(user_id).push(id);
  }
  if (!byUser.size) return;
  await barrier.withWrite('calendar-reminder-retention',()=>db.prepare('DELETE FROM calendar_reminder_sent WHERE started_at<?').run(+clock()-7*86400000));
  for (const [userId,ids] of byUser) {
    let list;
    try { list=summary(userId,clock(),true).notices; } catch { continue; }
    for (const reminder of list) {
      for (const id of ids) {
        const run=await barrier.withWrite('calendar-reminder-push',()=>deliver(id,userId,reminder,clock(),send));
        if (!run.started) return;
      }
    }
  }
}
let timer, busy=false;
function start() {
  if (timer) return;
  async function run() {
    if (busy) return;
    busy=true;
    try { await tick(); } catch { console.warn('Kalenderwarnungen konnten nicht versendet werden.'); }
    finally { busy=false; }
  }
  timer=setInterval(run,60000); timer.unref(); void run();
}
module.exports={ start, tick, validateSubscription, publicAddress, publicKey, enroll, devices, revoke, authorizeDisplay };
