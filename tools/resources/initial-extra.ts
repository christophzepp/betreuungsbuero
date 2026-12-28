import type {PdfOverlay} from '../../packages/contracts/pdf-export.ts';
// Additional explicit inputs for the pinned five-page F 4389, 02/2026.
// Coordinates follow the original printed lines; these are not inferred legacy values.
export const initialExtraLabels:Record<string,string>={
 'vordruck.pflegegradFestgestellt':'Pflegegrad bereits festgestellt',
 'vordruck.vermoegensstand':'Vermögensstand ohne selbstgenutztes Grundstück',
 'vordruck.berichtBesprechbar':'Anfangsbericht mit der betreuten Person besprechbar',
 'vordruck.berichtGrund':'Falls nicht besprechbar: Begründung',
 'vordruck.anhoerungMoeglich':'Persönliche Anhörung möglich',
 'vordruck.anhoerungGrund':'Falls keine persönliche Anhörung möglich: Begründung',
 'vordruck.gerichtMoeglich':'Anhörung im Gericht möglich',
 'vordruck.gerichtGrund':'Falls Anhörung nicht im Gericht möglich: Begründung',
 'vordruck.aufgabenAenderung':'Änderungen im Umfang der Aufgabenkreise',
 'vordruck.aufgabenText':'Erforderliche Änderungen der Aufgabenkreise'
};
const point=(page:number,x:number,y:number)=>({page,x,y});
const yesNo=(y:number)=>({ja:point(4,71.5,y),nein:point(4,101.5,y)});
export const initialExtraChecks:PdfOverlay['checks']={
 'vordruck.pflegegradFestgestellt':{ja:point(1,130.8,395.9)},
 'vordruck.vermoegensstand':{'unter 10.000 €':point(4,71.5,761.7),'über 10.000 €':point(4,179.5,761.7)},
 'vordruck.berichtBesprechbar':yesNo(710.1),'vordruck.anhoerungMoeglich':yesNo(615.5),'vordruck.gerichtMoeglich':yesNo(519.5),
 'vordruck.aufgabenAenderung':{keine:point(4,71.5,424.9),folgende:point(4,119.2,424.9)}
};
const lines=(y:number,maxLines=2)=>({page:4,x:74,y,width:465,size:9,maxLines,lineHeight:18.96});
export const initialExtraText:PdfOverlay['text']={'vordruck.berichtGrund':lines(692.8),'vordruck.anhoerungGrund':lines(598.2),'vordruck.gerichtGrund':lines(502.2),'vordruck.aufgabenText':lines(407.6,3)};
