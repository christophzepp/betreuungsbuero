import {constants,deflateRawSync} from 'node:zlib';
import {isDeepStrictEqual} from 'node:util';
import type {Plugin} from 'vite';
import * as catalogue from '../../packages/contracts/care-catalogue.ts';
import {inflateFixed} from './data-codec.ts';
export function packCatalogue(value:unknown){
 const raw=Buffer.from(JSON.stringify(value)),packed=deflateRawSync(raw,{level:9,strategy:constants.Z_FIXED});
 const decoded=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(inflateFixed(packed,raw.length)));
 if(!isDeepStrictEqual(decoded,JSON.parse(raw.toString('utf8'))))throw Error('Care catalogue changed during compression');
 return {base64:packed.toString('base64'),bytes:raw.length};
}
// Encode only static field metadata. A single stream lets all sections share
// repeated field definitions. The original module is used unchanged on the server.
export function compactCareCatalogue(): Plugin {
  return {
    name: 'compact-care-catalogue', apply: 'build', enforce: 'pre',
    transform(_code, id) {
      if (this.environment.name !== 'client' ||
          !id.replaceAll('\\','/').endsWith('/packages/contracts/care-catalogue.ts')) return;
      const packed = packCatalogue(catalogue);
      const inflate = inflateFixed.toString().replaceAll('__name(', '((fn)=>fn)(');
      const code = `
        const bytes = Uint8Array.from(atob(${JSON.stringify(packed.base64)}), c => c.charCodeAt(0));
        const raw = (${inflate})(bytes, ${packed.bytes});
        const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
        ${Object.keys(catalogue).map(key => `export const ${key} = data.${key};`).join('\n')}
      `;
      return {code, map:null};
    },
  };
}
