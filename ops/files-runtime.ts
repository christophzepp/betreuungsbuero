import {fileWorkbook} from '@betreuungsbuero/pdf/file-workbook';
import {pdfPageCount} from '@betreuungsbuero/pdf/page-count';
import {fileExports} from '@betreuungsbuero/application/file-exports';
import {postgresFileExports} from '@betreuungsbuero/persistence/file-exports';
import {fileAnnotationStore} from '@betreuungsbuero/pdf/export-store';
import {fileSpool} from '@betreuungsbuero/persistence/file-spool';
import type {Pool} from 'pg';
import {join} from 'node:path';
import {mkdir} from 'node:fs/promises';
import {files} from '@betreuungsbuero/application/files';
import {documents} from '@betreuungsbuero/application/documents';
import {postgresFiles} from '@betreuungsbuero/persistence/files';
import {postgresDocuments} from '@betreuungsbuero/persistence/postgres-documents';
import {documentFiles} from '@betreuungsbuero/persistence/document-files';
export async function filesRuntime(pool:Pool,documentRoot:string,artifacts=documentRoot){const officeRoot=join(documentRoot,'office');await mkdir(officeRoot,{recursive:true,mode:0o700});const service=files(postgresFiles(pool),documents(postgresDocuments(pool),await documentFiles(documentRoot)),await documentFiles(officeRoot),fileSpool(),undefined,pdfPageCount,fileWorkbook);service.annotationExports=fileExports(postgresFileExports(pool),fileAnnotationStore(artifacts),service);return service;}
