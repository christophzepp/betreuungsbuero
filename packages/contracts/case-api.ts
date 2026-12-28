import { caseFields,caseAssignments } from './cases.ts';
import type { Schema } from './schema.ts';
const ref=(name:string)=>({$ref:`#/components/schemas/${name}`});
const object=(properties:Record<string,Schema>)=>({type:'object',additionalProperties:false,properties,required:Object.keys(properties)});
const string={type:'string'},boolean={type:'boolean'};
export const caseSchemas={
  CaseFields:caseFields.schema,
  CaseAssignments:caseAssignments.schema,
  CaseAssignmentPage:object({value:ref('CaseAssignments'),revision:ref('Revision'),people:{type:'array',maxItems:100,items:object({id:string,name:string,active:boolean})}}),
  CaseRow:object({caseId:ref('Uuid'),title:string,fileNumber:string,archivedAt:{type:['string','null'],format:'date-time'},revision:ref('Revision'),canWrite:boolean}),
  CaseView:object({caseId:ref('Uuid'),title:string,fileNumber:string,archivedAt:{type:['string','null'],format:'date-time'},revision:ref('Revision'),canWrite:boolean,canManage:boolean}),
  CasePage:object({items:{type:'array',maxItems:100,items:ref('CaseRow')},total:{type:'integer',minimum:0},next:{type:['string','null']},canManage:boolean}),
  CreateCaseBody:object({caseId:ref('Uuid'),fields:ref('CaseFields')}),
  ChangeCaseBody:object({fields:ref('CaseFields'),archived:boolean}),
};
export const caseRoutes=[
  {path:'api/v2/cases/:caseId/assignments',file:'routes/case-assignments-api.ts'},
  {path:'api/v2/cases',file:'routes/cases-api.ts'},
  {path:'api/v2/cases/export',file:'routes/cases-export.ts'},
  {path:'api/v2/cases/:caseId',file:'routes/case-api.ts'},
  {path:'api/v2/cases/:caseId/receipts/:mutationId/status',file:'routes/case-status.ts'},
  {path:'api/v2/cases/:caseId/receipts/:mutationId',file:'routes/case-receipt.ts'},
];
export function casePaths(failures:Record<string,unknown>){
  const response=(name:string)=>({...failures,200:{description:'Authorized bounded case result; current grants apply to every request.',content:{'application/json':{schema:ref(name)}}}});
  const parameter=(name:string,where:string,schema:Schema,required=true)=>({name,in:where,schema,required});
  const ids=[parameter('caseId','path',ref('Uuid'))];
  const filters=[parameter('master','query',{enum:['all','filled','missing']},false),parameter('content','query',{enum:['all','filled','empty','unknown']},false),parameter('responsible','query',{type:'string',maxLength:200},false),parameter('q','query',{type:'string',maxLength:200},false),parameter('state','query',{enum:['active','archived','all'],default:'active'},false),parameter('year','query',{type:'string',pattern:'^(?:|[1-9][0-9]{3})$'},false),parameter('cursor','query',{type:'string',maxLength:6000},false),parameter('sort','query',{enum:['id','name','updated','archived'],default:'id'},false),parameter('limit','query',{type:'integer',minimum:1,maximum:100,default:25},false)];
  const write=(operationId:string,body:string,update=false)=>({operationId,parameters:[parameter('Origin','header',string),parameter('X-CSRF-Token','header',string),parameter('Idempotency-Key','header',ref('Uuid')),...(update?[parameter('If-Match','header',{type:'string',pattern:'^"[1-9][0-9]*"$'})]:[])],requestBody:{required:true,content:{'application/json':{schema:ref(body)}}},responses:response('Receipt')});
  const form={type:'object',additionalProperties:false,required:['csrf','caseId','mutationId','revision','title','fileNumber','archived'],properties:{csrf:string,caseId:ref('Uuid'),mutationId:ref('Uuid'),revision:string,title:{type:'string',maxLength:200},fileNumber:{type:'string',maxLength:100},archived:{enum:['true','false']}}};
  const native=(operationId:string)=>({operationId,parameters:[parameter('Origin','header',string)],requestBody:{required:true,content:{'application/x-www-form-urlencoded':{schema:form}}},responses:{303:{description:'Persisted receipt, redirect to authorized overview.'},default:{description:'HTML with retained submitted values.',content:{'text/html':{schema:string}}}}});
  return {
    '/faelle/{caseId}/chronik':{parameters:ids,get:{operationId:'caseChronicle',parameters:[parameter('from','query',{type:'string',format:'date'},false),parameter('to','query',{type:'string',format:'date'},false),parameter('cursor','query',{type:'string',maxLength:2000},false)],responses:{...failures,200:{description:'Authorized native chronology, stable actor/case/date-bound cursor, at most 50 metadata rows, current area rights applied before pagination.'}}}},
    '/api/v2/cases/{caseId}/assignments':{parameters:ids,get:{operationId:'caseAssignments',parameters:[parameter('q','query',{type:'string',maxLength:200},false)],responses:response('CaseAssignmentPage')},patch:write('caseAssign','CaseAssignments',true)},
    '/faelle/{caseId}/zustaendigkeit':{parameters:ids,post:{operationId:'caseAssignForm',parameters:[parameter('Origin','header',string)],requestBody:{required:true,content:{'application/x-www-form-urlencoded':{schema:object({csrf:string,mutationId:ref('Uuid'),revision:string,...caseAssignments.schema.properties as Record<string,Schema>})}}},responses:{200:{description:'Durable assignment receipt; no automatic case grant.'},default:{description:'HTML with retained submitted choices and conflict or authorization failure.'}}}},
    '/api/v2/cases':{get:{operationId:'caseList',parameters:filters,responses:response('CasePage')},post:write('caseCreate','CreateCaseBody')},
    '/api/v2/cases/export':{get:{operationId:'caseListExport',parameters:filters,responses:response('CasePage')}},
    '/api/v2/cases/{caseId}':{parameters:ids,get:{operationId:'caseRead',responses:response('CaseView')},patch:write('caseChange','ChangeCaseBody',true)},
    '/api/v2/cases/{caseId}/receipts/{mutationId}':{parameters:[...ids,parameter('mutationId','path',ref('Uuid'))],get:{operationId:'caseReceipt',responses:response('Receipt')}},
    '/api/v2/cases/{caseId}/receipts/{mutationId}/status':{parameters:[...ids,parameter('mutationId','path',ref('Uuid'))],get:{operationId:'caseStatus',responses:response('MutationStatus')}},
    '/fall-anlegen':{post:native('caseCreateForm')},
    '/start':{post:{operationId:'caseBatchForm',parameters:[parameter('Origin','header',string)],requestBody:{required:true,content:{'application/x-www-form-urlencoded':{schema:object({csrf:string,archived:{enum:['true','false']},item:{type:'array',minItems:1,maxItems:100,items:{type:'string',maxLength:3000,description:'JSON caseId, expectedRevision, mutationId and fields from the displayed page; original command retained for retries.'}}}),encoding:{item:{style:'form',explode:true}}}}},responses:{200:{description:'HTML with a separate durable receipt or failure for each selected case. Partial completion is explicit; replay retains each original command.'},default:{description:'Selection or authorization failed.'}}}},
    '/faelle/{caseId}/verwalten':{parameters:ids,post:native('caseChangeForm')},
  };
}
