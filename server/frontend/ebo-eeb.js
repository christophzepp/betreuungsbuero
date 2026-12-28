  function eeb(key,m) {
    const reasons=[['','Bitte auswählen'],['1','Zustellungsempfänger nicht am Verfahren beteiligt'],
      ['2','Inhalt der Sendung unklar oder unvollständig'],['3','Zertifikatsprüfung fehlgeschlagen']];
    const shortReasons=[['','Bitte auswählen'],['1','Nicht beteiligt'],['2','Inhalt unklar oder fehlt'],['3','Zertifikatsfehler']];
    const day=value=>value?.split('-').reverse().join('.');
    const summary=()=>data([['Anfordernde Stelle',m.from],['Zustellung an',m.to],
      ['Antwort von',box.profile.from||'Noch nicht im Profil eingetragen'],['Gegenzeichen',m.ownRef],
      ['Anforderung vom',day(m.eebIssuedOn)],['Bezug',m.messageId]]);
    if(key==='detail') {
      if(m.eeb) {
        const answer=m.eeb;
        return `<div class="eb-box"><strong>${answer.receivedOn?'Empfangsbekenntnis':'Störungsmeldung'}</strong>
          ${data([['Empfangsdatum',day(answer.receivedOn)],['Störung',lookup(reasons,answer.reasonCode)],
            ['Erläuterung',answer.reason],['Vertretung',answer.representative?'Ja':''],['Bezug',m.replyTo]])}
          ${m.kind==='prepared'&&m.replyId?button('eeb-source','Zum Eingang','','inbox'):''}</div>`;
      }
      if(m.kind!=='inbox'||!m.eebRequested)return '';
      if(m.simulation)return '<div class="eb-box">Testkopie mit eEB-Anforderung. Eine Antwort ist gesperrt.</div>';
      return `<div class="eb-box"><strong>Elektronisches Empfangsbekenntnis angefordert</strong>
        <p class="eb-sub">${m.eebReplyId?'Antwort lokal vorbereitet. Ein Versand ist nicht erfolgt.':
          'Prüfe die Zustellung und die Dokumente vor der Entscheidung. Der Import löst keine Antwort aus.'}</p>
        ${m.eebFiles?.length?data([['Betroffene Dateien',m.eebFiles.join(', ')]]):''}
        ${m.eebReplyId?button('eeb-answer','Vorbereitetes eEB öffnen','','prepared'):
          box.canPrepare?button('eeb-open','eEB bearbeiten','eb-main','reply'):'Für die Vorbereitung fehlt die Berechtigung.'}</div>`;
    }
    if(key==='eeb-source'||key==='eeb-answer') {
      return api('/messages/'+(key==='eeb-source'?m.replyId:m.eebReplyId)).then(r=>adopt(r.message));
    }
    const route='/messages/'+m.id+'/eeb';
    if(key==='eeb-open')return api(route).then(preview=>{
      if(preview.revision!==m.revision)throw Error('Der Eingang wurde geändert. Bitte neu laden.');
      Object.assign(m,preview);
      panel('eEB bearbeiten',`${summary()}
        <div class="eb-box"><strong>Dokumente der Anforderung</strong>
          ${m.eebFiles.map(name=>`<div>${h(name)}${m.missing.includes(name)?' · fehlt':''}</div>`).join('')}</div>
        <div class="eb-alert">${m.missing.length?'Der Import ist unvollständig. Eine Empfangsbestätigung ist gesperrt. ':''}
          Vergleiche die Angaben mit dem Original. Die Vorbereitung ersetzt keine Übermittlung an das Gericht.</div>
        <div class="eb-actions">${!box.profile.from?button('profile','Profil einrichten','eb-main'):
          (m.missing.length?'':button('eeb-positive','Empfang bestätigen','eb-main'))+button('eeb-negative','Störung melden')}
          ${button('cancel','Zurück')}</div>`);
    });
    if(key==='eeb-positive'||key==='eeb-negative') {
      const positive=key==='eeb-positive';
      const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(new Date());
      panel(positive?'Empfang bestätigen':'Störung melden',`${summary()}
        ${positive?`<label>Empfangsdatum<input type="date" name="eebDate" min="${h(m.eebIssuedOn||'')}" max="${today}" required></label>
          <p class="eb-sub">Trage das zutreffende Datum ein. Das Importdatum wird nicht übernommen.</p>`:
          `<label>Störungsgrund<select name="eebCode" aria-describedby="eb-eeb-reason" required>${opts(shortReasons,'')}</select></label>
          <div class="eb-sub" role="status" id="eb-eeb-reason"></div>
          ${input('Erläuterung (optional)','eebReason','',500)}`}
        <label class="eb-check"><input type="checkbox" name="eebRepresentative"> Ich handle als berechtigte Vertretung mit dem angegebenen Absenderprofil.</label>
        <div class="eb-alert">Die Entscheidung wird für diesen Eingang festgeschrieben. Es erfolgt kein Versand. Übermittle die Antwort gesondert über den vorgesehenen Weg.</div>
        <label class="eb-check"><input type="checkbox" name="eebConfirm"> ${positive?
          'Ich habe die betreffenden Dokumente und meine Berechtigung geprüft und bestätige den Empfang zum angegebenen Datum.':
          'Ich habe meine Berechtigung und den Grund geprüft und möchte diese Störung melden.'}</label>
        <div class="eb-actions">${button('eeb-save',positive?'eEB lokal vorbereiten':'Störungsmeldung lokal vorbereiten','eb-main')}
          ${button('cancel','Abbrechen')}</div>`);
      if(!positive)named('eebCode').addEventListener('change',()=>{
        el('#eb-eeb-reason').textContent=lookup(reasons,val('eebCode'))||'';
      });
      return;
    }
    if(key==='eeb-save') {
      const positive=!!named('eebDate');
      if(positive&&!val('eebDate'))throw Error('Bitte das Empfangsdatum eintragen.');
      if(!positive&&!val('eebCode'))throw Error('Bitte einen Störungsgrund auswählen.');
      if(!named('eebConfirm')?.checked)throw Error('Bitte die Entscheidung ausdrücklich bestätigen.');
      const body={revision:m.revision,profileRevision:box.profile.revision,confirm:true,
        representative:named('eebRepresentative').checked,
        ...(positive?{receivedOn:val('eebDate')}:{reasonCode:val('eebCode'),reason:val('eebReason')})};
      return api(route,'POST',body).then(({message,source})=>{
        box.messages=box.messages.map(row=>row.id===source.id?{...row,revision:source.revision,eebReplyId:message.id}:row);
        adopt(message);
        notice('eEB-Antwort im Ausgang vorbereitet. Es wurde nichts versendet.');
      });
    }
  }
