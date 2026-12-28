// The native link opens synchronously, including Safari. Clipboard failure never cancels it.
for(const link of document.querySelectorAll<HTMLAnchorElement>('a[data-fax-portal]'))link.addEventListener('click',()=>{
 const number=link.dataset.faxPortal!,status=link.closest('[data-contact-fax]')?.querySelector('[role=status]');
 const show=(copied:boolean)=>{if(status)status.textContent=copied?'Faxnummer '+number+' kopiert. Im Faxportal als Empfänger einfügen.':'Faxnummer konnte nicht kopiert werden. Bitte '+number+' im Faxportal eintragen.';};
 try{navigator.clipboard.writeText(number).then(()=>show(true),()=>show(false));}catch{show(false);}
});
