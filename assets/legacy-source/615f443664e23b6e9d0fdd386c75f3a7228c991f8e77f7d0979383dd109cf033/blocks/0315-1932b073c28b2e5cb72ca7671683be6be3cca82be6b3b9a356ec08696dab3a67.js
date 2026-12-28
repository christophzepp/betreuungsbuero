
(function(){
  const previousClosingStatus=window.v15772ClosingStatus;
  if(typeof previousClosingStatus!=='function')return;
  window.v15772ClosingStatus=function(){
    const status=previousClosingStatus.apply(this,arguments);
    // Nur im LOKAL-Modus relevant - im Online-Modus leben Kalender/Aufgaben serverseitig in der DB,
    // nicht in localStorage (die beiden Schluessel bleiben dort ungenutzt/leer).
    const calTodoCurrent=(typeof window.isBueroLocalMode==='function'&&!window.isBueroLocalMode())||typeof window.calendarTodoJsonIsCurrent!=='function'||window.calendarTodoJsonIsCurrent();
    return {...status,calendarTodoJson:calTodoCurrent,safe:status.safe&&calTodoCurrent};
  };
})();
