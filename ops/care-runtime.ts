import {financeWorkbookSnapshot,checkFinanceWorkbook} from '@betreuungsbuero/application/finance-workbook';import {finance} from '@betreuungsbuero/application/finance';import {postgresFinance} from '@betreuungsbuero/persistence/postgres-finance';
import {financePdf} from '@betreuungsbuero/pdf/finance';
import type {Pool} from 'pg';
import {care} from '@betreuungsbuero/application/care';
import {postgresCare} from '@betreuungsbuero/persistence/postgres-care';
import {textTable,readTextTable} from '@betreuungsbuero/pdf/text-table';
import {readLegacyWorkbook} from '@betreuungsbuero/pdf/legacy-workbook';
import {legacyCareExport} from '@betreuungsbuero/pdf/legacy-care-export';
export function careRuntime(pool:Pool){const financial=finance(postgresFinance(pool));return care(postgresCare(pool),{financeSnapshot:(actor,id)=>financeWorkbookSnapshot(financial,actor,id),financeCheck:(actor,model)=>checkFinanceWorkbook(financial,actor,model),table:textTable,readTable:readTextTable,readLegacyTable:readLegacyWorkbook,legacyExport:legacyCareExport,pdf:r=>financePdf(r,{heading:'BETREUUNGSBÜRO / ÜBERSICHT',creator:'Betreuungsbereiche 0.8 / care-overview.v1'})});}
