
window.__officeTimeZone=function(){return window.__currentUser?.systemTime?.timeZone||'Europe/Berlin';};
window.__formatOfficeTime=function(value,options){
  if(!value)return '—';
  var raw=String(value);
  // SQLite datetime('now') is UTC without a suffix. ISO offsets remain intact.
  if(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(raw))raw=raw.replace(' ','T')+'Z';
  var date=value instanceof Date?value:new Date(typeof value==='number'?value:raw);
  if(!Number.isFinite(date.getTime()))return '—';
  return date.toLocaleString('de-DE',Object.assign({timeZone:window.__officeTimeZone()},options||{}));
};

(function(){
  'use strict';
  var KEY='betreuungsbuero.theme.preference';
  var S={preference:'light',scheduleEnabled:false,effective:'light',userId:null};
  function cleanTheme(v){return v==='dark'?'dark':'light'}
  function readLocal(){
    try{
      var raw=JSON.parse(localStorage.getItem(KEY)||'{}');
      S.preference=cleanTheme(raw.preference);
      S.scheduleEnabled=!!raw.scheduleEnabled;
    }catch(_e){}
  }
  function writeLocal(){
    try{localStorage.setItem(KEY,JSON.stringify({preference:S.preference,scheduleEnabled:S.scheduleEnabled}))}catch(_e){}
  }
  function scheduledTheme(){
    var h=(new Date()).getHours();
    return (h>=19||h<7)?'dark':S.preference;
  }
  function iconSvg(theme){
    return theme==='dark'
      ?'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"></path></svg>'
      :'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.42-1.42M17.66 6.34l1.41-1.41"></path></svg>';
  }
  function refreshControls(){
    document.querySelectorAll('[data-theme-icon]').forEach(function(el){el.innerHTML=iconSvg(S.effective)});
    document.querySelectorAll('[data-theme-state]').forEach(function(el){el.textContent=S.effective==='dark'?'Dunkel':'Hell'});
    document.querySelectorAll('[data-theme-preference]').forEach(function(el){
      var active=el.getAttribute('data-theme-preference')===S.preference;
      el.classList.toggle('active',active);el.setAttribute('aria-pressed',String(active));
    });
    document.querySelectorAll('[data-theme-schedule]').forEach(function(el){el.checked=S.scheduleEnabled});
  }
  function apply(){
    S.effective=S.scheduleEnabled?scheduledTheme():S.preference;
    document.documentElement.setAttribute('data-theme',S.effective);
    document.documentElement.style.colorScheme=S.effective;
    refreshControls();
    return S.effective;
  }
  async function save(){
    writeLocal();
    if(window.__appMode!=='online'||!window.__currentUser)return {local:true};
    var res=await fetch('/api/user-prefs/theme',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({preference:S.preference,scheduleEnabled:S.scheduleEnabled})});
    var data=await res.json().catch(function(){return {}});
    if(!res.ok)throw new Error(data.error||'Darstellung konnte nicht gespeichert werden.');
    if(window.__currentUser){
      window.__currentUser.themePreference=S.preference;
      window.__currentUser.themeScheduleEnabled=S.scheduleEnabled;
    }
    return data;
  }
  readLocal();apply();
  window.AppTheme={
    apply:apply,
    getState:function(){return Object.assign({},S)},
    loadUser:function(user){
      if(user&&user.id!=null){
        S.userId=user.id;
        S.preference=cleanTheme(user.themePreference);
        S.scheduleEnabled=!!user.themeScheduleEnabled;
        writeLocal();
      }
      return apply();
    },
    setPreference:async function(value,options){
      S.preference=cleanTheme(value);
      apply();
      if(options&&options.persist)return save();
      writeLocal();return {local:true};
    },
    setScheduleEnabled:async function(value,options){
      S.scheduleEnabled=!!value;
      apply();
      if(options&&options.persist)return save();
      writeLocal();return {local:true};
    },
    togglePreference:async function(options){
      S.scheduleEnabled=false;
      S.preference=S.effective==='dark'?'light':'dark';
      apply();
      if(!options||options.persist!==false)return save();
      writeLocal();return {local:true};
    },
    save:save
  };
  setInterval(apply,60000);
})();
