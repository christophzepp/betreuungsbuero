import {officePrint} from '@betreuungsbuero/pdf/office-print';
import {officeWorkbook} from '@betreuungsbuero/pdf/office-workbook';
import {financeTable} from '@betreuungsbuero/pdf/finance-table';
import {financePdf} from '@betreuungsbuero/pdf/finance';
import type {Pool} from 'pg';
import {office} from '@betreuungsbuero/application/office';
import {postgresOffice} from '@betreuungsbuero/persistence/office';
import {officeInvoicePdf} from '@betreuungsbuero/pdf/office';
import {officeBank} from '@betreuungsbuero/application/office-bank';
import type {FintsTransport} from '@betreuungsbuero/application/fints-ports';
import {postgresOfficeBank} from '@betreuungsbuero/persistence/office-bank';
export function officeRuntime(pool:Pool){return office(postgresOffice(pool),officeInvoicePdf,financeTable,financePdf,officeWorkbook,officePrint);}
export function officeBankRuntime(pool:Pool,transport?:FintsTransport){return officeBank(postgresOfficeBank(pool),transport);}
