  const operations=(()=>{
    const states={queued:'Wartet auf den Testdienst',working:'Testtransport läuft',retry:'Erneuter Versuch geplant',
      blocked:'Datensatz nicht prüfbar',cancelled:'Abgebrochen',uncertain:'Ausgang unklar',error:'Prüfung erforderlich',ready:'Testkopie zum Abruf bereit',collected:'Testkopie abgeholt'};
    const certStates={future:'Noch nicht gültig',expired:'Abgelaufen',urgent:'Läuft in höchstens 7 Tagen ab',
      warning:'Läuft in höchstens 30 Tagen ab',current:'Laufzeit unauffällig'};
    const jobFor=m=>box.jobs?.find(j=>j.id===(m.labSourceId||m.id));
    let settings;
    const labelFor=m=>m.simulation?'Testkopie':states[jobFor(m)?.state];
    function cert(c){
      return `<div class="eb-box"><div class="eb-row"><strong class="eb-grow">${h(c.label)}</strong>${h(c.purpose)}</div>
        <div class="${c.state==='current'?'eb-sub':'eb-alert'}">${h(certStates[c.state])} · ${h(when(c.notAfter))}</div>
        <details><summary>Öffentliches Zertifikat</summary>
          ${data([['Inhaber',c.subject],['Aussteller',c.issuer],['Gültig ab',when(c.notBefore)],['Seriennummer',c.serial],['SHA-256',c.fingerprint]])}
          <div class="eb-actions">${button('ops-der','DER laden','','import',c.id)}${button('ops-remove','Entfernen','eb-danger eb-plain','',c.id)}</div></details></div>`;
    }
    async function dashboard(){
      const r=await api('/control');
      Object.assign(box,r);settings=r.control;folder='ops';current=null;dirty=false;
      const health={off:'Ausgeschaltet',ready:'Bereit',error:'Nicht erreichbar'};
      panel('Zertifikate und Testbetrieb',`<p>Hier überwachst du öffentliche Zertifikate. Private Schlüssel, PINs und Kennwörter gehören nicht in dieses Postfach.</p>
        <h3>Zertifikate · ${settings.certs.length}</h3>
        ${settings.certs.map(cert).join('')||'<div class="eb-sub">Noch keine Laufzeitüberwachung eingerichtet.</div>'}
        <details class="eb-box"><summary>Öffentliches Zertifikat hinzufügen</summary>
        <div class="eb-pair">${input('Bezeichnung','certLabel','',80)}
        <label>Verwendung<select name="certPurpose">${opts(r.purposes.map(x=>[x,x]))}</select></label></div>
        <label>Eine öffentliche X.509-Datei in DER oder PEM<input type="file" name="certFile" accept=".cer,.crt,.der,.pem"></label>
        <p>Warnungen ab 30 und 7 Tagen. Der Import erteilt kein Vertrauen und ändert keine Identität.</p>
        ${button('ops-add','Laufzeit überwachen','eb-main')}</details>
        <h3>Dienste</h3>${data([['OSCI-Testdienst',health[r.health]],['DSS-Signaturprüfung',r.dssEnabled?'Lokal eingerichtet':'Ausgeschaltet']])}
        <div class="eb-alert">Keine Verbindung zur Justiz. Der Testabruf übernimmt ausschließlich eigene, bereits geprüfte Testkopien.</div>
        ${r.labEnabled?`<div class="eb-box"><h3>Automatischer Testabruf</h3>
          <label class="eb-check"><input name="auto" type="checkbox" ${settings.auto?'checked':''}> Aktiviert</label>
          <label>Intervall in Minuten<input type="number" min="15" max="1440" name="minutes" value="${settings.minutes}"></label>
          ${data([['Letzter Abruf',settings.last?when(settings.last):'Noch kein Abruf'],
            ['Ergebnis',settings.lastState==='error'?'Unvollständig. Testkopien bleiben zur Prüfung erhalten.':
              settings.lastState==='running'?'Wird verarbeitet':settings.lastState==='complete'?settings.lastCount+' abgeholt':''],
            ['Nächster Versuch',settings.next?when(settings.next):'Automatik aus']])}
          <div class="eb-row">${button('ops-schedule','Zeitplan speichern','eb-main')}${button('ops-poll','Jetzt abrufen','','refresh')}</div></div>`:''}
        <div class="eb-row">${button('ops-home','Aktualisieren','','refresh')}${button('folder','Zum Posteingang','','inbox','inbox')}</div>`);
    }
    function checkLabel(check){
      return check.signatures.length?check.signatures.map(s=>`<div class="eb-box">
        <strong>${s.integrity?'Signierte Daten technisch intakt':'Integrität der signierten Daten nicht bestätigt'}</strong>
        ${data([['Angegebenes Format',s.format],['Ergebnis',s.indication],['Detail',s.detail],['Name laut Zertifikat',s.subject],['Seriennummer',s.serial],
          ['Angegebene Signaturzeit',s.signingTime?when(s.signingTime):'']])}</div>`).join(''):'<p>Keine auswertbare Signatur gefunden.</p>';
    }
    function file(m,f) {
      if(m.kind==='draft'||f.receipt||f.original||!/\.(pdf|(?:pdf|tiff?)\.(?:pkcs7|p7s))$/i.test(f.name))return '';
      const result=m.signatureChecks?.[f.id];
      return (box.dssEnabled?button('ops-dss','Signatur prüfen','','',f.id):'')+
        (result?`<details class="eb-verification"><summary>DSS-Prüfung · ${h(when(result.checkedAt))}</summary>${checkLabel(result)}
          <small>Die Prüfung betrifft die signierten Daten. Spätere Änderungen am PDF sind möglich. Qualifikation, Vertrauenskette und Sperrstatus bleiben offen.</small></details>`:'');
    }
    function detail(m) {
      if(m.kind==='draft')return '';
      const job=jobFor(m);
      const prepared=box.labEnabled&&box.canPrepare&&m.kind==='prepared';
      const test=prepared&&/^DE\.Test\./i.test(m.fromSafeId)&&/^DE\.Test\./i.test(m.toSafeId);
      const history=job?`<div class="eb-box"><strong>Testbetrieb · ${h(states[job.state])}</strong>
        ${data([['OSCI-Testkennung',job.messageId],['Simulierter Eingang',job.creation?when(job.creation):''],['Simulierte Abholung',job.reception?when(job.reception):''],
          ['Wiederholung',job.state==='retry'?when(job.due):''],['Hinweis',job.history.at(-1)?.reason]])}
        <details><summary>Verlauf anzeigen</summary>${job.history.map(v=>`<p>${h(when(v.at))} · ${h(states[v.state])} ${h(v.reason)}</p>`).join('')}</details></div>`:'';
      return history+(prepared&&!test?'<small>Testtransport nur mit zwei eingerichteten Testkennungen möglich.</small>':'')+`<div class="eb-actions">${button('ops-archive','Archiv laden','','import')}
        ${test&&(!job||['cancelled','retry','error','uncertain'].includes(job.state))?button('ops-send',job?'Test wiederholen':'OSCI-Test starten'):''}
        ${test&&['queued','retry'].includes(job?.state)?button('ops-cancel','Test abbrechen'):''}
        ${job?button('ops-state','Status laden','','refresh'):''}
        ${job?.state==='ready'?button('ops-poll','Testkopie abrufen'):''}
        ${job?.inboxId&&!m.simulation?button('ops-inbox','Testkopie anzeigen','','inbox',job.inboxId):''}</div>`;
    }
    async function act(key,value,m) {
      const path='/messages/'+m?.id;
      if(key==='ops-home'){if(leave())return dashboard();return;}
      if(key==='ops-archive'){
        if(!confirm('Das Archiv enthält unverschlüsselte Nachrichten, Originaldateien und Belege. Nur an einem geschützten Ort speichern. Fortfahren?'))return;
        const blob=await api(path+'/archive','POST',{revision:m.revision,confirm:true},true);
        return saveBlob(blob,'eBO-Archiv-'+m.id+'.zip');
      }
      if(key==='ops-dss'){
        if(!confirm('Dokument im internen DSS-Dienst prüfen? Die Offline-Prüfung bestätigt keine qualifizierte Signatur.'))return;
        const {message}=await api(path+'/verify/'+value,'POST',{revision:m.revision,confirm:true});
        adopt(message);notice('DSS-Prüfung gespeichert. Das Ergebnis steht bei der gewählten Datei.');return;
      }
      if(key==='ops-inbox'){await load();return adopt((await api('/messages/'+value)).message);}
      if(key==='ops-state'){box=await api('/');return list((await api(path)).message);}
      if(key==='ops-send'||key==='ops-cancel'){
        const send=key==='ops-send';
        if(!confirm(send?'Ich bestätige, dass diese Nachricht nur synthetische Testdaten enthält. Lokalen Test ohne Zustellung starten?':'Wartenden Testauftrag abbrechen?'))return;
        await api(path+'/lab',send?'POST':'DELETE',{revision:m.revision,profileRevision:box.profile.revision,confirmTest:send,jobRevision:jobFor(m)?.revision});
        box=await api('/');return list((await api(path)).message);
      }
      if(key==='ops-poll'){
        if(!leave())return;
        const r=await api('/lab/pickup','POST',{});
        box=await api('/');
        if(m)list((await api(path)).message);else await dashboard();
        notice(r.waiting?'Der letzte Testabruf liegt weniger als 15 Minuten zurück.':
          r.errors?'Nicht alle Testnachrichten konnten übernommen werden.':r.count+' Testkopien abgeholt.',!!r.errors);
        return;
      }
      if(key==='ops-der')return download('/certificates/'+value,'Zertifikat-'+value+'.der');
      const fields={revision:settings.revision};
      if(key==='ops-schedule')Object.assign(fields,{action:'schedule',minutes:Number(val('minutes')),auto:named('auto').checked});
      if(key==='ops-remove'){
        if(!confirm('Öffentliches Zertifikat aus der Laufzeitüberwachung entfernen?'))return;
        Object.assign(fields,{action:'remove',confirm:true,id:value});
      }
      if(key==='ops-add'){
        const f=named('certFile').files[0];
        if(!f||!f.size||f.size>49152)throw Error('Bitte eine öffentliche Zertifikatsdatei bis 48 KiB wählen.');
        if(/PRIVATE KEY/.test(await f.text()))throw Error('Keine privaten Schlüssel hochladen.');
        Object.assign(fields,{action:'watch',purpose:val('certPurpose'),label:val('certLabel'),data:(await asPayload(f)).base64});
      }
      if(fields.action){await api('/control','PUT',fields);await dashboard();notice('Einstellungen gespeichert.');}
    }
    return {act,file,detail,labelFor,checkLabel};
  })();
