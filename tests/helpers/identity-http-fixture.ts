import type {TestContext} from 'node:test';
import {identityFixture} from './identity-fixture.ts';
import {startServer} from '../../apps/server/server.ts';
import {healthNotes} from '@betreuungsbuero/application/health-note';
import {postgresNotes} from '@betreuungsbuero/persistence/postgres-note';
import {cases} from '@betreuungsbuero/application/cases';
import {postgresCases} from '@betreuungsbuero/persistence/postgres-cases';
export async function identityHttpFixture(t:TestContext){const f=await identityFixture(t);const server=await startServer(healthNotes(postgresNotes(f.db.writerPool)),0,undefined,undefined,undefined,f.services.adapter,undefined,undefined,cases(postgresCases(f.db.writerPool)));t.after(()=>server.close());return {...f,server};}
