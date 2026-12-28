
(function(){
  const previousClosingStatus=window.v15772ClosingStatus;
  if(typeof previousClosingStatus!=='function')return;
  window.v15772ClosingStatus=function(){
    const status=previousClosingStatus.apply(this,arguments);
    const credCurrent=typeof window.credentialsIsCurrent!=='function'||window.credentialsIsCurrent();
    // Büroverwaltung (Excel) ist nur im LOKAL-Modus Teil dieses Schutzmechanismus - der Online-Modus
    // hat ein eigenes, unabhaengiges Sicherungssystem (siehe updateBuerverwaltungIndicator), das nicht
    // Teil dieser Schliessen-Kette ist.
    const bueroCurrent=(typeof window.isBueroLocalMode==='function'&&!window.isBueroLocalMode())||typeof window.bueroLocalIsCurrent!=='function'||window.bueroLocalIsCurrent();
    return {...status,credentialsJson:credCurrent,bueroExcel:bueroCurrent,safe:status.safe&&credCurrent&&bueroCurrent};
  };
})();
