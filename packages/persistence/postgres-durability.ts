import type {Pool,PoolClient} from 'pg';
export async function assertDurability(db:Pool|PoolClient) {
  const {rows}=await db.query(`SELECT current_setting('fsync') fsync,current_setting('full_page_writes') full_page_writes,
    current_setting('synchronous_commit') synchronous_commit,pg_is_in_recovery() recovery,current_setting('server_version_num') version`);
  const config=rows[0];if(config?.fsync!=='on'||config.full_page_writes!=='on'||!['on','remote_apply'].includes(config.synchronous_commit)||config.recovery!==false)throw new Error('UNSAFE_DURABILITY');return config;
}
