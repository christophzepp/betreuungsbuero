
(function(){
  const previousClosingStatus=window.v15772ClosingStatus;
  if(typeof previousClosingStatus!=='function')return;
  window.v15772ClosingStatus=function(){
    const status=previousClosingStatus.apply(this,arguments);
    const pendingCount=typeof window.addressbookPendingExcelCount==='function'?window.addressbookPendingExcelCount():0;
    const addressCurrent=pendingCount===0;
    return {...status,addressExcel:addressCurrent,safe:status.safe&&addressCurrent};
  };
})();
