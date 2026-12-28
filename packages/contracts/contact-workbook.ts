import type {CommunicationEntry} from './communication.ts';
export type ContactWorkbook={revision:number;records:{entry:CommunicationEntry;history:{action:string;at:string;revision:number}[]}[]};
