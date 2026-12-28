import type {AppContext} from '@betreuungsbuero/http-context';import {filesContext} from '@betreuungsbuero/http-context';import {esc,hidden} from './file-html.ts';
export async function fileTree(ctx:AppContext,scope:string,parent:string){
 const service=filesContext(ctx),state=await service.tree(ctx.actor,scope),expanded=new Set(state.expanded),collapsed=new Set(state.collapsed??[]),seen=new Set<string>();let count=0,limited=false;
 function form(action:string,fields:string,button:string){return `<form method="post" action="/dateien/ansicht">${hidden('csrf',ctx.csrf)}${hidden('scope',scope)}${hidden('revision',state.revision)}${hidden('mutationId',crypto.randomUUID())}${hidden('action',action)}${hidden('returnParent',parent)}${fields}${button}</form>`;}
 const link=(id:string,all=false)=>'/dateien?'+new URLSearchParams({scope,parent:id,...(all?{view:'folders'}:{})});
 async function branch(id:string,depth:number):Promise<string>{const page=await service.read(ctx.actor,scope,'','folders','',id);let body='<ul>';
  for(const e of page.entries){if(count>=300){limited=true;break;}if(seen.has(e.id)){limited=true;continue;}seen.add(e.id);count++;const open=state.allExpanded?!collapsed.has(e.id):expanded.has(e.id),label='Ordner „'+e.value.name+'“ '+(open?'zuklappen':'aufklappen');body+='<li><a href="'+link(e.id)+'"'+(parent===e.id?' aria-current="location"':'')+'>'+esc(e.value.name)+'</a>'+form('expand',hidden('id',e.id)+hidden('expanded',String(!open)),`<button aria-expanded="${open}" aria-label="${esc(label)}">${open?'Zuklappen':'Aufklappen'}</button>`);
   if(open){if(depth<10&&count<300)body+=await branch(e.id,depth+1);else{limited=true;body+='<p><a href="'+link(e.id,true)+'">Unterordner als vollständige Liste öffnen</a></p>';}}body+='</li>';
  }
  if(page.next)body+='<li><a href="'+link(id,true)+'">Alle Ordner dieser Ebene als Liste öffnen</a></li>';return body+'</ul>';
 }
 const tree=await branch('',1);return '<nav id="file-tree" aria-label="Ordnerbaum"><h2>Meine Ordneransicht</h2><p>Ihre Ordneransicht wird für Ihren Zugang gespeichert. „Alle Ordner aufklappen“ öffnet auch später hinzugefügte Ordner; einzelne Ordner lassen sich wieder zuklappen. <a href="'+link('')+'">Wurzelordner öffnen</a></p>'+tree+(limited?'<p>Die Baumansicht zeigt höchstens 300 Ordner und zehn Ebenen. Weitere Ordner erreichen Sie über die vollständigen Listen.</p>':'')+form('expandAll','','<button>Alle Ordner aufklappen</button>')+form('collapseAll','','<button>Alle Ordner zuklappen</button>')+'</nav>';
}
