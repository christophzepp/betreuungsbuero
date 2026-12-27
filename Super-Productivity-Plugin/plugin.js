/* global PluginAPI */
'use strict';
// Der Server setzt beim ZIP-Download den Kern in diese lokale Funktion ein.
// Super Productivity führt nur den Einstiegspunkt plugin.js aus.
(function (api) {
  const core = (function () {
    const module = {exports:{}};
    /* BB_SYNC_CORE */
    return module.exports;
  })();
  if (!core.reconcile) throw new Error('Bitte das Plugin-ZIP aus den Büroeinstellungen installieren.');
  const secret = 'officeTasks';
  const notice = (msg,type='SUCCESS') => api.showSnack({msg,type});
  const cancelled = new AbortController();
  let active, busy = false, editor, timer, interval, lastError = '', stopped = false;
  const fail = err => {
    const text = err?.safe ? err.message : 'Büroabgleich fehlgeschlagen. Verbindung und gewähltes Projekt prüfen.';
    if (!stopped && text !== lastError) notice(text,'ERROR');
    lastError = text;
  };
  async function mappingKey(config) {
    const key = JSON.stringify([config.baseUrl,config.subject,config.projectId]);
    const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
    return 'bb-'+Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('').slice(0,40);
  }
  function client(config) {
    return core.createClient({...config,signal:cancelled.signal});
  }
  async function runSync(manual=false) {
    if (busy || stopped || editor) return;
    if (!active) { if (manual) await configure(); return; }
    busy = true;
    if (manual) lastError = '';
    try {
      const config = active, connection = client(config), key = await mappingKey(config);
      const [remote,tasks,projects,raw] = await Promise.all([
        connection.listTodos(), api.getTasks(), api.getAllProjects(), api.loadSyncedData(key)
      ]);
      if (remote.subject !== config.subject || !projects.some(p=>p.id === config.projectId && !p.isArchived)) throw new Error();
      const saved = raw ? JSON.parse(raw) : {mapping:{},versions:{}};
      if (!saved.mapping || !saved.versions || typeof saved.mapping !== 'object' || Array.isArray(saved.mapping) ||
          typeof saved.versions !== 'object' || Array.isArray(saved.versions) ||
          !Object.values(saved.mapping).every(id=>typeof id === 'string' && id) ||
          new Set(Object.values(saved.mapping)).size !== Object.keys(saved.mapping).length) throw new Error();
      const mapping = Object.assign(Object.create(null),saved.mapping);
      const versions = Object.assign(Object.create(null),saved.versions);
      const spTasks = tasks.filter(t=>t.projectId === config.projectId);
      const operations = core.reconcile({remoteTodos:remote.todos,spTasks,mapping,versions});
      const persist = () => api.persistDataSynced(JSON.stringify({mapping,versions}),key);
      let changed = 0;
      for (const op of operations) {
        if (stopped) return;
        const row = op.remote;
        if (op.type === 'sp-create') {
          const id = await api.addTask({projectId:config.projectId,title:core.taskTitle(row),
            dueDay:core.taskDay(row) || null,isIgnoreShortSyntax:true});
          if (!id) throw new Error();
          mapping[row.id] = String(id);
          versions[row.id] = row.statusVersion;
          // Nach einer fehlgeschlagenen Zuordnung nicht erneut importieren.
          try { await persist(); } catch (error) { active = null; throw error; }
        } else if (op.type === 'sp-update') {
          const fields = {title:core.taskTitle(row),isDone:row.done};
          if (!op.keepTime) fields.dueDay = core.taskDay(row) || null;
          await api.updateTask(op.spId,fields,{isIgnoreShortSyntax:true});
        } else if (op.type === 'sp-complete') {
          await api.updateTask(op.spId,{isDone:true});
        } else if (op.type === 'remote-complete' || op.type === 'remote-update') {
          const reply = await connection.updateTodo(row.id,{
            ...(op.patch || {done:true}),statusVersion:row.statusVersion
          });
          row.statusVersion = reply.todo.statusVersion;
        } else if (op.type === 'mapping-drop') {
          delete mapping[op.remoteId];
          delete versions[op.remoteId];
          continue;
        }
        changed++;
      }
      const visible = new Set(spTasks.map(t=>t.id));
      for (const row of remote.todos) if (visible.has(mapping[row.id])) versions[row.id] = row.statusVersion;
      if (!stopped && JSON.stringify({mapping,versions}) !== raw) await persist();
      lastError = '';
      if (manual && !stopped) notice('Büroabgleich abgeschlossen. Änderungen: '+changed);
    } catch (error) { fail(error); }
    finally {busy = false;}
  }
  async function configure() {
    if (busy || stopped || editor) return;
    const dialog = editor = document.createElement('dialog');
    dialog.style.cssText='max-width:min(440px,90vw);border:1px solid #8195a6;border-radius:12px;padding:22px;color-scheme:light dark';
    dialog.innerHTML = '<form style="display:grid;gap:12px"><strong>Betreuungsbüro Sync</strong>'+
      '<label>HTTPS-Adresse des Büros<input style="display:block;width:100%" required name="base" type="url" placeholder="https://buero.example"></label>'+
      '<label>Aufgaben-Token<input style="display:block;width:100%" name="token" autocomplete="off" type="password"></label>'+
      '<label>Eigenes Zielprojekt<select name="project" style="display:block;width:100%" required></select></label>'+
      '<small>Das Zielprojekt kann über Super Productivity weitergegeben werden. Bitte ein eigenes, nicht geteiltes Projekt verwenden. Nur einen Rechner für den Abgleich einrichten. Trennen lässt vorhandene Aufgaben bestehen.</small>'+
      '<output role="status"></output><div style="display:flex;flex-wrap:wrap;gap:8px"><button type="submit">Prüfen und verbinden</button>'+
      '<button type="button" name="disconnect">Trennen</button><button type="button" name="cancel">Abbrechen</button></div></form>';
    const form = dialog.querySelector('form'), ui = form.elements;
    const status = form.querySelector('output');
    const close = () => {ui.token.value='';dialog.remove();editor=null;};
    dialog.addEventListener('close',close,{once:true});
    ui.cancel.onclick = () => dialog.close();
    ui.disconnect.hidden = !active;
    ui.disconnect.onclick = async () => {
      try { await api.deleteSecret(secret); active = null; dialog.close(); notice('Getrennt. Zugang zusätzlich im Büro widerrufen.'); }
      catch { status.textContent='Zugang konnte nicht entfernt werden.'; }
    };
    ui.base.value = active?.baseUrl || '';
    ui.token.required = !active;
    ui.token.placeholder = active ? 'Gespeichert für diese Adresse' : 'bbtasks_…';
    ui.project.append(new Option('Projekt wählen',''));
    try {
      for (const project of await api.getAllProjects()) {
        if (!project.isArchived) ui.project.append(new Option(project.title,project.id));
      }
      if (active) ui.project.value = active.projectId;
      if (stopped) {close();return;}
      document.body.append(dialog);
      dialog.showModal();
    } catch (error) { close(); fail(error); return; }
    form.onsubmit = async event => {
      event.preventDefault();
      if (busy) return;
      busy = true;
      status.textContent = 'Zugang wird geprüft …';
      for (const item of form.querySelectorAll('button,input,select')) item.disabled=true;
      dialog.oncancel=e=>e.preventDefault();
      let saved = false;
      try {
        const baseUrl = core.normalizeBase(ui.base.value);
        const token = ui.token.value.trim() || (baseUrl===active?.baseUrl ? active.token : '');
        const config = {baseUrl,token,projectId:ui.project.value};
        const remote = await client(config).listTodos();
        if (stopped) return;
        config.subject = remote.subject;
        await api.setSecret(secret,JSON.stringify(config));
        active = config;
        saved = true;
        close();
      } catch {
        status.textContent='Anmeldung fehlgeschlagen. Serveradresse, Aufgaben-Token und Online-Rechte prüfen.';
      } finally {
        busy=false;
        for (const item of form.querySelectorAll('button,input,select')) item.disabled=false;
        dialog.oncancel=null;
      }
      if (saved) await runSync(true);
    };
  }
  function changed() {
    if (!active || stopped || busy) return;
    clearTimeout(timer);
    timer = setTimeout(()=>runSync(),2500);
  }
  async function start() {
    try {
      const old = await api.loadSyncedData();
      if (old && JSON.parse(old)?.cfg?.token) {
        await api.persistDataSynced('{}');
        notice('Das frühere Erweiterungs-Token bitte im Büro widerrufen und einen Aufgaben-Zugang erstellen.','WARNING');
      }
      const saved = await api.getSecret(secret);
      if (stopped) return;
      active = saved ? JSON.parse(saved) : null;
      interval = setInterval(()=>runSync(),60000);
      if (active) await runSync();
      else notice('Zum Einrichten auf „Büro-Sync“ klicken.','INFO');
    } catch (error) { fail(error); }
  }
  api.registerConfigHandler(configure);
  api.registerHeaderButton({label:'Büro-Sync',icon:'sync',onClick:()=>runSync(true)});
  api.registerHook('taskComplete',changed);
  api.registerHook('taskUpdate',changed);
  api.onUnload?.(()=>{
    stopped=true;
    cancelled.abort();
    clearTimeout(timer);
    clearInterval(interval);
    editor?.close();
  });
  if (api.onReady) api.onReady(start); else start();
})(PluginAPI);
