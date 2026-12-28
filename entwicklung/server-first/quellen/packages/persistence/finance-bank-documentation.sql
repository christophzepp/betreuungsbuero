-- Only explicit case events produce notes. The documentation audience can
-- be wider than the banking audience, so transaction details stay in Finance.
CREATE OR REPLACE FUNCTION public.poc_bank_case_documentation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE who text; mid uuid; source_key text; day text; title text; description text;
BEGIN
 IF TG_TABLE_NAME='poc_bank_orders' THEN
  who=NEW.submitted_by; mid=NEW.claim_token; source_key='care:transfer:'||NEW.id;
  day=to_char(clock_timestamp() AT TIME ZONE 'Europe/Berlin','YYYY-MM-DD');
  title=CASE WHEN jsonb_array_length(NEW.payments)=1 THEN 'Überweisung eingereicht' ELSE 'Sammelauftrag eingereicht' END;
  description='Die Bank hat den Auftrag angenommen. Der Nachweis der Buchung steht bei Einreichung noch aus.';
 ELSIF TG_OP='INSERT' THEN
  who=NEW.actor; mid=NEW.mutation_id; source_key='care:bank-payment:'||NEW.payment_id;
  SELECT data->>'bookingDate' INTO STRICT day FROM public.poc_bank_transactions
    WHERE provider_key=NEW.provider_key AND source_id=NEW.source_id;
  title='Gebuchte Zahlung einer Schuld zugeordnet';
  description='Der zugeordnete Betrag ist in der Restschuld berücksichtigt. Der Zahlungstag entspricht dem Buchungstag.';
 ELSE
  who=NEW.archived_by; mid=NEW.archive_mutation; source_key='care:bank-payment:'||NEW.payment_id;
 END IF;
 -- Revocation while a bank request is in flight must not prevent the bank
 -- acknowledgment from being recorded. Never grant documentation access here.
 IF NOT EXISTS(SELECT 1 FROM public.poc_access a JOIN public.poc_bank_grants g ON g.actor=a.actor AND g.can_view AND g.can_manage
    WHERE a.actor=who AND a.case_id=NEW.case_id AND a.can_write AND public.poc_catalog_case(NEW.case_id)
     AND public.poc_case_capability(who,'viewCases') AND public.poc_case_capability(who,'menuDocumentation')
     AND public.poc_case_capability(who,'viewBankData') AND public.poc_case_capability(who,'editFinance')) THEN RETURN NEW; END IF;
 IF title IS NULL THEN
  PERFORM public.poc_care_retire_mirror(who,NEW.case_id,source_key,mid);
 ELSE
  PERFORM public.poc_care_mirror(who,NEW.case_id,source_key,NULL,gen_random_uuid(),
   jsonb_build_object('actor',who,'source','care','type','Finanzen, Vermögen & Schulden',
    'date',day,'occurredAt',day,'year',left(day,4),'contactType','','detail',title,'freeDetail',description),mid);
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.poc_bank_case_documentation() FROM PUBLIC;
CREATE OR REPLACE TRIGGER poc_bank_order_documentation AFTER UPDATE OF state ON public.poc_bank_orders
 FOR EACH ROW WHEN (OLD.state='unknown' AND NEW.state='submitted') EXECUTE FUNCTION public.poc_bank_case_documentation();
CREATE OR REPLACE TRIGGER poc_bank_payment_documentation AFTER INSERT ON public.poc_bank_debt_allocations
 FOR EACH ROW EXECUTE FUNCTION public.poc_bank_case_documentation();
CREATE OR REPLACE TRIGGER poc_bank_reversal_documentation AFTER UPDATE OF archived_at ON public.poc_bank_debt_allocations
 FOR EACH ROW WHEN (OLD.archived_at IS NULL AND NEW.archived_at IS NOT NULL) EXECUTE FUNCTION public.poc_bank_case_documentation();
