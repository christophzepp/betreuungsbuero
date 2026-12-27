'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict');
const {test}=require('node:test');
const html=fs.readFileSync(path.resolve(__dirname,'../../outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html'),'utf8');
const code=html.split('<script id="calendar-todo-script-v1">')[1].split('</script>')[0];
function section(start,end){
  const a=code.indexOf(start),b=code.indexOf(end,a);
  assert(a>=0&&b>a);
  return code.slice(a,b);
}
const ctx={TextEncoder,window:{},calFullFilter:'__all__',todoFullFilter:'__all__',itemMatchesCase:()=>true,
  fileTimestamp:()=>'',yymmdd:()=>'',toast:()=>{},todoItemType:()=> 'task',
  calEventsRaw:async()=>ctx.events,todoItems:async()=>ctx.todos,
  downloadText:(file,data)=>{ctx.file=file;ctx.data=data;}};
vm.runInNewContext(section('function icsEscapeText(','/* ===== Datenzugriff')+
  section('const RECUR_FREQ_LABELS=','function recurrenceLabel(')+
  section('window.__calendarExportIcs=','/* ===== Aufgaben-Pilot')+
  section('window.__todoExportIcs=','window.__todoExportSingleIcs=')+
  section('window.__todoExportSingleIcs=','\n};')+'\n};',ctx);
const entry={id:'id-1',title:'Mara Privat',caseId:'a',caseLabel:'Mara',description:'Vertraulich',onlineUrl:'https://test.invalid',location:'Privat'};
test('Fallbezogener ICS-Export ohne Freigabe ist neutral, Fristen bleiben frei und Zeitpunkt ohne erfundene Dauer',async()=>{
  ctx.events=[{...entry,startAt:'2027-03-28T00:00',endAt:'2027-03-29T00:00',allDay:true,isFrist:true},
    {...entry,id:'id-2',isFrist:true,startAt:'2027-03-28T10:00',endAt:'2027-03-28T10:00'}];
  await ctx.window.__calendarExportIcs();
  assert.equal(ctx.data.match(/TRANSP:TRANSPARENT/g).length,2);
  assert.match(ctx.data,/DTEND;VALUE=DATE:20270329/);
  assert.match(ctx.data,/DTSTART:20270328T100000/);
  assert.doesNotMatch(ctx.data,/DTEND:|Privat|Vertraulich|Mara|test\.invalid/);
  await ctx.window.__calendarExportSingleIcs('id-1');
  assert.match(ctx.data,/SUMMARY:Frist/);
  assert.doesNotMatch(ctx.file+ctx.data,/Mara|Privat/);
  ctx.todos=[{...entry,dueAt:'2027-04-04T11:00'}];
  await ctx.window.__todoExportSingleIcs('id-1');
  assert.doesNotMatch(ctx.file+ctx.data,/Mara|Privat|Vertraulich/);
  assert.match(ctx.data,/SUMMARY:Aufgabe/);
});
test('Serienausnahmen in der ICS-Datei erhalten den Serientakt und die ursprüngliche Zuordnung',async()=>{
  ctx.events=[{...entry,startAt:'2027-03-21T09:00',endAt:'2027-03-21T10:00',recurrenceRule:'{"freq":"weekly","count":4}',
    exceptions:[{day:'2027-03-28',state:'moved',startAt:'2027-03-29T10:00',endAt:'2027-03-29T11:00'},
      {day:'2027-04-04',state:'done'},{day:'2027-04-11',state:'reset'}]}];
  await ctx.window.__calendarExportIcs();
  assert.equal(ctx.data.match(/UID:id-1@/g).length,2);
  assert.match(ctx.data,/RRULE:FREQ=WEEKLY;COUNT=4/);
  assert.match(ctx.data,/EXDATE:20270404T090000/);
  assert.match(ctx.data,/RECURRENCE-ID:20270328T090000/);
  assert.match(ctx.data,/DTSTART:20270329T100000/);
  assert.doesNotMatch(ctx.data,/20270411|Privat|Mara/);
});
