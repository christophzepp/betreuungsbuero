'use strict';
// Über stdin aus dem bestehenden server/ ausführbar. Keine App laden, keine
// Migration, keine Token, keine Dateipfade oder Inhalte im Diagnoseprotokoll.
// node - /pfad/zur/datenbank.sqlite3 < scripts/calendar-cleanup-audit.cjs
const fs = require('node:fs');
const path = require('node:path');
const known = new Set(['google', 'microsoft', 'icloud', 'nextcloud', 'vikunja', 'vikunja-api', 'openproject']);
function audit(db, today) {
  const has = name => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
  const fields = name => new Set(db.pragma('table_info(' + name + ')').map(c => c.name));
  const result = { version: 1, today, mode: 'read-only', from: '', through: '', targets: [], views: [], missing: [], invalidCases: 0 };
  const shift = n => new Date(+new Date(today + 'T12:00Z') + n * 86400000).toISOString().slice(0, 10);
  result.from = shift(-30);
  result.through = shift(90);
  const conns = new Map(), targets = new Map(), linked = { event: new Map(), task: new Map() };
  const cases=new Map(), labels=new Map(), access=new Set(), users=[];
  const counts=()=>({local:0,linked:0,unattributed:0,tasks:0,remote:0,oldNine:0});
  const columns=(table,names)=>{
    const cols=fields(table);
    return names.map(n=>cols.has(n)?n:'NULL AS '+n).join(',');
  };
  if (has('users')) {
    const fields=columns('users',['id','is_admin','active','allow_online','permissions_json','can_view_cases']);
    for (const user of db.prepare('SELECT '+fields+' FROM users ORDER BY id').iterate()) {
      if (user.active===0 || user.allow_online!==1) continue;
      let permissions;
      try { permissions=JSON.parse(user.permissions_json || '{}').online || {}; } catch (_) { continue; }
      if (!user.is_admin && !(permissions.viewCases??user.can_view_cases)) continue;
      users.push({id:user.id,all:!!user.is_admin || permissions.viewAllCases===true,number:users.length+1,targets:new Map()});
    }
  } else result.missing.push('users');
  if (has('case_access')) for(const r of db.prepare('SELECT case_id,user_id FROM case_access').iterate()) {
    access.add(JSON.stringify([r.case_id,r.user_id]));
  }
  const target = (kind, connection, ref) => {
    const key = JSON.stringify([kind, connection || '', ref || '']);
    if (!targets.has(key)) {
      const conn = conns.get(connection);
      const group = { target: targets.size + 1, kind, provider: connection ? conn?.provider || 'other' : 'local',
        account: conn?.account || 0, selected: null, enabled: conn?.enabled ?? null,
        total: 0, last30next90: 0,window:counts(), linked: 0, remote: 0, unattributed: 0, series: 0,
        openOrFuture: 0, overdue: 0, after90: 0, past: 0, missingUid: 0, withoutVersion: 0, private: 0 };
      result.targets.push(group);
      targets.set(key, group);
    }
    return targets.get(key);
  };
  if (has('calendar_connections')) {
    const cols = columns('calendar_connections',['id','provider','enabled','owner_user_id','visibility']);
    for (const c of db.prepare('SELECT '+cols+' FROM calendar_connections ORDER BY id').iterate()) {
      conns.set(c.id, { provider: known.has(c.provider) ? c.provider : 'other', account: conns.size + 1,
        enabled: c.enabled == null ? null : !!c.enabled,private:c.visibility==='private',owner:c.owner_user_id });
    }
  } else result.missing.push('calendar_connections');
  if (has('connection_calendars')) {
    for (const c of db.prepare('SELECT connection_id,kind,remote_id,selected FROM connection_calendars ORDER BY connection_id,kind,remote_id').iterate()) {
      if (c.kind === 'event' || c.kind === 'task') target(c.kind, c.connection_id, c.remote_id).selected = !!c.selected;
    }
  } else result.missing.push('connection_calendars');
  if (has('cases') && fields('cases').has('stammdaten_json')) {
    const cols=columns('cases',['id','label','owner_user_id','stammdaten_json']);
    for (const r of db.prepare('SELECT '+cols+' FROM cases').iterate()) {
      cases.set(r.id,r.owner_user_id);
      if (r.label) labels.set(r.label,labels.has(r.label)?null:r.id);
      try {
        const list = JSON.parse(r.stammdaten_json || '{}').fristen || [];
        if (!Array.isArray(list)) throw new Error();
        for (const fr of list) {
          for (const [kind, field] of [['event','calEventId'], ['task','todoId']]) {
            if (fr?.[field]) linked[kind].set(fr[field], fr.status !== 'erledigt' || linked[kind].get(fr[field]) === true);
          }
        }
      } catch (_) { result.invalidCases++; }
    }
  } else result.missing.push('cases.stammdaten_json');
  for (const [kind, table] of [['event','calendar_events'], ['task','todos']]) {
    if (!has(table)) { result.missing.push(table); continue; }
    const cols = fields(table), date = kind === 'event' ? 'start_at' : 'due_at';
    const names = ['id','connection_id','calendar_ref','external_uid','external_etag','recurrence_rule','visibility','owner_user_id','case_id','case_label',date,
      ...(kind === 'event' ? ['end_at'] : ['done','source_id','source_type'])];
    const query = 'SELECT ' + names.map(n => cols.has(n) ? n : 'NULL AS ' + n).join(',') + ' FROM ' + table + ' ORDER BY id';
    for (const key of names) if (!cols.has(key)) result.missing.push(table + '.' + key);
    for (const row of db.prepare(query).iterate()) {
      const t = target(kind, row.connection_id, row.calendar_ref), day = String(row[date] || '').slice(0, 10);
      const fr = linked[kind].get(row.id), series = !!row.recurrence_rule;
      const open = fr === true || (fr == null && kind === 'task' && !row.done);
      const future = day >= today || (kind === 'event' && String(row.end_at || '').slice(0, 10) >= today);
      t.total++;
      if (day >= result.from && day <= result.through) {
        t.last30next90++;
        const increment=group=>{
          if (fr!=null || (row.source_type && row.source_id)) group.linked++; else group.unattributed++;
          if (kind==='task') group.tasks++;
          if (row.connection_id) group.remote++; else group.local++;
          if (kind==='event' && fr===true && String(row.start_at).slice(11,16)==='09:00' &&
              String(row.end_at).slice(0,16)===day+'T09:30') group.oldNine++;
        };
        increment(t.window);
        const c=conns.get(row.connection_id), linkedCase=row.case_id || labels.get(row.case_label);
        for (const user of users) {
          if (c?.private && c.owner!==user.id || row.visibility==='private' && row.owner_user_id!==user.id) continue;
          if (!user.all && (row.case_id || row.case_label) && (!linkedCase || !cases.has(linkedCase) ||
              cases.get(linkedCase)!=null && cases.get(linkedCase)!==user.id && !access.has(JSON.stringify([linkedCase,user.id])))) continue;
          if (!user.targets.has(t.target)) user.targets.set(t.target,{user:user.number,target:t.target,...counts()});
          increment(user.targets.get(t.target));
        }
      }
      if (fr != null || (row.source_type && row.source_id)) t.linked++;
      else t.unattributed++;
      if (row.visibility === 'private') t.private++;
      if (row.connection_id) {
        t.remote++;
        if (!row.external_uid) t.missingUid++;
        if (!row.external_etag) t.withoutVersion++;
      }
      if (series) t.series++;
      if (open || future) t.openOrFuture++;
      else if (!series) t.past++;
      if (open && day && day < today) t.overdue++;
      if (day > result.through) t.after90++;
    }
  }
  for (const user of users) result.views.push(...user.targets.values());
  return result;
}
if (require.main === module || (process.argv[1] === '-' && module.id === '[stdin]')) {
  let db;
  try {
    const file = path.resolve(process.argv[2] || '');
    if (process.argv.length !== 3 || !fs.statSync(file).isFile()) throw new Error();
    const Database = require('better-sqlite3');
    db = new Database(file, { readonly: true, fileMustExist: true, timeout: 3000 });
    if (!db.readonly) throw new Error();
    db.pragma('query_only = ON');
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
    const report = db.transaction(() => audit(db, today)).deferred();
    process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  } catch (_) {
    process.stderr.write('Keine Diagnose möglich. Datenbankpfad, Schemaversion und Leserechte prüfen.\n');
    process.exitCode = 1;
  } finally { db?.close(); }
}
module.exports = { audit };
