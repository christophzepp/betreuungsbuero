import DOMPurify from 'dompurify';
import '@betreuungsbuero/legacy/editor';
const legacySanitize = window.sanitizeRichHtml;
window.sanitizeRichHtml = html => legacySanitize(DOMPurify.sanitize(html, {
  ALLOWED_TAGS: ['p','div','br','hr','b','strong','i','em','u','s','h1','h2','h3','ul','ol','li','table','thead','tbody','tr','th','td','a','blockquote','span','font','img'],
  ALLOWED_ATTR: ['href','src','alt','title','data-align','data-indent','data-page-break','face','style','colspan','rowspan'],
}));
let token = '';
window.toast = message => { document.getElementById('message').textContent = message; };
addEventListener('message', event => {
  if (event.source !== parent || event.data?.type !== 'load-editor' || typeof event.data.token !== 'string' || typeof event.data.html !== 'string' || event.data.html.length > 524288) return;
  token = event.data.token;
  document.getElementById('editor').innerHTML = window.renderRichTextControl({ id: 'free_text' }, event.data.html);
  document.querySelector('[data-richfield]').setAttribute('aria-label', 'Dokumenttext im Alt-Editor');
  document.querySelector('[data-richfield]').setAttribute('role', 'textbox');
  document.getElementById('message').textContent = 'Editor bereit. Aktive Inhalte werden entfernt.';
});
document.getElementById('apply').addEventListener('click', () => {
  const html = window.sanitizeRichHtml(document.querySelector('[data-richfield]')?.innerHTML || '');
  if (html.length > 524288) { window.toast('Der bearbeitete Text ist größer als 512 KiB.'); return; }
  parent.postMessage({ type: 'editor-result', token, html }, '*');
});
// Links remain document content; the preview must never navigate away with that content.
for (const type of ['click', 'auxclick']) document.addEventListener(type, event => {
  if (event.target instanceof Element && event.target.closest('a')) event.preventDefault();
}, true);
// Native prompt() is unavailable in an opaque sandbox. Use local, accessible dialogs.
function insertDialog(title, fields, apply) {
  window.richRememberSelection();
  const dialog = document.createElement('dialog'), form = document.createElement('form');
  const heading = document.createElement('h2'); heading.textContent = title; form.append(heading);
  const inputs = fields.map(([label, value, numeric]) => {
    const wrapper = document.createElement('label'), input = document.createElement('input');
    wrapper.textContent = label; input.value = value; input.required = true;
    input.type = numeric ? 'number' : 'text'; input.maxLength = 2000;
    if (numeric) { input.min = '1'; input.max = label === 'Zeilen' ? '10' : '8'; }
    wrapper.append(input); form.append(wrapper); return input;
  });
  const submit = document.createElement('button'); submit.textContent = 'Einfügen'; submit.type = 'button'; form.append(submit);
  const cancel = document.createElement('button'); cancel.textContent = 'Abbrechen'; cancel.type = 'button'; cancel.onclick = () => dialog.close(); form.append(cancel);
  const insert = () => { if (form.reportValidity()) dialog.close('insert'); };
  submit.onclick = insert;
  form.onkeydown = event => { if (event.key === 'Enter' && event.target instanceof HTMLInputElement) { event.preventDefault(); insert(); } };
  form.onsubmit = event => event.preventDefault();
  dialog.addEventListener('close', () => { window.richRestoreSelection(); if (dialog.returnValue === 'insert') apply(inputs.map(input => input.value)); dialog.remove(); });
  dialog.append(form); document.body.append(dialog); dialog.showModal();
}
window.richInsertTable = () => insertDialog('Tabelle einfügen', [['Zeilen', '2', true], ['Spalten', '2', true]], ([rows, columns]) => {
  let html = '<table><tbody>';
  for (let r = 0; r < Math.min(10, Number(rows)); r++) html += '<tr>' + Array.from({ length: Math.min(8, Number(columns)) }, () => r ? '<td>Text</td>' : '<th>Überschrift</th>').join('') + '</tr>';
  document.execCommand('insertHTML', false, html + '</tbody></table><p><br></p>');
});
window.richInsertLink = () => insertDialog('Link einfügen', [['Webadresse oder E-Mail-Adresse', '', false]], ([input]) => {
  const value = /^[^:]+@[^:]+$/.test(input) ? 'mailto:' + input : input;
  try { if (!['https:', 'http:', 'mailto:'].includes(new URL(value).protocol)) throw new Error('Unsupported link'); }
  catch { window.toast('Bitte eine HTTP(S)- oder E-Mail-Adresse angeben.'); return; }
  document.execCommand('createLink', false, value);
});
document.addEventListener('click', event => {
  const button = event.target instanceof Element ? event.target.closest('.free-rich-toolbar button') : null;
  if (event.detail === 0 && button?.onmousedown) button.onmousedown(event);
});

function notifyEditor(){const html=window.sanitizeRichHtml(document.querySelector('[data-richfield]')?.innerHTML||'');parent.postMessage({type:html.length<=524288?'editor-change':'editor-dirty',token,...(html.length<=524288?{html}:{})},'*');}
document.addEventListener('input',notifyEditor);document.addEventListener('change',notifyEditor);document.addEventListener('click',()=>queueMicrotask(notifyEditor));
