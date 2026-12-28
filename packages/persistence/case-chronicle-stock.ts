// Historical values are projected in PostgreSQL; whole case blobs never leave this query.
// Missing/invalid dates stay undated, rather than acquiring a fabricated migration timestamp.
export const chronicleStockSql=`
 UNION ALL SELECT x.id,
 CASE WHEN left(x.day,10) ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND pg_input_is_valid(left(x.day,10),'date') THEN left(x.day,10)
 WHEN left(x.day,10) ~ '^[0-9]{2}\\.[0-9]{2}\\.[0-9]{4}$' AND pg_input_is_valid(substr(x.day,7,4)||'-'||substr(x.day,4,2)||'-'||substr(x.day,1,2),'date') THEN substr(x.day,7,4)||'-'||substr(x.day,4,2)||'-'||substr(x.day,1,2)
 ELSE '' END AS at,x.actor,x.kind,x.action,x.title,x.href
 FROM (
 SELECT 'stock-care:'||f.section||':'||v.n AS id,coalesce(v.data->>'date',v.data->>'entryDate',v.data->>'since',v.data->>'from',v.data->>'assessedAt',v.data->>'targetDate',v.data->>'createdAt','') AS day,
 '' AS actor,'care' AS kind,'Bestandsangabe: '||f.section AS action,left(coalesce(nullif(v.data->>'title',''),nullif(v.data->>'name',''),nullif(v.data->>'description',''),nullif(v.data->>'text',''),nullif(v.data->>'matter',''),nullif(v.data->>'type',''),f.section),240) AS title,
 '/faelle/'||c.id||'/betreuung/'||f.section||'?entry='||(v.n-1)||'@'||c.revision AS href
 FROM poc_cases c JOIN poc_access a ON a.case_id=c.id AND a.actor=$1 CROSS JOIN poc_care_fields f
 CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN f.is_list AND jsonb_typeof(public.poc_care_collection(c.data,f.section))='array' THEN public.poc_care_collection(c.data,f.section) ELSE '[]'::jsonb END) WITH ORDINALITY v(data,n)
 WHERE c.id=$2 AND f.section NOT IN ('documentation','linked-tasks','linked-deadlines','linked-calendar','custom-provisions') AND f.is_list AND public.poc_identity_care_allowed($1,f.section,false)
 AND jsonb_typeof(v.data)='object' AND coalesce(v.data->>'visibility','')<>'private' AND coalesce(v.data->>'private','false')<>'true'
 UNION ALL SELECT 'stock-documentation:'||d.id,coalesce(d.data->>'date',d.data->>'occurredAt',''),'', 'documentation','Bestandsangabe',left(coalesce(nullif(d.data->>'detail',''),nullif(d.data->>'type',''),'Dokumentation'),240),'/faelle/'||d.case_id||'/dokumentation/'||d.id
 FROM poc_documentation d JOIN poc_access a ON a.case_id=d.case_id AND a.actor=$1 WHERE d.case_id=$2 AND d.care_removed_at IS NULL AND public.poc_identity_care_allowed($1,'documentation',false)
 UNION ALL SELECT 'legacy-history:'||v.n,coalesce(v.data->>'date',v.data->>'createdAt',v.data->>'when',''),left(coalesce(v.data->>'actor',''),100),'history','Ursprünglicher Verlauf',
 left(coalesce(nullif(v.data->>'title',''),nullif(v.data->>'action',''),nullif(v.data->>'label',''),nullif(v.data->>'detail',''),'Historischer Vorgang'),240),'/faelle/'||c.id||'/chronik/history/'||(v.n-1)||'/'||c.revision
 FROM poc_cases c JOIN poc_access a ON a.case_id=c.id AND a.actor=$1 CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(c.data->'history')='array' THEN c.data->'history' ELSE '[]'::jsonb END) WITH ORDINALITY v(data,n)
 WHERE c.id=$2 AND jsonb_typeof(v.data)='object' AND coalesce(v.data->>'visibility','')<>'private' AND coalesce(v.data->>'private','false')<>'true'
 AND public.poc_case_capability($1,'viewDocuments') AND public.poc_case_capability($1,'viewFinance') AND public.poc_case_capability($1,'viewBankData')
 AND NOT EXISTS(SELECT 1 FROM poc_care_fields s WHERE NOT public.poc_identity_care_allowed($1,s.section,false))
 UNION ALL SELECT 'stock-finance:'||f.section||':'||v.n,coalesce(v.data->>'date',v.data->>'erfasstAm',v.data->>'forderungsbeginn',v.data->>'balanceDate',v.data->>'createdAt',CASE WHEN f.section IN('assets-begin','debts-begin') THEN c.data#>>'{care,startDate}' WHEN f.section IN('assets-end','debts-end') THEN c.data#>>'{care,endDate}' END,''),
 '','finance','Bestandsangabe: '||f.section,left(coalesce(nullif(v.data->>'purpose',''),nullif(v.data->>'glaeubiger',''),nullif(v.data->>'details',''),nullif(v.data->>'institution',''),f.section),240),'/faelle/'||c.id||'/finanzen/'||f.section||'?entry='||(v.n-1)||'@'||c.revision
 FROM poc_cases c JOIN poc_access a ON a.case_id=c.id AND a.actor=$1 CROSS JOIN poc_finance_fields f
 CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN cardinality(f.path)>0 AND jsonb_typeof(c.data#>f.path)='array' THEN c.data#>f.path ELSE '[]'::jsonb END) WITH ORDINALITY v(data,n)
 WHERE c.id=$2 AND public.poc_case_capability($1,'viewFinance') AND (f.section<>'accounts' OR public.poc_case_capability($1,'viewBankData') AND EXISTS(SELECT 1 FROM poc_bank_grants b WHERE b.actor=$1 AND b.can_view))
 AND jsonb_typeof(v.data)='object' AND coalesce(v.data->>'visibility','')<>'private' AND coalesce(v.data->>'private','false')<>'true'
 UNION ALL SELECT 'legacy-export:'||v.n,coalesce(nullif(v.data->>'sentAt',''),v.data->>'createdAt',''),left(coalesce(v.data->>'actor',''),100),'document','Ursprünglicher Export: '||coalesce(v.data->>'status','ungeklärt'),
 left(coalesce(nullif(v.data->>'documentTitle',''),nullif(v.data->>'title',''),nullif(v.data->>'filename',''),'Dokument'),240),'/faelle/'||c.id||'/chronik/exportHistory/'||(v.n-1)||'/'||c.revision
 FROM poc_cases c JOIN poc_access a ON a.case_id=c.id AND a.actor=$1 CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(c.data->'exportHistory')='array' THEN c.data->'exportHistory' ELSE '[]'::jsonb END) WITH ORDINALITY v(data,n)
 WHERE c.id=$2 AND jsonb_typeof(v.data)='object' AND coalesce(v.data->>'visibility','')<>'private' AND coalesce(v.data->>'private','false')<>'true'
 AND public.poc_case_capability($1,'viewDocuments') AND public.poc_case_capability($1,'menuCaseFileSendHistory')
 ) x
`;
