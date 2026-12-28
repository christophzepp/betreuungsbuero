import {financeSection,validFinanceValue} from '@betreuungsbuero/contracts/finance';
import {proposalSource,type DebtProposal} from '@betreuungsbuero/contracts/finance-proposal';
import {validIban,normalizedIban} from '@betreuungsbuero/contracts/finance-bank';
export function debtProposal(versionId:string,text:string):DebtProposal{
 proposalSource(versionId,text);const values:Record<string,string>={receiptVersion:versionId,status:'offen'},warnings:string[]=[],evidence:DebtProposal['evidence']=[],candidates=new Map<string,string[]>();
 const names:Record<string,string>={'gläubiger':'glaeubiger','aktenzeichen':'aktenzeichen','hauptforderung':'hauptforderung','mahnkosten':'mahnkosten','bearbeitungskosten':'bearbeitungskosten','prozesskosten':'prozesskosten','bereits gezahlt':'basisGezahlt','rate':'ratenhoehe','ratenintervall':'ratenintervall','ratenbeginn':'ratenbeginn','forderungsbeginn':'forderungsbeginn','iban':'bankverbindung.iban','bic':'bankverbindung.bic','kontoinhaber':'bankverbindung.kontoinhaber','bank':'bankverbindung.bank','verwendungszweck':'verwendungszweck'};
 for(const line of text.split(/\r?\n/)){const m=/^\s*([^:]{1,50}):\s*(.+?)\s*$/.exec(line);if(!m)continue;const label=m[1].toLocaleLowerCase('de-DE').trim();if(!Object.hasOwn(names,label))continue;const field=names[label];const spec=financeSection('debts').fields.find(f=>f.key===field)!;let value=m[2];
  if(spec.kind==='money'){
   value=value.replace(/\s*(EUR|€)$/,'').trim();if(!/^(?:0|[1-9]\d*|[1-9]\d{0,2}(?:\.\d{3})+),\d{2}$/.test(value)){warnings.push(spec.label+': Betragsschreibweise prüfen.');continue;}
   value=value.replaceAll('.','').replace(',','.');
  }
  if(spec.kind==='date'){const d=/^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value);if(d)value=`${d[3]}-${d[2]}-${d[1]}`;}
  if(field==='bankverbindung.iban'){value=normalizedIban(value);if(!validIban(value)){warnings.push('Die erkannte IBAN ist ungültig.');continue;}}
  if(!validFinanceValue(spec,value)){warnings.push(spec.label+': Angabe nicht eindeutig verwendbar.');continue;}
  candidates.set(field,[...(candidates.get(field)??[]),value]);evidence.push({field,line});
 }
 for(const [field,found] of candidates){if(new Set(found).size===1)values[field]=found[0];else warnings.push(financeSection('debts').fields.find(f=>f.key===field)!.label+': widersprüchliche Angaben; keine Vorbelegung.');}
 if(!values.glaeubiger||!values.hauptforderung)warnings.push('Gläubiger und Hauptforderung am Original prüfen und gegebenenfalls ergänzen.');
 return {versionId,values,warnings,evidence};
}
