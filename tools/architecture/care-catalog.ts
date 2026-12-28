import {writeFileSync} from 'node:fs';
import {careSections} from '../../packages/contracts/care.ts';
const quote=(value:string)=>"'"+value.replaceAll("'","''")+"'";
const rows=careSections.map(s=>`(${quote(s.id)},ARRAY[${s.path.map(quote).join(',')}],${s.list},${quote(JSON.stringify(Object.fromEntries(s.fields.map(f=>[f.key,{kind:f.kind,max:f.max,...(f.choices?{choices:f.choices}:{}),...(f.labels?{labels:f.labels}:{})}]))))}::jsonb)`);
writeFileSync('packages/persistence/care-catalog.sql','-- Generated from the reviewed care field registry; checked for drift in tests.\nINSERT INTO public.poc_care_fields(section,path,is_list,fields) VALUES\n'+rows.join(',\n')+';\n');
