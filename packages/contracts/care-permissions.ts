import {careSection} from './care.ts';
import type {Permission} from './identity-permissions.ts';
export const careAreaPermissions:Record<string,Permission[]>={
 stammdaten:['menuStammdaten'],gesundheit:['menuCaseFile','menuCaseFileHealth'],
 lebensunterhalt:['menuCaseFile','menuCaseFileLivelihood'],wohnen:['menuCaseFile','menuCaseFileHousing'],
 faehigkeiten:['menuCaseFile'],wuensche:['menuCaseFile','menuCaseFileGoalPlanning'],
 genehmigungen:['menuCaseFile','menuCaseFileApprovals'],dokumentation:['menuDocumentation'],
 kontaktmonitor:['menuCaseOrganization','menuCaseOrgContactMonitor'],betreuungsuebersicht:['menuCaseOrganization','menuCaseOrgOverview'],
 berichtsvorbereitung:['viewDocuments'],
};
export function carePermissions(section:string):Permission[]{return ['viewCases',...careAreaPermissions[careSection(section).area]];}
