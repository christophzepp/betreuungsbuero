import type {FinanceQuery} from '@betreuungsbuero/contracts/finance-query';
import {financeSection} from '@betreuungsbuero/contracts/finance';
import {at,type Stored} from './care-values.ts';
const normalized = (v:unknown) => String(v ?? '').normalize('NFKC').toLocaleLowerCase('de-DE');
export function financeMatches(row:Stored,section:string,query:FinanceQuery) {
  const spec = financeSection(section);
  const text = spec.fields.map(f => at(row,f.key.split('.'))).filter(v => typeof v === 'string' || typeof v === 'number').join('\n');
  if (query.q && !normalized(text).includes(normalized(query.q))) return false;
  if (query.category && normalized(row.category ?? row.kategorie) !== normalized(query.category)) return false;
  if (query.status && row.status !== query.status) return false;
  const date = row[section === 'payments' ? 'datum' : section === 'accounts' ? 'balanceDate' : section === 'debts' ? 'forderungsbeginn' : 'date'];
  if (query.year && (typeof date !== 'string' || !date.startsWith(query.year+'-'))) return false;
  return true;
}
