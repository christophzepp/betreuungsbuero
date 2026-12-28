import type {TestContext} from 'node:test';
import {randomUUID} from 'node:crypto';
import {identityFixture} from './identity-fixture.ts';
import {startServer} from '../../apps/server/server.ts';
import {healthNotes} from '@betreuungsbuero/application/health-note';
import {postgresNotes} from '@betreuungsbuero/persistence/postgres-note';
import {cases} from '@betreuungsbuero/application/cases';
import {postgresCases} from '@betreuungsbuero/persistence/postgres-cases';
import {care} from '@betreuungsbuero/application/care';
import {postgresCare} from '@betreuungsbuero/persistence/postgres-care';
import {scheduling} from '@betreuungsbuero/application/scheduling';
import {postgresScheduling} from '@betreuungsbuero/persistence/scheduling';
import {filesRuntime} from '../../ops/files-runtime.ts';
import {caseId} from '../../tools/test-lab/fixture.ts';
import type {IntegrationGrant} from '@betreuungsbuero/contracts/integrations';
export async function integrationFixture(t:TestContext){const f=await identityFixture(t),pool=f.db.writerPool,files=await filesRuntime(pool,f.db.artifactDirectory),schedule=scheduling(postgresScheduling(pool));await f.services.identity.change('100',{id:'100',action:'caseGrant',value:{caseId,access:'write'},mutationId:randomUUID(),expectedRevision:await f.revision()});
 const notes=healthNotes(postgresNotes(pool));const server=await startServer(notes,0,undefined,undefined,undefined,f.services.adapter,undefined,undefined,cases(postgresCases(pool)),care(postgresCare(pool)),undefined,schedule,undefined,files);t.after(()=>server.close());
 async function issue(channel:IntegrationGrant['channel']='api',extra:Record<string,unknown>={},actor='100'){const id=randomUUID(),result=await f.services.integrations.change(actor,{id,action:'issue',mutationId:randomUUID(),expectedRevision:await f.revision(),value:{id,actor,channel,label:'AP23 Sandbox',scopes:['cases:read','cases:write'],caseIds:[caseId],allCases:false,office:false,origins:[],days:1,...extra}});return {id,token:result.token!};}
 const call=(token:string,input:unknown,extra:Record<string,string>={})=>fetch(server.origin+'/api/v2/integrations/execute',{method:'POST',headers:{authorization:'Bearer '+token,'x-bb-integration-version':'1','content-type':'application/json',...extra},body:JSON.stringify(input)});
 return {...f,server,issue,call,files,schedule,notes};
}
