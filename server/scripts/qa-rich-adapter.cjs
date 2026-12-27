'use strict';
// Die Quellkonvertierung allein prüfen, ohne die Auslieferungsdatei umzubauen.
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const root = path.resolve(__dirname, '../frontend/notes');
const { buildSync } = require(path.join(root,'node_modules/esbuild'));
const script = buildSync({
  absWorkingDir:root, entryPoints:['rich-adapter.js'], bundle:true, write:false, platform:'browser',
  format:'iife', globalName:'adapter', target:'es2021',
  alias:{'markdown-it':path.join(root,'node_modules/markdown-it/dist/markdown-it.cjs.js')}
}).outputFiles[0].text;

async function scenario(browserType) {
  const browser = await browserType.launch({headless:true});
  try {
    const page = await browser.newPage();
    const requests=[];
    await page.route('**/*', route=>{ requests.push(route.request().url());return route.abort(); });
    await page.addScriptTag({content:script});
    const result = await page.evaluate(()=>{
      const doc=document.implementation.createHTMLDocument('Nebenfenster');
      function source(html) {
        const node=doc.createElement('div');
        node.setAttribute('contenteditable','true');
        node.innerHTML=html;
        const snapshot=node.innerHTML;
        const instance=adapter.newRichSource(node);
        if (snapshot!==node.innerHTML) throw Error('Ausgangstext geändert');
        return instance;
      }
      function output(instance,text=instance.markdown) {
        const result=doc.createElement('div');
        const fragment=instance.render(text);
        if (fragment.nodeType!==11 || fragment.ownerDocument!==doc) throw Error('Falsches Dokument');
        result.append(fragment);
        return result;
      }
      function refuses(run) {
        try { run(); } catch(error) { if (error.message.length>20) return true; }
        return false;
      }
      const basic=source('<p>Guten <strong>Tag</strong><br>Zeile 2<br><br>Zeile 4</p><p><em>Ende</em> <a href="https://example.org/a">Link</a></p><ol start="4"><li>Eins</li><li>Zwei<ul><li>Unterpunkt</li></ul></li></ol>');
      const edited=output(basic,basic.markdown.replace('Tag','Morgen'));
      const styled=source('<p>Text <span style="color:red" onclick="alert(1)">rot</span> weiter</p><table style="border-collapse:collapse"><tbody><tr><td colspan="2" style="border:1px solid red">Text</td></tr></tbody></table><div data-page-break="true"><br></div><p><br></p>');
      const sig=source('Hallo<br><br><span>--&nbsp;</span><br><i>Team</i><img alt="Logo" src="data:image/png;base64,QQ==" onerror="alert(1)">');
      const marker=styled.markdown.match(/⟦BB:[^⟧]*⟧/g);
      const styledEdit=output(styled,styled.markdown.replace('weiter','danach'));
      const restored=output(sig,sig.markdown.replace('Hallo','Hallo Welt'));
      const empty=source('');
      const pictureLink=source('<p><a href="https://example.org/logo"><img alt="Logo" src="data:image/png;base64,QQ=="></a> Text</p>');
      const formattedList=source('<ol><li style="color:green">Vorlage</li><li>Zwei</li></ol>');
      const css=source('<p><span style="font-weight:700">Stark</span> <span style="font-style:italic">Schräg</span></p>');
      const pre=source('Zeile 1\nZeile 2\n\nZeile 4');
      const blankLines=source('<div>Text A</div><div><br></div><div>Text B</div>');
      const block=source('<blockquote style="border-left:3px solid #c9d3dc;margin:4px 0 0;padding:4px 0 4px 12px">Zitat</blockquote>');
      const text=source('<div>1. Zahlen &amp; Gr&uuml;&szlig;e<br>2. &amp;copy; und &lt;https://example.org/&gt;</div>');
      const typed=output(empty,'# Titel\n\nText\nmit Umbruch\n\n[Mail](mailto:team@example.org)\n\n<img src="https://example.invalid/x"> <script>alert(1)</script> [Text](javascript:alert(1))');
      const checks = {
        basic:basic.protectedCount===0&&basic.markdown.includes('**Tag**')&&edited.querySelector('strong')?.textContent==='Morgen',
        lines:edited.querySelectorAll('br').length===3&&edited.querySelectorAll(':scope>p').length===2,
        format:edited.querySelector('em')?.textContent==='Ende'&&edited.querySelector('a')?.href==='https://example.org/a',
        lists:edited.querySelector('ol')?.start===4&&edited.querySelectorAll('li').length===3,
        colors:styledEdit.querySelector('span')?.style.color==='red'&&styledEdit.textContent.includes('danach'),
        breaks:!!styledEdit.querySelector('[data-page-break]')&&!!styledEdit.querySelector('p:last-child br'),
        table:styledEdit.querySelector('td')?.colSpan===2&&styledEdit.querySelector('table')?.style.borderCollapse==='collapse',
        signature:restored.innerHTML.includes('<br><br><span>--&nbsp;</span><br><i>Team</i>')&&restored.querySelector('img')?.src.startsWith('data:image/png'),
        noHandlers:!restored.querySelector('[onerror]')&&!styledEdit.querySelector('[onclick]'),
        missing:refuses(()=>output(styled,styled.markdown.replace(marker[0],''))),
        duplicate:refuses(()=>output(styled,styled.markdown+marker[0])),
        changed:refuses(()=>output(styled,styled.markdown.replace(marker[0],'⟦BB:fremd⟧'))),
        isolated:refuses(()=>output(sig,styled.markdown)),
        active:!typed.querySelector('script,img')&&typed.querySelectorAll('a').length===1&&typed.querySelector('a').protocol==='mailto:',
        media:refuses(()=>source('<img src="https://example.invalid/image.jpg">')),
        html:refuses(()=>source('<table><tr><td><iframe src="https://example.invalid"></iframe></td></tr></table>')),
        link:refuses(()=>output(empty,'[Unsicher](ftp://example.invalid/)')),
        editorEmpty:source('<br>').markdown==='',
        imageLink:output(pictureLink).querySelector('a>img')?.parentElement.href==='https://example.org/logo',
        listStyle:output(formattedList).querySelector('ol>li')?.style.color==='green',
        css:css.protectedCount===0&&css.markdown.includes('**Stark**')&&css.markdown.includes('*Schräg*'),
        newlines:output(pre).querySelectorAll('br').length===3,
        blankLines:output(blankLines).querySelectorAll('p,div').length===3,
        quoteStyle:output(block).querySelector('blockquote')?.style.borderLeftWidth==='3px',
        escaped:output(text).textContent==='1. Zahlen & Grüße2. &copy; und <https://example.org/>' && !output(text).querySelector('a'),
        hiddenDuplicate:refuses(()=>output(styled,styled.markdown+'\n\n[Quelle](https://example.org/'+marker[0]+')')),
        empty:output(empty).childNodes.length===0
      };
      return {checks,markdown:basic.markdown,html:edited.innerHTML,styled:styledEdit.innerHTML,sig:restored.innerHTML,
        text:text.markdown,textHtml:output(text).innerHTML,blankLines:output(blankLines).innerHTML,quote:output(block).innerHTML,css:css.markdown,pre:pre.markdown};
    });
    const failures=Object.keys(result.checks).filter(key=>!result.checks[key]);
    if (failures.length) console.log(result);
    assert.deepEqual(failures,[]);
    assert.deepEqual(requests,[]);
    console.log(browserType.name(),Object.keys(result.checks).length,'Prüfungen bestanden, keine externen Aufrufe.');
  } finally { await browser.close(); }
}

(async()=>{for(const browserType of [chromium,webkit]) await scenario(browserType);})().catch(err=>{console.error(err);process.exitCode=1;});
