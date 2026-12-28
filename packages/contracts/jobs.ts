export type JobKind='pdf'|'ocr'|'import'|'folder'|'provider';
export type JobState='pending'|'running'|'succeeded'|'failed'|'unknown';
export type Job={id:string;kind:JobKind;service:string;effectKey:string;payload:Record<string,unknown>;attempts:number;token:string};
export type JobView={id:string;kind:JobKind;service:string;state:JobState;attempts:number;failure:string|null;result:string|null};
export type WorkerLimits={maxRunning:number;maxHeavy:number;maxQueued:number};
export type EventPage={schemaVersion:1;cursor:string;reset:boolean;events:{cursor:string;type:string;revision:number}[]};
