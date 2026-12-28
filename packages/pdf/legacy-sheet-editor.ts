// Edits only our hash-pinned template. User-supplied workbooks never enter this writer.
export const xmlText=(s:string)=>s.replace(/_x[0-9a-f]{4}_/gi,m=>'_x005F_'+m.slice(1)).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,()=>{throw Error('WORKBOOK_CELL_CONTROL');}).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll('\r','&#13;');
export function column(n:number){let s='';for(;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;}
const cellPattern=/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g;
const number=(ref:string)=>[...ref.replace(/\d/g,'')].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0);
function reference(value:string,before:number,count:number){return value.replace(/(\$?[A-Z]{1,3}\$?)(\d+)/g,(_,col,row)=>col+(Number(row)>=before?Number(row)+count:row));}
export class LegacySheetEditor {
 private rows=new Map<number,{attrs:string;cells:string[]}>();
 constructor(private source:string){
  for(const match of source.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)){
   const r=Number(/\br="(\d+)"/.exec(match[1])?.[1]);if(!r||this.rows.has(r))throw Error('WORKBOOK_ROW');
   this.rows.set(r,{attrs:match[1],cells:[...(match[2]??'').matchAll(cellPattern)].map(m=>m[0])});
  }
 }
 clearFormulaResults(){for(const row of this.rows.values())row.cells=row.cells.map(c=>/<f\b/.test(c)?c.replace(/\s+t="[^"]*"/,'').replace(/>[\s\S]*<\/c>$/,'/>'):c);}
 insert(before:number,count:number,template:number){
  if(!count)return;const style=this.rows.get(template)??{attrs:` r="${template}"`,cells:[]};if(count<0||count>100)throw Error('WORKBOOK_ROW_LIMIT');
  for(const [r,row] of [...this.rows].sort(([a],[b])=>b-a))if(r>=before){
   if(row.cells.some(c=>/<f\b/.test(c)))throw Error('WORKBOOK_FORMULA_SHIFT');
   this.rows.delete(r);this.rows.set(r+count,{attrs:row.attrs.replace(/\br="\d+"/,`r="${r+count}"`),cells:row.cells.map(c=>c.replace(/\br="([A-Z]+)\d+"/,`r="$1${r+count}"`))});
  }
  for(let r=before;r<before+count;r++)this.rows.set(r,{attrs:style.attrs.replace(/\br="\d+"/,`r="${r}"`),cells:style.cells.map(c=>c.replace(/\br="([A-Z]+)\d+"/,`r="$1${r}"`).replace(/\s+t="[^"]*"/,'').replace(/(?:\/>|>[\s\S]*<\/c>)$/,'/>'))});
  this.source=this.source.replace(/\b(ref|sqref|activeCell|topLeftCell)="([^"]*)"/g,(_,attr,value)=>`${attr}="${reference(value,before,count)}"`);
 }
 copyStyle(rowNumber:number,from:number,to:number){
  const row=this.rows.get(rowNumber);if(!row)throw Error('WORKBOOK_STYLE_ROW');
  const old=row.cells.find(c=>new RegExp(`\\br="${column(from)}${rowNumber}"`).test(c));if(!old)throw Error('WORKBOOK_STYLE_CELL');
  const ref=column(to)+rowNumber,attrs=old.slice(2,old.indexOf('>')).replace(/\/$/,'').replace(/\s+t="[^"]*"/,'').replace(/\br="[^"]*"/,`r="${ref}"`),cell=`<c${attrs}/>`;
  const i=row.cells.findIndex(c=>new RegExp(`\\br="${ref}"`).test(c));if(i<0)row.cells.push(cell);else row.cells[i]=cell;
 }
 moveColumns(rowNumber:number,from:number,delta:number){
  const row=this.rows.get(rowNumber);if(!row||delta<1||delta>100)throw Error('WORKBOOK_COLUMN_SHIFT');
  row.cells=row.cells.map(c=>c.replace(/\br="([A-Z]+)(\d+)"/,(_,col,r)=>`r="${column(number(col)>=from?number(col)+delta:number(col))}${r}"`));
  const shift=(value:string)=>value.replace(/(\$?)([A-Z]{1,3})(\$?)(\d+)/g,(_,a,col,b,r)=>a+column(Number(r)===rowNumber&&number(col)>=from?number(col)+delta:number(col))+b+r);
  this.source=this.source.replace(/\b(ref|sqref|activeCell|topLeftCell)="([^"]*)"/g,(_,attr,value)=>`${attr}="${shift(value)}"`);
 }
 styleAt(rowNumber:number,col:number){const cell=this.rows.get(rowNumber)?.cells.find(c=>new RegExp(`\\br="${column(col)}${rowNumber}"`).test(c));return Number(/\bs="(\d+)"/.exec(cell??'')?.[1]??0);}
 set(rowNumber:number,col:number,value:string,numeric=false,style?:number){
  if(value.length>32767)throw Error('WORKBOOK_CELL_LIMIT');const ref=column(col)+rowNumber;
  let row=this.rows.get(rowNumber);if(!row){row={attrs:` r="${rowNumber}"`,cells:[]};this.rows.set(rowNumber,row);}
  const i=row.cells.findIndex(c=>new RegExp(`\\br="${ref}"`).test(c)),old=i<0?`<c r="${ref}"/>`:row.cells[i];
  let attrs=old.slice(2,old.indexOf('>')).replace(/\/$/,'').replace(/\s+t="[^"]*"/,'');
  if(style!==undefined){if(!Number.isSafeInteger(style)||style<0)throw Error('WORKBOOK_STYLE');attrs=attrs.replace(/\s+s="[^"]*"/,'')+` s="${style}"`;}
  if(numeric&&!/^-?\d+(?:\.\d+)?$/.test(value))throw Error('WORKBOOK_NUMBER');
  const cell=numeric?`<c${attrs}><v>${value}</v></c>`:`<c${attrs} t="inlineStr"><is><t xml:space="preserve">${xmlText(value)}</t></is></c>`;
  if(i<0)row.cells.push(cell);else row.cells[i]=cell;
 }
 render(){
  const rows=[...this.rows].sort(([a],[b])=>a-b);let width=1;
  const body=rows.map(([,row])=>`<row${row.attrs}>${row.cells.sort((a,b)=>number(/\br="([A-Z]+)\d+"/.exec(a)![1])-number(/\br="([A-Z]+)\d+"/.exec(b)![1])).map(c=>{width=Math.max(width,number(/\br="([A-Z]+)\d+"/.exec(c)![1]));return c;}).join('')}</row>`).join('');
  return this.source.replace(/(<sheetData\b[^>]*>)[\s\S]*?<\/sheetData>/,(_,head)=>head+body+'</sheetData>').replace(/<dimension\b[^>]*\/>/,`<dimension ref="A1:${column(width)}${rows.at(-1)?.[0]??1}"/>`);
 }
}
