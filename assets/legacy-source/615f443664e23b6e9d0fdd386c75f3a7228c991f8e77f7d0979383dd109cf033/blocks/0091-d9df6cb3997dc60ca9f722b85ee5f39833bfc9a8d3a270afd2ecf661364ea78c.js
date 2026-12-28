
(function(){
  function reorderSidebar(){
    document.querySelectorAll('.sidebar-bottom').forEach(box=>{
      const buttons=[...box.querySelectorAll(':scope > button')];
      const backup=buttons.find(b=>b.textContent.includes('Datensicherung (JSON)'));
      const open=buttons.find(b=>b.textContent.includes('Datensicherung öffnen (JSON)'));
      const excel=buttons.find(b=>b.textContent.includes('Stammdaten (Excel)'));
      if(backup&&open&&excel){
        backup.insertAdjacentElement('afterend',open);
        open.insertAdjacentElement('afterend',excel);
      }
    });
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',()=>{reorderSidebar();setTimeout(reorderSidebar,100);setTimeout(reorderSidebar,500)});
  else {reorderSidebar();setTimeout(reorderSidebar,100);setTimeout(reorderSidebar,500)}
  // Kein dauerhafter MutationObserver: Das wiederholte Verschieben der Buttons
  // würde selbst neue DOM-Mutationen auslösen und Safari in eine Endlosschleife bringen.
})();
