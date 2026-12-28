// Wird im Kalender-Modul eingebettet. Eine Leserunde versorgt beide Leisten und Zähler.
// Ein geänderter Fall oder eine neue Anmeldung entwertet alle noch laufenden Antworten.
let miniFlight=null,miniLast=null,miniKey='',miniOwner='',miniUser,miniQueued=false;
function miniContext(){
  const id=window.__demoModus?window.__offenerFallId?.():isOnline()?window.__activeServerCaseId:'';
  return JSON.stringify([window.__appMode,!!window.__demoModus,window.__currentUser?.id,id||'']);
}
function miniWrite(bodies,html,loading=false){
  bodies.forEach(body=>{
    body.setAttribute('aria-busy',String(loading));
    if(body.innerHTML===html)return;
    const focused=body.contains(document.activeElement)?document.activeElement:null;
    const buttons='.mini-scope-btn,.calmini-open-btn';
    const index=focused?[...body.querySelectorAll(buttons)].indexOf(focused):-1;
    const panel='.calmini-agenda,.todomini-list-wrap';
    const offset=body.querySelector(panel)?.scrollTop;
    body.innerHTML=html;
    if(offset&&body.querySelector(panel))body.querySelector(panel).scrollTop=offset;
    if(index>=0)body.querySelectorAll(buttons)[index]?.focus({preventScroll:true});
  });
}
function miniMessage(kind,failed=false){
  const calendar=kind==='calendar',label=calendar?'Termine':'Aufgaben';
  const text=failed?label+' nicht verfügbar. <button type="button" data-mini-retry>Erneut laden</button>':label+' werden geladen …';
  const html='<div class="mini-status" role="status">'+text+'</div>'+(calendar?calendarMonthGridHTML(new Date(),[],false):'');
  miniWrite(document.querySelectorAll('[data-'+kind+'-body]'),html,!failed);
  document.querySelectorAll(calendar?'[data-calendar-today-count]':'[data-todo-overdue-count]').forEach(el=>{
    el.textContent=failed?'!':'…';el.title=label+(failed?' nicht verfügbar':' werden geladen');
    el.className='ai-status-indicator'+(failed?' error':'');
  });
}
function miniReset(){
  const key=miniContext(),user=window.__currentUser;
  if(key===miniKey&&miniUser===user)return;
  const owner=JSON.stringify([window.__appMode,!!window.__demoModus,user?.id]);
  if(miniUser!==user||miniOwner!==owner){
    miniOwner=owner;
    promptEventsCache=promptTodosCache=null;knownCaseRecordsCache=[];
  }
  miniFlight=null;miniLast=null;miniKey=key;miniUser=user;
  miniMessage('calendar');miniMessage('todo');
}
function miniShow(status){
  if(status.todos)renderTodoMini(status).catch(()=>miniMessage('todo',true));
  else if(!status.pendingTasks)miniMessage('todo',true);
  if(status.events)renderCalendarMini(status).catch(()=>miniMessage('calendar',true));
  else if(!status.pendingEvents)miniMessage('calendar',true);
  refreshCalendarTodoIndicators(status);
}
function miniAcceptPatch(snapshot){
  miniReset();
  miniFlight=null;
  miniLast=snapshot;
  snapshot.time=Date.now();
  if(!promptEventsCache){snapshot.events=null;miniRead()}
}
async function miniRead(){
  const flight=miniFlight={};
  const valid=()=>miniFlight===flight&&miniContext()===miniKey&&miniUser===window.__currentUser;
  const options={strict:true,current:valid};
  // Keine unvollständigen Daten als leeres Ergebnis anzeigen. Aufgaben bleiben
  // auch bei einem Fehler der Terminquelle verfügbar und umgekehrt.
  try{
    const info=Promise.all([activeCaseRef(valid),loadCalConnections(options)]);
    const read=async promise=>{try{return await promise}catch(_e){return null}};
    const events=read(calEventsRaw(options)),todos=read(todoItems(options));
    const [active]=await info;
    if(!valid())return;
    let snapshot={cached:true,active,pendingTasks:true,pendingEvents:true,time:Date.now()};
    const show=part=>{
      if(!valid())return;
      snapshot={...snapshot,...part};
      miniLast=snapshot;
      miniShow(snapshot);
    };
    await Promise.all([
      todos.then(items=>show({todos:items,pendingTasks:false})),
      events.then(items=>{
        if(!valid())return;
        const expanded=items&&expandCalendarEvents(items);
        if(expanded)autoDokuElapsedCalendarsV168(expanded);
        show({events:expanded,pendingEvents:false});
      })
    ]);
  }catch(_e){
    if(valid()){miniLast=null;miniMessage('calendar',true);miniMessage('todo',true)}
  }finally{
    if(miniFlight===flight){
      miniFlight=null;
      if(miniContext()!==miniKey||miniUser!==window.__currentUser)scheduleMiniRender();
    }
  }
}
function scheduleMiniRender(){
  miniReset();
  // Änderungen aus einem Speichervorgang zusammenfassen. Ein bereits gestarteter
  // alter Abruf darf die inzwischen gespeicherten Werte nicht mehr überschreiben.
  miniFlight=null;
  if(miniQueued)return;
  miniQueued=true;
  queueMicrotask(()=>{miniQueued=false;miniReset();miniRead()});
}
function miniOpen(){
  miniReset();
  if(miniFlight||miniQueued)return;
  if(!miniLast?.events||!miniLast.todos||Date.now()-miniLast.time>15000)miniRead();
}
function miniFilterChanged(){
  miniReset();
  if(miniLast)miniShow(miniLast);
  else miniOpen();
}
window.scheduleMiniRender=scheduleMiniRender;
window.__refreshCalendarTodoIndicators=()=>{miniReset();if(!miniFlight&&!miniQueued)miniRead()};
setInterval(()=>{miniReset();if(!miniFlight&&!miniQueued)miniRead()},60000);
document.addEventListener('toggle',ev=>{
  const menu=ev.target;
  if(menu.open&&menu.matches('[data-calendar-menu],[data-todo-menu]'))miniOpen();
},true);
document.addEventListener('click',ev=>{
  const button=ev.target.closest('[data-mini-retry]');
  if(button){miniMessage(button.closest('[data-todo-body]')?'todo':'calendar');scheduleMiniRender()}
});
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',miniOpen,{once:true});
else miniOpen();
window.addEventListener('appLoginReady',scheduleMiniRender);
