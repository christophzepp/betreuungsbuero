
(function(){
  const previousClosingStatus=window.v15772ClosingStatus;
  if(typeof previousClosingStatus!=='function')return;
  window.v15772ClosingStatus=function(){
    const status=previousClosingStatus.apply(this,arguments);
    const stammdatenCurrent=typeof window.stammdatenPendingExcelChanges!=='function'||!window.stammdatenPendingExcelChanges();
    return {...status,stammdatenExcel:stammdatenCurrent,safe:status.safe&&stammdatenCurrent};
  };
})();
