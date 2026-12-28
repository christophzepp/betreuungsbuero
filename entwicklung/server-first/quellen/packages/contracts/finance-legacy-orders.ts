import type {Cell} from './migration.ts';
export type BankSourceRow={table:string;ordinal:number;values:Record<string,Cell>};
export type LegacyBankEntry={key:string;kind:'order'|'recurring';legacyId:string;caseId:string;values:Record<string,string|null>};
export type LegacyBankPage={items:LegacyBankEntry[];next:string|null};
export const legacyBankLabels:Record<string,string>={konto_iban:'Auftraggeberkonto',empfaenger_name:'Empfänger',empfaenger_iban:'Empfänger-IBAN',empfaenger_bic:'Empfänger-BIC',amount:'Betrag in EUR',zweck:'Verwendungszweck',termin:'Ausführungsdatum',status:'Überlieferter Status',status_detail:'Statusangabe',source:'Ursprung',source_ref:'Quellkennung',end_to_end_id:'End-to-End-Kennung',hibiscus_auftrag_id:'Hibiscus-Auftragskennung',matched_tx_id:'Zuordnete Umsatzkennung',created_by:'Erstellerkennung',created_by_name:'Erstellt durch',created_at:'Erstellt am',approved_by:'Freigabekennung',approved_by_name:'Freigegeben durch',approved_at:'Freigegeben am',submitted_at:'Eingereicht am',updated_at:'Geändert am',intervall:'Intervall',ausfuehrungstag:'Ausführungstag',start_date:'Serienbeginn',end_date:'Serienende',next_due:'Damals nächste Fälligkeit',aktiv:'Damals aktiv (1 = ja)',notiz:'Notiz'};

export type OfficeBankHistoryRow={
 iban:string;source:'bank_accounts_discovered'|'bank_transactions'|'bank_payment_orders'|'bank_recurring_payments';
 id:string;day:string|null;name:string|null;purpose:string|null;amount:string|null;
 counting:string|null;reference:string|null;match:string|null;currency:string|null;
};
export type OfficeBankHistory={items:OfficeBankHistoryRow[];next:string|null};
