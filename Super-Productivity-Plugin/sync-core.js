'use strict';
// Gemeinsam genutzte Logik des ausgelieferten plugin.js und der Node-Prüfungen.
// Die Zugangsdaten sind ausschließlich im gerätelokalen Secret gespeichert.
function normalizeBase(value) {
  let url;
  try { url = new URL(String(value).trim()); } catch { throw new Error('Serveradresse prüfen.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('HTTPS-Serveradresse ohne Anmeldedaten oder Parameter eingeben.');
  }
  return url.href.replace(/\/+$/, '');
}

function createClient({baseUrl, token, fetchImpl = fetch, signal}) {
  const base = normalizeBase(baseUrl);
  if (!/^bbtasks_[A-Za-z0-9_-]{43}$/.test(token)) throw new Error('Eigenes Aufgaben-Token im Betreuungsbüro erstellen.');
  async function call(path, body) {
    let response;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    const timer = setTimeout(cancel, 20000);
    try {
      if (signal?.aborted) throw new Error();
      signal?.addEventListener('abort',cancel,{once:true});
      // Der Server erlaubt CORS nur mit explizitem Bearer-Zugang. Kein
      // Sitzungscookie, kein Weiterleiten des Tokens an eine andere Adresse.
      response = await fetchImpl(base + '/api/ext/todos' + path, {
        method: body ? 'PUT' : 'GET', redirect:'error', credentials:'omit', cache:'no-store',
        headers:{Authorization:'Bearer ' + token,'Content-Type':'application/json'},
        body:body ? JSON.stringify(body) : undefined, signal:controller.signal
      });
      if (!response.ok) {
        const cause = response.status === 401 || response.status === 403 ? 'Zugang oder Berechtigung prüfen.'
          : response.status === 409 ? 'Aufgabe geändert. Erneut abgleichen.' : 'Server antwortet mit HTTP ' + response.status + '.';
        throw Object.assign(new Error(cause),{safe:true});
      }
      const json = await response.json();
      const valid = row => row && typeof row.id === 'string' && row.id && typeof row.title === 'string' &&
        typeof row.done === 'boolean' && typeof row.readOnly === 'boolean' && typeof row.statusVersion === 'string' && row.statusVersion;
      if (body ? !valid(json?.todo) || path !== '/' + encodeURIComponent(json.todo.id)
        : json?.scope !== 'tasks' || !json.subject || !Array.isArray(json.todos) || !json.todos.every(valid)
          || new Set(json.todos.map(t=>t.id)).size !== json.todos.length) throw new Error();
      return json;
    } catch (error) {
      if (error.safe) throw error;
      throw new Error('Büroserver, HTTPS-Adresse oder Verbindung prüfen. Kein vollständiger Abgleich.');
    } finally { clearTimeout(timer); signal?.removeEventListener('abort',cancel); }
  }
  return {listTodos:()=>call(''),updateTodo:(id,body)=>call('/'+encodeURIComponent(id),body)};
}

function taskTitle(remote) { return (remote.readOnly ? '🔒 ' : '') + remote.title; }
function taskDay(remote) { return (remote.dueAt || '').slice(0,10); }

// Nur im Büro erstellte Aufgaben sind zugeordnet. Die Versionsmarke erkennt
// zwischenzeitliche Änderungen unabhängig von den Uhren beider Geräte.
function reconcile({remoteTodos, spTasks, mapping, versions = {}}) {
  const ops = [];
  const spById = new Map(spTasks.map(t=>[String(t.id),t]));
  const seenRemote = new Set();
  for (const remote of remoteTodos) {
    const remoteId = String(remote.id);
    seenRemote.add(remoteId);
    const spId = Object.hasOwn(mapping, remoteId) && mapping[remoteId];
    const sp = spId ? spById.get(String(spId)) : null;
    if (!sp) {
      // Ein im Ziel archivierter oder verschobener Vorgang wird nicht neu
      // erzeugt und keine fremde Aufgabe anhand ihres Namens übernommen.
      if (!remote.done && !spId) ops.push({type:'sp-create',remote});
      continue;
    }
    const officeChanged = remote.statusVersion && versions[remoteId] !== remote.statusVersion;
    if (remote.done && !sp.isDone) { ops.push({type:'sp-complete',spId,remote}); continue; }
    if (!remote.done && sp.isDone) {
      if (remote.readOnly || officeChanged) ops.push({type:'sp-update',spId,remote,keepTime:!!sp.dueWithTime});
      else ops.push({type:'remote-complete',remoteId,remote});
      continue;
    }
    const titleDiffers = sp.title !== taskTitle(remote);
    const dueDiffers = !sp.dueWithTime && (sp.dueDay || '') !== taskDay(remote);
    if (!titleDiffers && !dueDiffers) continue;
    const remoteTime = String(remote.updatedAt || '').replace(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d)$/, '$1T$2Z');
    const changedInSp = remote.statusVersion ? !officeChanged : Number(sp.updatedAt || 0)>Date.parse(remoteTime);
    if (remote.readOnly || remote.statusOnly || remote.done || !changedInSp) {
      ops.push({type:'sp-update',spId,remote,keepTime:!!sp.dueWithTime});
    } else {
      const patch = {};
      if (titleDiffers) patch.title = sp.title;
      if (dueDiffers) patch.dueAt = sp.dueDay || '';
      ops.push({type:'remote-update',remoteId,remote,patch});
    }
  }
  for (const remoteId of Object.keys(mapping)) {
    // Eine zwischenzeitlich ausgeblendete Liste kann wieder erscheinen.
    // Solange die lokale Kopie noch existiert, bleibt ihre Zuordnung erhalten.
    if (!seenRemote.has(remoteId) && !spById.has(mapping[remoteId])) ops.push({type:'mapping-drop',remoteId});
  }
  return ops;
}

function newSpTasks({spTasks,mapping}) {
  const mapped = new Set(Object.values(mapping).map(String));
  return spTasks.filter(t=>!mapped.has(String(t.id)) && !t.isDone);
}
if (typeof module !== 'undefined') module.exports = {normalizeBase,createClient,taskTitle,taskDay,reconcile,newSpTasks};
