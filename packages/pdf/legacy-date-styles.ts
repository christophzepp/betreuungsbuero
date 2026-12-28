// Create date and decimal variants without changing any original font, fill, border or alignment.
// Inputs are hash-pinned original templates.
export class LegacyDateStyles {
 private original:string;private styles:string[];private initial:number;
 constructor(private xml:string){
  const group=/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml);if(!group||!/<numFmt\b[^>]*numFmtId="164"/.test(xml))throw Error('WORKBOOK_DATE_FORMAT');
  this.original=group[0];this.styles=[...group[1].matchAll(/<xf\b[^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g)].map(m=>m[0]);this.initial=this.styles.length;if(this.initial!==Number(/\bcount="(\d+)"/.exec(group[0])?.[1]))throw Error('WORKBOOK_DATE_STYLE_COUNT');
 }
 date(base:number){return this.format(base,164);}
 money(base:number){return this.format(base,2);}
 time(base:number){return this.format(base,20);}
 private format(base:number,id:number){
  const source=this.styles[base];if(!source)throw Error('WORKBOOK_DATE_STYLE');if(new RegExp('\\bnumFmtId="'+id+'"').test(source))return base;
  let next=source.replace(/\bnumFmtId="\d+"/,'numFmtId="'+id+'"');if(next===source)throw Error('WORKBOOK_DATE_STYLE');
  next=/\bapplyNumberFormat="/.test(next)?next.replace(/\bapplyNumberFormat="[^"]*"/,'applyNumberFormat="1"'):next.replace('<xf ','<xf applyNumberFormat="1" ');
  const found=this.styles.indexOf(next);if(found>=0)return found;this.styles.push(next);return this.styles.length-1;
 }
 render(){return this.styles.length===this.initial?this.xml:this.xml.replace(this.original,this.original.replace(/count="\d+"/,`count="${this.styles.length}"`).replace(/(<cellXfs\b[^>]*>)[\s\S]*?<\/cellXfs>/,(_,head)=>head+this.styles.join('')+'</cellXfs>'));}
}
