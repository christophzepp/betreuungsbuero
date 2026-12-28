import {parse} from '@babel/parser';
export type Access={path:string;line:number;kind:'read'|'write'|'delete'|'call'|'function'|'define';computed:boolean;scope:string|null};
type Node={type?:string;name?:string;value?:unknown;computed?:boolean;object?:Node;property?:Node;callee?:Node;left?:Node;argument?:Node;operator?:string;loc?:{start:{line:number;column:number}};[key:string]:unknown};
function chain(node:Node|undefined):string|null{
 if(!node)return null;if(node.type==='Identifier')return node.name??null;if(node.type==='ThisExpression')return 'this';
 if(node.type==='MemberExpression'||node.type==='OptionalMemberExpression'){
  const prefix=chain(node.object);if(!prefix)return null;
  const property=node.computed?typeof node.property?.value==='string'?node.property.value:'[]':node.property?.name;
  return property?prefix+'.'+property:null;
 }return null;
}
// Syntax candidates preserve scope and source lines; dynamic calls are never treated as resolved edges.
export function accesses(source:string,startLine=1){
 const ast=parse(source,{sourceType:'unambiguous',allowReturnOutsideFunction:true,plugins:['typescript','jsx']});
 const result:Access[]=[];
 function visit(value:unknown,parent?:Node,key?:string,scope:string|null=null,owner?:string):void{
  if(!value||typeof value!=='object')return;if(Array.isArray(value)){for(const item of value)visit(item,parent,key,scope,owner);return;}
  const node=value as Node,line=startLine+(node.loc?.start.line??1)-1;
  const memberKey=(node.key as Node)?.name??(node.key as Node)?.value;
  const objectPath=['ObjectProperty','ObjectMethod'].includes(node.type??'')?(owner??'{object@'+line+'}')+'.'+(node.computed?'[]':String(memberKey)):undefined;
  const add=(path:string,kind:Access['kind'])=>result.push({path,line,kind,computed:path.includes('.[]'),scope});
  if(['FunctionDeclaration','FunctionExpression','ArrowFunctionExpression','ObjectMethod','ClassMethod','ClassPrivateMethod'].includes(node.type??'')){
   const name=(node.id as Node)?.name??objectPath??owner??String(memberKey??'<callback>');
   scope=name+'@'+line+':'+(node.loc?.start.column??0);add(name,'function');
  }
  if(node.type==='ObjectProperty'&&objectPath)add(objectPath,'define');
  if(node.type==='MemberExpression'||node.type==='OptionalMemberExpression'){
   const path=chain(node);if(path&&!(parent&&(parent.type==='MemberExpression'||parent.type==='OptionalMemberExpression')&&key==='object')){
    const kind=parent?.type==='AssignmentExpression'&&key==='left'||parent?.type==='UpdateExpression'&&key==='argument'?'write':parent?.type==='UnaryExpression'&&parent.operator==='delete'?'delete':(parent?.type==='CallExpression'||parent?.type==='OptionalCallExpression')&&key==='callee'?'call':'read';add(path,kind);
   }
  }
  if(node.type==='CallExpression'&&node.callee?.type==='Identifier')add(node.callee.name!,'call');
  for(const [name,item] of Object.entries(node))if(!['loc','start','end','comments','tokens','extra'].includes(name)){
   const nextOwner=node.type==='VariableDeclarator'&&name==='init'?chain(node.id as Node):node.type==='AssignmentExpression'&&name==='right'?chain(node.left):node.type==='ObjectProperty'&&name==='value'?objectPath:node.type==='ObjectExpression'&&name==='properties'?owner:node.type==='ArrayExpression'&&name==='elements'?owner&&owner+'.[]':undefined;
   visit(item,node,name,scope,nextOwner??undefined);
  }
 }visit(ast);return result;
}
export function htmlScripts(html:string){
 const result:{code:string;line:number;index:number}[]=[];let index=0,line=1,last=0;
 for(const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)){
  index++;const start=match.index!+match[0].indexOf('>')+1;line+=html.slice(last,start).split('\n').length-1;last=start;
  const type=/\btype\s*=\s*(["'])(.*?)\1/i.exec(match[1])?.[2]?.toLowerCase()??'';
  if(['','text/javascript','application/javascript','module'].includes(type))result.push({code:match[2],line,index});
 }return result;
}
export function functionPaths(rows:Access[]){
 const scopes=new Map<string,{scope:string;name:string;line:number;writes:{path:string;line:number;computed:boolean}[];calls:{path:string;line:number}[];effects:string[]}>();
 for(const row of rows)if(row.kind==='function'&&row.scope)scopes.set(row.scope,{scope:row.scope,name:row.path,line:row.line,writes:[],calls:[],effects:[]});
 for(const row of rows){const scope=row.scope&&scopes.get(row.scope);if(!scope)continue;if(['write','delete'].includes(row.kind))scope.writes.push({path:row.path,line:row.line,computed:row.computed});if(row.kind==='call')scope.calls.push({path:row.path,line:row.line});}
 for(const scope of scopes.values()){
  const calls=scope.calls.map(c=>c.path);const tags:[string,RegExp][]=[['browser-storage',/localStorage|sessionStorage|indexedDB|\.put$|\.setItem$/],['database',/\bdb\.|\.query$|\.prepare$|\.transaction$/],['network',/fetch$|axios|sendMail|sendFax|\.send$|\.request$/],['filesystem',/writeFile|appendFile|rename|unlink|copyFile|mkdir|createWriteStream/],['domain-persistence',/save|persist|commit|import|sync|upload|delete|remove/i],['export-pdf',/export|download|\.saveAs$|drawText|addPage|\.print$/i]];
  scope.effects=tags.filter(([,re])=>calls.some(call=>re.test(call))).map(([name])=>name);
 }return [...scopes.values()];
}
