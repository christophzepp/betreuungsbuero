import type {Request,Response} from 'express';
import {Fault} from '@betreuungsbuero/contracts';
import {parseJson} from '@betreuungsbuero/contracts/json';
import {integrationVersion,type IntegrationGrant,type IntegrationCall,integrationOperations} from '@betreuungsbuero/contracts/integrations';
import {publicFailure,type AppContext} from '@betreuungsbuero/http-context';
export function integrationFailure(res:Response,e:unknown){const f=publicFailure(e,res.locals.poc as AppContext);res.status(f.status).json(f.body);}
export function integrationBearer(req:Request){const auth=req.headers.authorization;if(req.headers.cookie||typeof auth!=='string'||!auth.startsWith('Bearer '))throw new Fault(401,'AUTH_REQUIRED','Einen eigenen Schnittstellenzugang verwenden.');return auth.slice(7);}
export function integrationOrigin(req:Request,res:Response,g:IntegrationGrant){const origin=req.headers.origin;if(origin&&!g.origins.includes(origin))throw new Fault(403,'CSRF_REJECTED','Diese Herkunft ist nicht freigegeben.');if(origin)res.set({'Access-Control-Allow-Origin':origin,'Vary':'Origin','Access-Control-Expose-Headers':'ETag,X-BB-Integration-Version'});res.set('X-BB-Integration-Version',integrationVersion);}
export function integrationProtocol(req:Request){if(req.headers['x-bb-integration-version']!==integrationVersion)throw new Fault(426,'CLIENT_VERSION_UNSUPPORTED','Schnittstellenvertrag 1 mit API v2 erforderlich.');}
export function integrationCondition(req:Request,c:IntegrationCall){
 if(!integrationOperations[c.operation].write)return;
 if(c.operation==='files.reserve'||c.operation==='files.finalize')return; // Version UUID and baseVersionId form the document CAS contract.
 const {expectedRevision,mutationId}=c.input;if(!req.headers['if-match']||!req.headers['idempotency-key'])throw new Fault(428,'REVISION_REQUIRED','Ausgangsrevision und Vorgangskennung mitsenden.');
 if(req.headers['if-match']!=='"'+expectedRevision+'"'||req.headers['idempotency-key']!==mutationId)throw new Fault(422,'INVALID_INPUT','Header und Schreibauftrag müssen übereinstimmen.');
}
export async function integrationJson(req:Request,max=1048576){if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']??''))throw new Fault(415,'CONTENT_TYPE','JSON erforderlich.');if(Number(req.headers['content-length'])>max)throw new Fault(413,'BODY_TOO_LARGE','Anfrage zu groß.');let size=0;const parts:Buffer[]=[];for await(const part of req){size+=part.length;if(size>max)throw new Fault(413,'BODY_TOO_LARGE','Anfrage zu groß.');parts.push(Buffer.from(part));}return parseJson(Buffer.concat(parts).toString('utf8'));}
export const escapeIntegration=(v:unknown)=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export function integrationPage(res:Response,title:string,body:string){res.set('Content-Security-Policy',"default-src 'none'; style-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'").type('html').send(`<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeIntegration(title)} · Betreuungsbüro</title><link rel="stylesheet" href="/finanz-stil.css"></head><body><main><nav><a href="/konto">Konto</a> · <a href="/integrationen">Schnittstellen</a></nav><h1>${escapeIntegration(title)}</h1>${body}</main></body></html>`);}
