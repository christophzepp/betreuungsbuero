import {identityWorkbook} from '@betreuungsbuero/pdf/identity-workbook';
import {integrations} from '@betreuungsbuero/application/integrations';
import {postgresIntegrations} from '@betreuungsbuero/persistence/integrations';
import {integrationRoutes} from '../apps/server/integration-http.ts';
import type {Pool} from 'pg';
import {identity} from '@betreuungsbuero/application/identity';
import {settings} from '@betreuungsbuero/application/settings';
import {secrets,type SecretTester} from '@betreuungsbuero/application/secrets';
import {postgresIdentity} from '@betreuungsbuero/persistence/identity';
import {postgresSettings,logoValue} from '@betreuungsbuero/persistence/settings';
import {postgresSecrets} from '@betreuungsbuero/persistence/secrets';
import {identityCrypto,secretCipher} from '@betreuungsbuero/persistence/identity-crypto';
import {identityAdapter} from '../apps/server/identity-http.ts';
export async function identityRuntime(pool:Pool,master:Uint8Array,expected:{id:string;environment:'production'|'demo'},tester?:SecretTester,secure=true){const info=(await pool.query('SELECT public.poc_installation_info() AS info')).rows[0].info;if(info.installation_id!==expected.id||info.environment!==expected.environment)throw Error('INSTALLATION_IDENTITY_MISMATCH');const crypto=identityCrypto(master),cipher=secretCipher(master,expected.id),services={integrations:integrations(postgresIntegrations(pool),crypto),identity:identity(postgresIdentity(pool),crypto,identityWorkbook),settings:settings(postgresSettings(pool),logoValue,identityWorkbook),secrets:secrets(postgresSecrets(pool),{...cipher,proof:crypto.proof},tester)};const adapter=identityAdapter(services,expected,crypto.proof,secure),configure=adapter.configure;adapter.configure=(app,origin)=>{configure?.(app,origin);integrationRoutes(app,services.integrations);};return {...services,adapter};}
