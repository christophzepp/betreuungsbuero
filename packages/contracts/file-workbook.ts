import type {FileEntry} from './files.ts';
export const fileWorkbookCollections=['history','versions','annotations','proposals'] as const;
export type FileWorkbookCollection=typeof fileWorkbookCollections[number];
export type FileWorkbook={schemaVersion:1;revision:number;entry:FileEntry;collections:Record<FileWorkbookCollection,Record<string,unknown>[]>;source:unknown};
