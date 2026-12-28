import {isFileGeometry,type FileGeometry,type FileBox} from '@betreuungsbuero/contracts/file-geometry';
export {isFileGeometry};export type {FileGeometry,FileBox};
export type Point=[number,number];
export function bounds(g:FileGeometry):FileBox{if('points' in g){const xs=g.points.map(p=>p[0]),ys=g.points.map(p=>p[1]),x=Math.min(...xs),y=Math.min(...ys);return {x,y,width:Math.max(...xs)-x,height:Math.max(...ys)-y,color:g.color};}return {...g,width:'width' in g?g.width:0,height:'height' in g?g.height:0};}
export function shapePoints(tool:string,b:FileBox,a:Point=[b.x,b.y],z:Point=[b.x+b.width,b.y+b.height]):Point[]{const {x,y,width:w,height:h}=b;
 if(tool==='ellipse')return Array.from({length:65},(_,i)=>[x+w/2+w/2*Math.cos(i*Math.PI/32),y+h/2+h/2*Math.sin(i*Math.PI/32)] as Point);
 if(tool==='triangle')return [[x+w/2,y],[x+w,y+h],[x,y+h],[x+w/2,y]];
 if(tool==='frame')return [[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]];
 const pt=(x:number,y:number):Point=>[Math.max(0,Math.min(100,x)),Math.max(0,Math.min(100,y))],dx=z[0]-a[0],dy=z[1]-a[1],len=Math.hypot(dx,dy)||1,ux=dx/len,uy=dy/len,k=Math.min(6,Math.max(2.2,len*.18));
 const head=(p:Point,d:number):Point[]=>[pt(p[0]+d*k*(ux*.866-uy*.5),p[1]+d*k*(uy*.866+ux*.5)),p,pt(p[0]+d*k*(ux*.866+uy*.5),p[1]+d*k*(uy*.866-ux*.5))];
 if(tool==='arrow')return [a,z,...head(z,-1)];
 if(tool==='arrow2')return [...head(a,1),a,z,...head(z,-1)];
 if(tool==='line2')return [a,z,pt(z[0]-uy*1.1,z[1]+ux*1.1),pt(a[0]-uy*1.1,a[1]+ux*1.1)];
 return [a,z];
}
export function fitPoints(points:Point[],box:FileBox):Point[]{if(!points.length)return [];const old=bounds({type:'path',points,color:box.color,dashed:false});if(['x','y','width','height'].every(k=>Math.abs(old[k as keyof Omit<FileBox,'color'>]-box[k as keyof Omit<FileBox,'color'>])<0.00001))return points;return points.map(([x,y])=>[box.x+(old.width?(x-old.x)/old.width*box.width:0),box.y+(old.height?(y-old.y)/old.height*box.height:0)]);}
export function drawMark(svg:SVGSVGElement,g:FileGeometry,title:string,draft=false){
 if(!isFileGeometry(g))return;const name='points' in g?'polyline':'type' in g&&g.type==='pin'?'circle':'type' in g&&g.type==='signature'?'image':'rect',e=document.createElementNS(svg.namespaceURI,name);
 if('points' in g){e.setAttribute('points',g.points.map(p=>p.join(',')).join(' '));e.setAttribute('fill','none');if(g.dashed)e.setAttribute('stroke-dasharray','5 3');}
 else if('type' in g&&g.type==='pin'){e.setAttribute('cx',String(g.x));e.setAttribute('cy',String(g.y));e.setAttribute('r','1.5');e.setAttribute('fill',g.color);}
 else{for(const k of ['x','y','width','height'] as const)e.setAttribute(k,String(g[k]));if('dataUrl' in g){e.setAttribute('href',g.dataUrl);e.setAttribute('preserveAspectRatio','none');}else{e.setAttribute('fill',g.color);e.setAttribute('fill-opacity',draft?'0.3':'0.18');}}
 e.setAttribute('stroke',draft?'#111111':g.color);e.setAttribute('stroke-width','2');e.setAttribute('vector-effect','non-scaling-stroke');if(draft)e.setAttribute('stroke-dasharray','5 3');const t=document.createElementNS(svg.namespaceURI,'title');t.textContent=title;e.append(t);svg.append(e);
}
export async function signatureImage(file:File){
 if(!['image/png','image/jpeg'].includes(file.type)||file.size>2*1024*1024)throw Error('Unterschriftsbild als PNG oder JPEG bis 2 MiB auswählen.');
 const url=URL.createObjectURL(file);try{const img=new Image();img.src=url;try{await img.decode();}catch{throw Error('Unterschriftsbild ist beschädigt oder nicht lesbar. Ein anderes PNG- oder JPEG-Bild auswählen.');}if(!img.naturalWidth||!img.naturalHeight)throw Error('Unterschriftsbild enthält keine lesbaren Bildpunkte.');if(img.naturalWidth*img.naturalHeight>8000000)throw Error('Unterschriftsbild auf höchstens 8 Millionen Bildpunkte verkleinern.');const scale=Math.min(1,1024/Math.max(img.naturalWidth,img.naturalHeight)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));canvas.getContext('2d')!.drawImage(img,0,0,canvas.width,canvas.height);const data=canvas.toDataURL('image/png');if(data.length>262166)throw Error('Unterschriftsbild auf höchstens 192 KiB PNG verkleinern.');return data;}finally{URL.revokeObjectURL(url);}
}
