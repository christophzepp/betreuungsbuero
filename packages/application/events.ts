import {Fault} from '@betreuungsbuero/contracts';
import {resourceId} from './access.ts';
import type {EventPage} from '@betreuungsbuero/contracts/jobs';
export interface EventReader {read(actor:string,caseId:string,cursor:string):Promise<EventPage>}
export function events(reader:EventReader){return {async read(actor:string|null,caseId:string,cursor:string){
  if(!actor)throw new Fault(401,'AUTH_REQUIRED','Bitte erneut anmelden.');
  resourceId(caseId);if(!/^\d{1,19}$(?![\s\S])/.test(cursor)||BigInt(cursor)>9223372036854775807n)throw new Fault(422,'INVALID_INPUT','Ungültiger Ereigniscursor.');
  return reader.read(actor,caseId,cursor);
}};}
export type Events=ReturnType<typeof events>;
