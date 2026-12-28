// Static data used by the browser and the server. Keep executable validation in care.ts.
import {careFollowUpSections} from './care-followups.ts';
import {careDocumentation} from './care-documentation.ts';
import {masterSections,provisionSections,customProvisions} from './care-master.ts';
import {healthHousingSections} from './care-health-housing.ts';
import {planningSections} from './care-planning.ts';
import {careReportSections} from './care-report-catalog.ts';
import type {CareSection} from './care-fields.ts';
export {carePlanningModules} from './care-planning.ts';
export {careLinkedSections} from './care-linked.ts';
export const careReportIds = careReportSections.map(section => section.id);
export const careAreas = {berichtsvorbereitung:'Berichtsvorbereitung',dokumentation:'Falldokumentation',stammdaten:'Stammdaten',gesundheit:'Gesundheit',lebensunterhalt:'Lebensunterhalt',wohnen:'Wohnen',faehigkeiten:'Fähigkeiten und Alltag',wuensche:'Wünsche und Bedarfe',genehmigungen:'Genehmigungen',kontaktmonitor:'Kontaktmonitor',betreuungsuebersicht:'Betreuungsübersicht'};
export const careSections: readonly CareSection[]=[...careFollowUpSections,...careReportSections,careDocumentation,customProvisions,...masterSections,...provisionSections,...healthHousingSections,...planningSections];
