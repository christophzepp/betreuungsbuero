'use strict';
// Einzelobjekte nur am aktuell ausgewählten Ziel abrufen. Keine Neuanmeldung,
// kein Discovery, keine Token-Persistenz und keine bedingungslosen Schreibzugriffe.
const secrets = require('../../security/crypto');
const caldav = require('../../integrations/calendar/caldav');
const { snapshot } = require('./plan-links');
const {hash}=require('./privacy');
const DAV = new Set(['nextcloud','icloud','vikunja','caldav','opentodo']);
const supported = provider => DAV.has(provider) || ['google','microsoft'].includes(provider);
const bad = () => { throw new Error('Das Ziel lieferte keinen eindeutigen Originalstand.'); };
function address(item) {
  const { conn, row, kind } = item;
  const uid = row.external_uid, ref = row.calendar_ref;
  if (!uid || !ref || !supported(conn.provider)) bad();
  if (DAV.has(conn.provider)) {
    const base = new URL(ref), url = new URL(row.external_href, base);
    const root = kind==='event' ? conn.calendar_url : conn.todo_url;
    const prefix = base.pathname.replace(/\/?$/, '/');
    if (!row.external_href || base.protocol !== 'https:' || root && new URL(root).origin!==base.origin ||
        url.origin !== base.origin || url.username || url.password || base.search || base.hash ||
        base.username || base.password || url.search || url.hash || !url.pathname.startsWith(prefix) ||
        !url.pathname.slice(prefix.length) || /[/\\]|%2f|%5c/i.test(url.pathname.slice(prefix.length))) bad();
    return { url: url.href, auth: caldav.contactAuth(conn) };
  }
  if ([uid,ref].some(x => ['.','..'].includes(x))) bad();
  const id = encodeURIComponent(uid), cal = encodeURIComponent(ref);
  const event = kind === 'event', microsoft = conn.provider === 'microsoft';
  const url = microsoft
    ? 'https://graph.microsoft.com/v1.0/me/' + (event ? 'calendars/' + cal + '/events/' : 'todo/lists/' + cal + '/tasks/') + id
    : event ? 'https://www.googleapis.com/calendar/v3/calendars/' + cal + '/events/' + id
      : 'https://tasks.googleapis.com/tasks/v1/lists/' + cal + '/tasks/' + id;
  return { url, auth: 'Bearer ' + secrets.decryptStrict(conn.access_token_encrypted) };
}
async function request(item, method, headers = {}, body) {
  const {url, auth} = address(item);
  const response = await fetch(url, { method, body, redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: { Authorization: auth, ...(item.conn.provider === 'microsoft' ? {Prefer:'outlook.timezone="UTC"'} : {}), ...headers } });
  if (response.status === 404 && method === 'GET') return null;
  if (!response.ok || response.status === 202 || response.status === 207) bad();
  return response;
}
function hasSeries(ics) { return /^(RRULE|RDATE|EXRULE|EXDATE|RECURRENCE-ID)[;:]/im.test(ics); }
function davState(kind, raw) {
  const unwrapped = raw.replace(/\r?\n[ \t]/g,'');
  const components = caldav.parseIcsComponents(raw), component = components[0];
  if (!component || component.type !== (kind === 'event' ? 'VEVENT' : 'VTODO')) bad();
  const series = components.length !== 1 || hasSeries(unwrapped);
  // VALARM besitzt ebenfalls eine DESCRIPTION. Nur den äußeren Text auswerten.
  const readable = unwrapped.replace(/^BEGIN:VALARM\r?\n[\s\S]*?^END:VALARM\r?$/gim, '');
  const source = caldav.parseIcsComponents(readable)[0];
  const data = kind === 'event' ? caldav.componentToEvent(source) : caldav.componentToTodo(source);
  const special = !!data.cancelled || /^(ATTACH|RELATED-TO|ORGANIZER|METHOD|X-ALT-DESC)[;:]/im.test(readable) ||
    ['SUMMARY','DESCRIPTION','UID','LOCATION'].some(name => (readable.match(new RegExp('^'+name+'[;:]','gim')) || []).length > 1);
  data.hasGuests = /^(ATTENDEE|ORGANIZER)[;:]/im.test(unwrapped);
  data.free = /^TRANSP:TRANSPARENT\r?$/im.test(readable);
  const contents=changedIcs(unwrapped,{title:'',description:''}).split(/\r?\n/)
    .filter(x=>x && !/^(DTSTAMP|LAST-MODIFIED|SEQUENCE)[;:]/i.test(x)).sort();
  const preserved=hash(contents);
  const unchangedExceptTime=hash(contents.filter(x=>!/^(DTSTART|DTEND|TRANSP)[;:]/i.test(x)));
  // Nur der alte, unveränderte VEVENT ohne Zeitzonentransformation oder
  // relative Erinnerung darf seinen Bezugszeitpunkt ändern.
  const d=String(data.startAt||'').slice(0,10).replaceAll('-','');
  const convertible=kind==='event' && !series && !special && !data.hasGuests &&
    !/^(DURATION|TRIGGER|BEGIN:VALARM|BEGIN:VTIMEZONE|X-[^:;]+)[;:\r\n]/im.test(unwrapped) &&
    contents.includes('DTSTART:'+d+'T090000') && contents.includes('DTEND:'+d+'T093000') &&
    contents.filter(x=>/^(DTSTART|DTEND)[;:]/i.test(x)).length===2 &&
    contents.filter(x=>/^TRANSP[;:]/i.test(x)).every(x=>x==='TRANSP:OPAQUE');
  return { data, special, series, preserved, unchangedExceptTime, convertible, exceptions: (unwrapped.match(/^(EXDATE|RECURRENCE-ID)[;:]/gim) || []).length,
    generated: /^PRODID:-\/\/Betreuungsbuero-Dokumentenassistent\/\/DE\r?$/im.test(readable) };
}
function jsonState(item, raw) {
  const obj = JSON.parse(raw), microsoft = item.conn.provider === 'microsoft', event = item.kind === 'event';
  const date = v => v?.date ? v.date + 'T00:00:00' : v?.dateTime && microsoft && v.timeZone==='UTC' && !obj.isAllDay &&
      !/(Z|[+-]\d\d:\d\d)$/.test(v.dateTime) ? v.dateTime+'Z' : v?.dateTime || '';
  if (obj.deleted || obj.status === 'cancelled' || obj.isCancelled || obj['@removed']) bad();
  const data = { uid: obj.id, title: microsoft ? (event ? obj.subject : obj.title) : event ? obj.summary : obj.title,
    description: microsoft ? obj.body?.content : event ? obj.description : obj.notes,
    hasGuests: !!(obj.attendees?.length || obj.attendeesOmitted || obj.assignments?.length || obj.assignmentInfo ||
      obj.assignments && Object.keys(obj.assignments).length) };
  if (event) Object.assign(data, {startAt: date(obj.start), endAt: date(obj.end), allDay: !!(obj.start?.date || obj.isAllDay),
    free: microsoft ? obj.showAs === 'free' : obj.transparency === 'transparent',
    location: microsoft ? obj.location?.displayName : obj.location });
  else Object.assign(data, {dueAt: microsoft ? date(obj.dueDateTime) : obj.due, done: obj.status === 'completed'});
  const kept={...obj};
  for(const field of ['etag','@odata.etag','updated','lastModifiedDateTime','changeKey','sequence','bodyPreview',
    microsoft?(event?'subject':'title'):(event?'summary':'title'),microsoft?'body':(event?'description':'notes')]) delete kept[field];
  return { data, preserved:hash(kept), etag: obj.etag || obj['@odata.etag'], generated: false, exceptions: obj.originalStartTime ? 1 : 0,
    series: !!(obj.recurrence || obj.recurringEventId || obj.seriesMasterId || obj.originalStartTime || (event && obj.type && obj.type !== 'singleInstance')),
    special: !!(obj.isOrganizer === false || obj.organizer?.self === false || obj.hasAttachments || obj.attachments?.length ||
      (obj.eventType && obj.eventType !== 'default') || (microsoft && obj.body?.contentType?.toLowerCase() !== 'text')) };
}
async function read(item) {
  const response = await request(item, 'GET');
  if (response === null) return null;
  if (Number(response.headers.get('content-length')) > 4194304) bad();
  const raw = await response.text();
  if (!raw || Buffer.byteLength(raw) > 4194304) bad();
  const dav = DAV.has(item.conn.provider);
  const state = dav ? davState(item.kind, raw) : jsonState(item, raw);
  if (state.data.uid !== item.row.external_uid) bad();
  const etag = response.headers.get('etag') || state.etag || '';
  const writable = /^"[^"\r\n]+"$/.test(etag) && !state.series && !state.special && !state.data.hasGuests;
  const {data, ...rest} = state;
  return { ...rest, raw, etag, writable, restorable: dav && writable, value: snapshot(item.kind, data) };
}
function escape(text) {
  return String(text).replace(/\\/g,'\\\\').replace(/\r\n?|\n/g,'\\n').replace(/[,;]/g,'\\$&');
}
function fold(line) {
  let segment = '', result = '';
  for (const char of line) {
    if (Buffer.byteLength(segment + char) > 75) { result += segment + '\r\n'; segment = ' '; }
    segment += char;
  }
  return result + segment;
}
function changedIcs(raw, data, asDay=false) {
  const inserts = ['SUMMARY:' + escape(data.title), 'DESCRIPTION:' + escape(data.description)];
  if (asDay) {
    if (!data.allDay || !data.free) bad();
    inserts.push('DTSTART;VALUE=DATE:'+data.startAt.slice(0,10).replaceAll('-',''),
      'DTEND;VALUE=DATE:'+data.endAt.slice(0,10).replaceAll('-',''),'TRANSP:TRANSPARENT');
  }
  const lines = raw.replace(/\r?\n[ \t]/g,'').split(/\r?\n/);
  const out = [];
  let depth = 0, inside = false;
  for (const line of lines) {
    if (/^BEGIN:(VEVENT|VTODO)$/i.test(line)) { inside = true; out.push(line,...inserts); depth++; continue; }
    if (/^BEGIN:/i.test(line)) depth++;
    if (inside && depth === 2 && /^(SUMMARY|DESCRIPTION)[;:]/i.test(line)) continue;
    if (asDay && inside && depth===2 && /^(DTSTART|DTEND|TRANSP)[;:]/i.test(line)) continue;
    if (inside && /^END:(VEVENT|VTODO)$/i.test(line)) inside = false;
    if (/^END:/i.test(line)) depth--;
    out.push(line);
  }
  if (depth !== 0 || inside) bad();
  return out.map(fold).join('\r\n');
}
function patch(item, original, value) {
  const ms = item.conn.provider === 'microsoft', event = item.kind === 'event';
  if (ms && original) {
    const old = JSON.parse(original.raw);
    return { [event ? 'subject' : 'title']: old[event ? 'subject' : 'title'], body: old.body };
  }
  if (ms) return { [event ? 'subject' : 'title']: value.title, body: {contentType:'text',content:value.description} };
  return event ? {summary:value.title,description:value.description} : {title:value.title,notes:value.description};
}
async function write(item, previous, value, original = null) {
  // Vorwärts die beiden Textfelder und nur für die bestätigte 09:00-Altvorlage
  // auch die ganztägige Freistellung. Rückwärts bei CalDAV das ganze Original
  // einschließlich VALARM und herstellerspezifischer Felder, stets bedingt.
  if (!previous && !(original && original.restorable)) bad();
  if (previous && !previous.writable) bad();
  const headers = previous ? {'If-Match':previous.etag} : {'If-None-Match':'*'};
  if (!value) {
    if (!previous?.restorable) bad();
    await request(item,'DELETE',headers);
  } else if (DAV.has(item.conn.provider)) {
    headers['Content-Type'] = 'text/calendar; charset=utf-8';
    const asDay=!original && item.kind==='event' && !previous.value.allDay && value.allDay;
    if (asDay && !previous.convertible) bad();
    await request(item,'PUT',headers, original ? original.raw : changedIcs(previous.raw, value, asDay));
  } else {
    headers['Content-Type'] = 'application/json';
    await request(item,'PATCH',headers,JSON.stringify(patch(item,original,value)));
  }
}
module.exports = { read, write, supported, changedIcs, davState };
