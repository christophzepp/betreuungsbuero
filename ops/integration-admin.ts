import {Pool} from 'pg';
import {installIntegrations} from './integration-install.ts';
const [mode,role,...rest]=process.argv.slice(2);if(mode!=='install'||!role||rest.length)throw Error('INTEGRATION_ADMIN_ARGUMENTS: install writer-role');const pool=new Pool();try{console.log(JSON.stringify(await installIntegrations(pool,role)));}catch{console.error('INTEGRATION_INSTALL_NOT_CONFIRMED: Eigentümerrolle, AP22-Stand und Schreibrolle prüfen.');process.exitCode=1;}finally{await pool.end();}
