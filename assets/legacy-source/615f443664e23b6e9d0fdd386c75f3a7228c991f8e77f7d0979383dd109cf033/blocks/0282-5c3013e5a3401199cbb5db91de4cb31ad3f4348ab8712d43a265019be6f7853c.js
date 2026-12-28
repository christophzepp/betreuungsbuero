
(function(){
  /* Phase 2.1: bürobezogene KI-/Versand-Zugangsdaten im Online-Modus. Wird NIE in state/localStorage
     geschrieben (siehe login-gate-script-v1: window.__officeCredentials lebt nur im Arbeitsspeicher
     der Sitzung) - die Zugangsdaten werden ausschließlich unmittelbar vor der jeweiligen Netzwerk-
     anfrage in eine kopierte Konfiguration eingemischt, nach etabliertem "später-gewinnt"-Muster
     (wie providerCall selbst schon mehrfach in dieser Datei überschrieben wird).

     Provider-übergreifend nutzt praktisch jeder KI-Aufruf im Programm providerCall als gemeinsamen
     Funnel - ein einziger Wrap genügt daher für Formularausfüllung, Fallbesprechung, Rechnungslegung
     und Kontoauszugsprüfung gleichermaßen. */
  if(typeof providerCall==='function'){
    const providerCallBeforeOfficeCreds=window.providerCall||providerCall;
    window.providerCall=async function(prompt,schema,c,files=[],phase='analysis',supplementalFiles){
      let cfg=c;
      const cur=(c&&c.provider&&c[c.provider])||{};
      const office=window.__appMode==='online'?window.__officeCredentials?.aiConfig?.[c?.provider]:null;
      /* DER BÜRO-SCHLÜSSEL GEWINNT (Nutzerentscheidung 30.08.2026). Hat das Büro für diesen
         Anbieter einen Schlüssel hinterlegt, gilt er - auch wenn im Browser noch ein alter
         persönlicher steht. Nur wo das Büro nichts hat, zählt der eigene.
         Vorher war es umgekehrt (Browser vor Büro); das war der Grund, warum es ZWEI
         Schlüsselmasken brauchte und niemand mehr wusste, welcher Schlüssel tatsächlich
         benutzt wird. Modell und Endpunkt bleiben persönlich wählbar - sie sind keine
         Zugangsdaten (der Büro-Wert füllt nur die Lücke). */
      if(office&&office.apiKey){
        cfg={...c,[c.provider]:{...cur,apiKey:office.apiKey,model:cur.model||office.model,endpoint:cur.endpoint||office.endpoint}};
      }
      return providerCallBeforeOfficeCreds(prompt,schema,cfg,files,phase,supplementalFiles);
    };
    try{providerCall=window.providerCall}catch(_e){}
  }

  if(typeof aiProviderKeyConfigured==='function'){
    const aiProviderKeyConfiguredBeforeOffice=window.aiProviderKeyConfigured||aiProviderKeyConfigured;
    window.aiProviderKeyConfigured=function(provider){
      if(window.__appMode==='online'&&window.__officeCredentials?.aiConfig?.[provider]?.apiKey)return true;
      return aiProviderKeyConfiguredBeforeOffice(provider);
    };
    try{aiProviderKeyConfigured=window.aiProviderKeyConfigured}catch(_e){}
  }

  if(typeof getExportGlobal==='function'){
    const getExportGlobalBeforeOffice=window.getExportGlobal||getExportGlobal;
    window.getExportGlobal=function(){
      const g=getExportGlobalBeforeOffice();
      if(window.__appMode==='online'&&window.__officeCredentials?.sendCredentials){
        const sc=window.__officeCredentials.sendCredentials;
        if(sc.ebo){
          g.eboUsername=sc.ebo.username||'';
          g.eboPassword=sc.ebo.password||'';
          g.eboLoginUrl=sc.ebo.loginUrl||g.eboLoginUrl;
          g.eboInboxUrl=sc.ebo.inboxUrl||g.eboInboxUrl;
        }
        if(sc.simplefax){
          g.simpleFaxUsername=sc.simplefax.username||'';
          g.simpleFaxPassword=sc.simplefax.password||'';
          g.simpleFaxLoginUrl=sc.simplefax.loginUrl||g.simpleFaxLoginUrl;
          g.simpleFaxInboxUrl=sc.simplefax.inboxUrl||g.simpleFaxInboxUrl;
          g.simpleFaxComposeUrl=sc.simplefax.composeUrl||g.simpleFaxComposeUrl;
        }
      }
      return g;
    };
    try{getExportGlobal=window.getExportGlobal}catch(_e){}
  }
})();
