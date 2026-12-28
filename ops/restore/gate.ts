import {lstat} from 'node:fs/promises';
import {join} from 'node:path';
export async function assertRestoreReleased(...directories:string[]){for(const directory of directories){try{await lstat(join(directory,'.restore-quarantine'));}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')continue;throw e;}throw Error('RESTORE_QUARANTINED: restore is verified separately; activation requires the controlled cutover plan.');}}
