'use strict';
// Auch in der eigenständigen HTML-Datei enthalten. Der Test vergleicht beide Fassungen.
function normalizeOpenAIKey(value){
 if(value==null||value==='')return '';
 if(typeof value==='string'){
  const key=value.trim().replace(/^Bearer\s+/i,'').replace(/[\s\u200b\ufeff]+/g,'');
  if(key&&!/^(?:Bearer|undefined$|null$)/i.test(key)&&!/[^\x21-\x7e]|[*"'<>]|\.\.\./.test(key))return key;
 }
 throw new Error('Bitte den vollständigen OpenAI-API-Schlüssel eingeben. Maskierte oder unvollständige Angaben können nicht verwendet werden.');
}

function accessError(status) {
  if (status === 401) return 'Der KI-Anbieter hat den API-Schlüssel abgelehnt (401). Bitte die KI-Direktverbindung prüfen.';
  if (status === 403) return 'Der KI-Anbieter verweigert den Zugriff (403). Bitte die Modell- und Projektberechtigungen prüfen.';
  return '';
}

module.exports = {normalizeOpenAIKey, accessError};
