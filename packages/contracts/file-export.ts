import type {FileGeometry} from './file-geometry.ts';
import type {PdfRecipe,PdfManifest} from './pdf-export.ts';
export type FileExportRequest={scope:string;fileId:string;versionId:string;exportId:string;expectedRevision:number};
export type FileAnnotationSnapshot={schemaVersion:1;exportId:string;scope:string;fileId:string;versionId:string;revision:number;actor:string;capturedAt:string;filename:string;sourceHash:string;annotations:{id:string;page:number;body:string;geometry:FileGeometry;actor:string}[]};
export type FileExportRecord={snapshot:FileAnnotationSnapshot;recipe:PdfRecipe;status:'pending'|'ready'|'failed';manifest:PdfManifest|null;failure:string|null;jobState:string};
