import type {PageCountRepository} from '@betreuungsbuero/contracts/file-page-count';
import type {CommunicationCommand} from '@betreuungsbuero/contracts/communication';
import type {FileTreeRepository} from '@betreuungsbuero/contracts/file-tree';
import type {ExplorerState,ExplorerCommand,ExplorerReceipt} from '@betreuungsbuero/contracts/file-explorer';
import type {FileExportRequest,FileExportRecord} from '@betreuungsbuero/contracts/file-export';
import type {FileCommand,FileEntry,FileReceipt,FileValue} from '@betreuungsbuero/contracts/files';
import type {UploadSpec,BlobManifest} from '@betreuungsbuero/contracts/documents';
export type FileUpload={scope:string;id:string;versionId:string;actor:string;spec:UploadSpec;state:'staged'|'available'|'blocked';manifest:BlobManifest|null;receipt:unknown};
export type FilePage={revision:number;entries:FileEntry[];next:string|null;canWrite:boolean};
export type FileRepository={
 tree?:FileTreeRepository;
 pageCounts?:PageCountRepository;
 explorer(actor:string,scope:string):Promise<ExplorerState>;
 explorerChange(actor:string,c:ExplorerCommand):Promise<ExplorerReceipt>;
 explorerReceipt(actor:string,scope:string,mutationId:string):Promise<ExplorerReceipt>;
 explore(actor:string,scope:string,q:{after:string;view:string;search:string;parent:string}):Promise<FilePage & {state:ExplorerState}>;
 read(actor:string,scope:string,after:string,view:string,search:string,parent?:string,versionInfo?:boolean):Promise<FilePage>;
 entry(actor:string,scope:string,id:string,write?:boolean,versionInfo?:boolean):Promise<FileEntry>;
 change(actor:string,c:FileCommand):Promise<FileReceipt>;
 commitChat(actor:string,link:FileCommand,attachment?:CommunicationCommand):Promise<FileReceipt>;
 details(actor:string,scope:string,id:string,cursors?:Record<string,string>,collection?:string):Promise<{history:any[];proposals:any[];annotations:any[];versions:any[];next:Record<string,string>}>;
 duplicates(actor:string,scope:string):Promise<unknown[]>;
 source(actor:string,scope:string,id:string):Promise<unknown>;
 proposal(actor:string,scope:string,id:string,proposalId:string):Promise<any>;
 receipt(actor:string,mutationId:string):Promise<FileReceipt>;
 reserve(actor:string,scope:string,id:string,versionId:string,spec:UploadSpec):Promise<FileUpload>;
 upload(actor:string,scope:string,id:string,versionId:string):Promise<FileUpload>;
 stage(actor:string,scope:string,id:string,versionId:string,manifest:BlobManifest):Promise<void>;
 finish(actor:string,scope:string,id:string,versionId:string,receipt:unknown):Promise<FileUpload>;
 block(scope:string,id:string,versionId:string):Promise<void>;
};

export type FileSpool=(name:string,bytes:number,stream:AsyncIterable<Uint8Array>,consume:(sha256:string,chunks:AsyncIterable<Uint8Array>)=>Promise<FileUpload>)=>Promise<FileUpload>;

export interface FileExportAccess{create(actor:string|null,request:FileExportRequest):Promise<FileExportRecord>;read(actor:string|null,scope:string,fileId:string,id:string):Promise<FileExportRecord>;download(actor:string|null,scope:string,fileId:string,id:string):Promise<Buffer>;list(actor:string|null,scope:string,fileId:string,after?:string):Promise<{entries:{id:string;version_id:string;created_at:string;status:string}[];next:string|null}>}
