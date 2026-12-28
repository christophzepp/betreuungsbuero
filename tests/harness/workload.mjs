import {existsSync,writeFileSync} from 'node:fs';
let raw='';for await(const chunk of process.stdin)raw+=chunk;const job=JSON.parse(raw),p=job.payload;
if(p.mode==='overflow'){process.stdout.write('x'.repeat(200000));}
else if(p.mode==='spin'){for(;;)Math.sqrt(Math.random());}
else if(p.mode==='heap'){const retained=[];for(;;)retained.push(new Array(1000000).fill('retained'));}
else if(p.mode==='wait'){writeFileSync(p.started,'ready');while(!existsSync(p.release)){for(let i=0;i<10000;i++)Math.sqrt(i);}console.log(JSON.stringify({result:'synthetic-heavy:complete'}));}
else if(job.mode==='status')console.log(JSON.stringify({state:'succeeded',result:'synthetic-provider:confirmed'}));
else console.log(JSON.stringify({result:'synthetic:complete'}));
