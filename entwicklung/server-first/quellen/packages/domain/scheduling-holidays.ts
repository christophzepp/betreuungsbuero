import type {DeadlineWarnings} from '@betreuungsbuero/contracts/scheduling';
import {dayAdd} from './scheduling-time.ts';

// Gregorian Easter (Meeus/Jones/Butcher). Dates are civil days, never elapsed hours.
function easter(year:number){
 const a=year%19,b=Math.floor(year/100),c=year%100,d=Math.floor(b/4),e=b%4;
 const f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3);
 const h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4;
 const l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451);
 const n=h+l-7*m+114;
 return String(year).padStart(4,'0')+'-0'+Math.floor(n/31)+'-'+String(n%31+1).padStart(2,'0');
}
const cache=new Map<string,Set<string>>();
export function holiday(day:string,region:DeadlineWarnings['region']){
 if(!region)return false;
 const year=day.slice(0,4),key=region+year;
 let dates=cache.get(key);
 if(!dates){
  const sunday=easter(Number(year));
  dates=new Set(['01-01','05-01','10-03','12-25','12-26'].map(d=>year+'-'+d));
  for(const n of [-2,1,39,50])dates.add(dayAdd(sunday,n));
  if(['BW','BY','ST'].includes(region))dates.add(year+'-01-06');
  if(region==='BE'||region==='MV')dates.add(year+'-03-08');
  if(['BW','BY','HE','NW','RP','SL'].includes(region))dates.add(dayAdd(sunday,60));
  if(region==='SL')dates.add(year+'-08-15');
  if(region==='TH')dates.add(year+'-09-20');
  if(['BB','HB','HH','MV','NI','SN','ST','SH','TH'].includes(region))dates.add(year+'-10-31');
  if(['BW','BY','NW','RP','SL'].includes(region))dates.add(year+'-11-01');
  if(region==='SN'){
   const last=year+'-11-22';
   dates.add(dayAdd(last,-((new Date(last).getUTCDay()+4)%7)));
  }
  if(region==='BB'){dates.add(sunday);dates.add(dayAdd(sunday,49));}
  if(cache.size>=128)cache.clear();
  cache.set(key,dates);
 }
 return dates.has(day);
}
