import {existsSync,realpathSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
// Invoke npm through Node, including on Windows; no command shell or .cmd interpolation.
export function npmArguments(args:string[]){
 const bin=dirname(realpathSync(process.execPath));
 const candidates=[process.env.npm_execpath,resolve(bin,'node_modules/npm/bin/npm-cli.js'),resolve(bin,'../lib/node_modules/npm/bin/npm-cli.js')];
 const cli=candidates.find((p):p is string=>!!p&&/npm-cli\.(?:js|cjs)$/.test(p)&&existsSync(p));
 if(!cli)throw Error('NPM_CLI_NOT_FOUND');return [cli,...args];
}
