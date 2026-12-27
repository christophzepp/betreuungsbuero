'use strict';
// Identische Auswertung beim Speichern, bei der Ansicht und vor jeder Sicherung.
// HTML bleibt Text. Auch bei einer Vorschau werden weder Medien noch Links abgerufen.
const MarkdownIt = require('markdown-it');
const parser = MarkdownIt('commonmark', {html:false, maxNesting:32}).disable(['image']);
function plain(source) {
  const blocks = [];
  const lists = [];
  function append(text) {
    const list=lists.at(-1);
    if (list) {
      const marker=list.marker || '  ';
      blocks.push('  '.repeat(lists.length-1)+marker+text);
      list.marker='';
    } else blocks.push(text);
  }
  for (const token of parser.parse(source, {})) {
    if (token.type === 'ordered_list_open') lists.push({next:Number(token.attrGet('start')??1)});
    else if (token.type === 'bullet_list_open') lists.push({});
    else if (token.type === 'list_item_open') {
      const list=lists.at(-1);
      list.marker=list.next==null ? '- ' : String(list.next++)+'. ';
    } else if (token.type === 'ordered_list_close'||token.type === 'bullet_list_close') lists.pop();
    else if (token.type === 'inline') {
      append(token.children.map(t => ['hardbreak','softbreak'].includes(t.type) ? '\n' : t.content).join(''));
    } else if (['code_block','fence'].includes(token.type)) append(token.content.replace(/\n$/, ''));
    else if (token.type === 'hr') append('―――');
  }
  return blocks.join('\n\n').trim();
}
function validMarkup(entry, field) {
  const source = entry?.noteMarkup?.[field]?.markdown;
  return typeof source === 'string' && source.length <= 1048576 && plain(source) === entry[field] ? source : null;
}
// Alte Klartexte bleiben auch mit Sternchen, Listenzeichen oder Nummern wortgetreu.
function literal(text) {
  return String(text).replace(/[\\*`_\[<]|&(?=#?\w+;)/g,'\\$&')
    .replace(/^( {0,3}(?:\d{1,9}(?=[.)])|))([.)#>~+=-])/gm,'$1\\$2')
    .replace(/\r?\n/g,'  \n');
}
module.exports = { parser, plain, validMarkup, literal };
