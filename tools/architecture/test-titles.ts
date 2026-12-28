import {parse} from '@babel/parser';
export type TestTitle={title:string;line:number};
// Only a complete literal first argument is an independently matchable title.
// Runtime-generated titles remain covered by the full runner, not guessed here.
export function testTitles(source:string):TestTitle[]{
 const ast=parse(source,{sourceType:'unambiguous',allowReturnOutsideFunction:true,plugins:['typescript','jsx']}),titles:TestTitle[]=[];
 function visit(value:unknown):void{
  if(!value||typeof value!=='object')return;if(Array.isArray(value)){for(const item of value)visit(item);return;}
  const node=value as {type?:string;callee?:{type:string;name:string};arguments?:{type:string;value?:string;expressions?:unknown[];quasis?:{value:{cooked:string|null}}[]}[];loc?:{start:{line:number}}};
  if(node.type==='CallExpression'&&node.callee?.type==='Identifier'&&['test','it'].includes(node.callee.name)){const first=node.arguments?.[0];const title=first?.type==='StringLiteral'?first.value:first?.type==='TemplateLiteral'&&first.expressions?.length===0?first.quasis?.[0]?.value.cooked:undefined;if(typeof title==='string')titles.push({title,line:node.loc!.start.line});}
  for(const [key,child] of Object.entries(value))if(!['loc','tokens','comments','leadingComments','trailingComments','innerComments'].includes(key))visit(child);
 }
 visit(ast);return titles;
}
