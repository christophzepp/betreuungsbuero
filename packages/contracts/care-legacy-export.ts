import type {FinanceWorkbook} from './finance-workbook.ts';
import {careSections} from './care.ts';
export const careWorkbookSections=careSections.map(section=>section.id);
import type {CarePage,CareHistory} from './care.ts';
export type CareWorkbookHistory={section:string;entries:CareHistory[]}[];
export type LegacyCareExport={caseId:string;revision:number;title:string;finance?:FinanceWorkbook;history?:CareWorkbookHistory;sections:{id:string;pages:CarePage[]}[]};
