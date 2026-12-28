// Typed port of v0.7.12 block 0351; server-only Byte-mode QR, ECC M for EPC.
type Ecc='L'|'M'|'Q'|'H';
export const financeQrEncode=(function(){
  const EXP=new Uint8Array(256),LOG=new Uint8Array(256);
  (function(){let x=1;for(let i=0;i<255;i++){EXP[i]=x;LOG[x]=i;x<<=1;if(x&0x100)x^=0x11d;}})();
  function gmul(a:number,b:number){if(a===0||b===0)return 0;return EXP[(LOG[a]+LOG[b])%255];}
  const ECC_CW=[[-1,7,10,15,20,26,18,20,24,30,18,20,24,26,30,22,24,28,30,28,28,28,28,30,30,26,28,30,30,30,30,30,30,30,30,30,30,30,30,30,30],[-1,10,16,26,18,24,16,18,22,22,26,30,22,22,24,24,28,28,26,26,26,26,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28],[-1,13,22,18,26,18,24,18,22,20,24,28,26,24,20,30,24,28,28,26,30,28,30,30,30,30,28,30,30,30,30,30,30,30,30,30,30,30,30,30,30],[-1,17,28,22,16,22,28,26,26,24,28,24,28,22,24,24,30,28,28,26,28,30,24,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30]];
  const NUM_BLK=[[-1,1,1,1,1,1,2,2,2,2,4,4,4,4,4,6,6,6,6,7,8,8,9,9,10,12,12,12,13,14,15,16,17,18,19,19,20,21,22,24,25],[-1,1,1,1,2,2,4,4,4,5,5,5,8,9,9,10,10,11,13,14,16,17,17,18,20,21,23,25,26,28,29,31,33,35,37,38,40,43,45,47,49],[-1,1,1,2,2,4,4,6,6,8,8,8,10,12,16,12,17,16,18,21,20,23,23,25,27,29,34,34,35,38,40,43,45,48,51,53,56,59,62,65,68],[-1,1,1,2,4,4,4,5,6,8,8,11,11,16,16,18,16,19,21,25,25,25,34,30,32,35,37,40,42,45,48,51,54,57,60,63,66,70,74,77,81]];
  const ECC_IDX={L:0,M:1,Q:2,H:3},ECC_FORMAT={L:1,M:0,Q:3,H:2};
  function numRaw(v:number){let r=(16*v+128)*v+64;if(v>=2){const na=Math.floor(v/7)+2;r-=(25*na-10)*na-55;if(v>=7)r-=36;}return r;}
  function numData(v:number,e:number){return Math.floor(numRaw(v)/8)-ECC_CW[e][v]*NUM_BLK[e][v];}
  function rsDiv(deg:number){const r=new Uint8Array(deg);r[deg-1]=1;let root=1;for(let i=0;i<deg;i++){for(let j=0;j<deg;j++){r[j]=gmul(r[j],root);if(j+1<deg)r[j]^=r[j+1];}root=gmul(root,2);}return r;}
  function rsRem(data:number[],div:Uint8Array){const r=new Uint8Array(div.length);for(const b of data){const f=b^r[0];r.copyWithin(0,1);r[r.length-1]=0;for(let i=0;i<r.length;i++)r[i]^=gmul(div[i],f);}return r;}
  function ccBits(v:number){return v<=9?8:16;}
  function bit(x:number,i:number){return((x>>>i)&1)!==0;}
  function alignPos(v:number){if(v===1)return[];const size=v*4+17,na=Math.floor(v/7)+2,step=(v===32)?26:Math.ceil((size-13)/(na*2-2))*2,res=[6];for(let p=size-7;res.length<na;p-=step)res.splice(1,0,p);return res;}
  function encode(bytes:number[],ecc:Ecc,fver:number){
    const e=ECC_IDX[ecc];let v=fver||0;
    if(!v){for(let k=1;k<=40;k++){if(4+ccBits(k)+8*bytes.length<=numData(k,e)*8){v=k;break;}}if(!v)throw new Error('QR: Daten zu lang');}
    const bb:number[]=[],push=(val:number,len:number)=>{for(let i=len-1;i>=0;i--)bb.push((val>>>i)&1);};
    push(4,4);push(bytes.length,ccBits(v));for(const b of bytes)push(b,8);
    const cap=numData(v,e)*8;push(0,Math.min(4,cap-bb.length));while(bb.length%8!==0)bb.push(0);
    for(let pad=0xEC;bb.length<cap;pad^=0xEC^0x11)push(pad,8);
    const dc=new Uint8Array(cap/8);for(let j=0;j<dc.length;j++){let x=0;for(let k=0;k<8;k++)x=(x<<1)|bb[j*8+k];dc[j]=x;}
    const nb=NUM_BLK[e][v],el=ECC_CW[e][v],raw=Math.floor(numRaw(v)/8),ns=nb-raw%nb,sl=Math.floor(raw/nb),blocks:number[][]=[],div=rsDiv(el);
    for(let i=0,k=0;i<nb;i++){const dl=sl-el+(i<ns?0:1);const dat=Array.from(dc.slice(k,k+dl));k+=dl;const ec=rsRem(dat,div);if(i<ns)dat.push(0);blocks.push(dat.concat(Array.from(ec)));}
    const cw:number[]=[];for(let i=0;i<blocks[0].length;i++)for(let j=0;j<blocks.length;j++)if(i!==sl-el||j>=ns)cw.push(blocks[j][i]);
    return{ver:v,ecc,cw:Uint8Array.from(cw)};
  }
  function matrix(enc:{ver:number;ecc:Ecc;cw:Uint8Array},fmask:number){
    const v=enc.ver,ecc=enc.ecc,size=v*4+17;
    const M=Array.from({length:size},()=>new Array(size).fill(false)),F=Array.from({length:size},()=>new Array(size).fill(false));
    const set=(x:number,y:number,d:boolean)=>{M[y][x]=d;F[y][x]=true;};
    function fnd(cx:number,cy:number){for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){const dist=Math.max(Math.abs(dx),Math.abs(dy)),x=cx+dx,y=cy+dy;if(x>=0&&x<size&&y>=0&&y<size)set(x,y,dist!==2&&dist!==4);}}
    for(let i=0;i<size;i++){set(6,i,i%2===0);set(i,6,i%2===0);}
    fnd(3,3);fnd(size-4,3);fnd(3,size-4);
    const ap=alignPos(v),na=ap.length;
    for(let i=0;i<na;i++)for(let j=0;j<na;j++){if((i===0&&j===0)||(i===0&&j===na-1)||(i===na-1&&j===0))continue;const cx=ap[i],cy=ap[j];for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)set(cx+dx,cy+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1);}
    function fmt(mask:number){const data=(ECC_FORMAT[ecc]<<3)|mask;let rem=data;for(let i=0;i<10;i++)rem=(rem<<1)^((rem>>>9)*0x537);const bits=((data<<10)|rem)^0x5412;for(let i=0;i<=5;i++)set(8,i,bit(bits,i));set(8,7,bit(bits,6));set(8,8,bit(bits,7));set(7,8,bit(bits,8));for(let i=9;i<15;i++)set(14-i,8,bit(bits,i));for(let i=0;i<8;i++)set(size-1-i,8,bit(bits,i));for(let i=8;i<15;i++)set(8,size-15+i,bit(bits,i));set(8,size-8,true);}
    function ver(){if(v<7)return;let rem=v;for(let i=0;i<12;i++)rem=(rem<<1)^((rem>>>11)*0x1f25);const bits=(v<<12)|rem;for(let i=0;i<18;i++){const b=bit(bits,i),a=size-11+i%3,c=Math.floor(i/3);set(a,c,b);set(c,a,b);}}
    fmt(0);ver();
    const data=enc.cw;let bi=0;
    for(let right=size-1;right>=1;right-=2){if(right===6)right=5;for(let vert=0;vert<size;vert++)for(let j=0;j<2;j++){const x=right-j,up=((right+1)&2)===0,y=up?size-1-vert:vert;if(!F[y][x]&&bi<data.length*8){M[y][x]=bit(data[bi>>>3],7-(bi&7));bi++;}}}
    function mfn(m:number,x:number,y:number){switch(m){case 0:return(x+y)%2===0;case 1:return y%2===0;case 2:return x%3===0;case 3:return(x+y)%3===0;case 4:return(Math.floor(x/3)+Math.floor(y/2))%2===0;case 5:return(x*y)%2+(x*y)%3===0;case 6:return((x*y)%2+(x*y)%3)%2===0;case 7:return((x+y)%2+(x*y)%3)%2===0;}}
    function apply(m:number){for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(!F[y][x]&&mfn(m,x,y))M[y][x]=!M[y][x];}
    function pen(){let res=0;
      for(let y=0;y<size;y++){let col=false,run=0;const rh=[0,0,0,0,0,0,0];for(let x=0;x<size;x++){if(M[y][x]===col){run++;if(run===5)res+=3;else if(run>5)res++;}else{fa(run,rh);if(!col)res+=fc(rh)*40;col=M[y][x];run=1;}}res+=ft(col,run,rh)*40;}
      for(let x=0;x<size;x++){let col=false,run=0;const rh=[0,0,0,0,0,0,0];for(let y=0;y<size;y++){if(M[y][x]===col){run++;if(run===5)res+=3;else if(run>5)res++;}else{fa(run,rh);if(!col)res+=fc(rh)*40;col=M[y][x];run=1;}}res+=ft(col,run,rh)*40;}
      for(let y=0;y<size-1;y++)for(let x=0;x<size-1;x++){const c=M[y][x];if(c===M[y][x+1]&&c===M[y+1][x]&&c===M[y+1][x+1])res+=3;}
      let dark=0;for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(M[y][x])dark++;const tot=size*size,k=Math.ceil(Math.abs(dark*20-tot*10)/tot)-1;res+=k*10;return res;
      function fc(rh:number[]){const n=rh[1],core=n>0&&rh[2]===n&&rh[3]===n*3&&rh[4]===n&&rh[5]===n;return(core&&rh[0]>=n*4&&rh[6]>=n?1:0)+(core&&rh[6]>=n*4&&rh[0]>=n?1:0);}
      function ft(col:boolean,run:number,rh:number[]){if(col){fa(run,rh);run=0;}run+=size;fa(run,rh);return fc(rh);}
      function fa(run:number,rh:number[]){if(rh[0]===0)run+=size;rh.copyWithin(1,0);rh[0]=run;}
    }
    let mask=(fmask!=null&&fmask>=0)?fmask:-1;
    if(mask<0){let best=Infinity;for(let m=0;m<8;m++){apply(m);fmt(m);const p=pen();apply(m);if(p<best){best=p;mask=m;}}}
    apply(mask);fmt(mask);
    return{size,version:v,mask,modules:M};
  }
  return function(text:string,opts:{ecc?:Ecc;version?:number;mask?:number}={}){opts=opts||{};const bytes=Array.from(new TextEncoder().encode(String(text)));return matrix(encode(bytes,opts.ecc||'M',opts.version||0),opts.mask==null?-1:opts.mask);};
})();

export function financeQrSvg(text:string,px=280){
  const m=financeQrEncode(text,{ecc:'M'}),n=m.size,q=4,total=n+2*q;let path='';
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(m.modules[y][x])path+='M'+(x+q)+' '+(y+q)+'h1v1h-1z';
  return '<svg xmlns="http://www.w3.org/2000/svg" width="'+(px||210)+'" height="'+(px||210)+'" viewBox="0 0 '+total+' '+total+'" shape-rendering="crispEdges"><rect width="'+total+'" height="'+total+'" fill="#fff"/><path d="'+path+'" fill="#000"/></svg>';
}
