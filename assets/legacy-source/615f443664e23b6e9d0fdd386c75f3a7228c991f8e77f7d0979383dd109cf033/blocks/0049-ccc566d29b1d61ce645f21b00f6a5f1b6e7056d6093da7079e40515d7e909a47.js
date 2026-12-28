
(function(){
  'use strict';
  function appTheme(doc){
    var win=(doc&&doc.defaultView)||window,state=null;
    try{state=win.AppTheme&&win.AppTheme.getState&&win.AppTheme.getState();}catch(_e){}
    if(!state){
      try{state=window.AppTheme&&window.AppTheme.getState&&window.AppTheme.getState();}catch(_e2){}
    }
    var theme=state&&state.effective;
    if(!theme&&doc&&doc.documentElement)theme=doc.documentElement.getAttribute('data-theme');
    return theme==='dark'?'dark':'light';
  }
  window.__AIChatTheme={
    initial:function(key,darkValue,doc){
      try{
        var value=localStorage.getItem(key);
        if(value!==null)return value===darkValue?'dark':'light';
      }catch(_e){}
      return appTheme(doc||document);
    },
    apply:function(host,darkClass,theme){
      if(!host)return theme;
      var dark=theme==='dark';
      host.classList.toggle(darkClass,dark);
      host.setAttribute('data-ai-chat-theme',dark?'dark':'light');
      return dark?'dark':'light';
    },
    save:function(key,theme,darkValue,lightValue){
      try{
        localStorage.setItem(
          key,
          theme==='dark'?(darkValue||'dark'):(lightValue||'light')
        );
      }catch(_e){}
    },
    appTheme:appTheme
  };
})();
