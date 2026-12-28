CREATE FUNCTION public.poc_identity_project(rid text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u public.poc_identity_users;enabled boolean;
BEGIN
 SELECT * INTO u FROM public.poc_identity_users WHERE id=rid;IF NOT FOUND THEN RAISE EXCEPTION 'User missing' USING ERRCODE='P0404';END IF;enabled=u.active AND u.online_allowed;
 DELETE FROM public.poc_case_managers WHERE actor=rid;
 IF enabled AND public.poc_identity_can(rid,'caseManagement') THEN INSERT INTO public.poc_case_managers VALUES(rid) ON CONFLICT DO NOTHING;END IF;
 INSERT INTO public.poc_office_grants(actor,display_name,enabled,finance_view,finance_write,invoice_view,invoice_write,mileage_approve,qualification_all,manage,person_names)
 VALUES(rid,u.display_name,enabled,public.poc_identity_can(rid,'viewFinance'),public.poc_identity_can(rid,'editFinance'),public.poc_identity_can(rid,'viewFinance'),public.poc_identity_can(rid,'editFinance'),public.poc_identity_can(rid,'approveMileage'),public.poc_identity_can(rid,'viewAllQualifications'),enabled AND u.administrator,public.poc_identity_can(rid,'financePersonNames'))
 ON CONFLICT(actor) DO UPDATE SET display_name=excluded.display_name,enabled=excluded.enabled,finance_view=excluded.finance_view,finance_write=excluded.finance_write,invoice_view=excluded.invoice_view,invoice_write=excluded.invoice_write,mileage_approve=excluded.mileage_approve,qualification_all=excluded.qualification_all,manage=excluded.manage,person_names=excluded.person_names;
 INSERT INTO public.poc_schedule_grants(actor,can_view,can_write,can_manage) VALUES(rid,enabled,public.poc_identity_can(rid,'editCases'),public.poc_identity_can(rid,'manageCalendarConnections')) ON CONFLICT(actor) DO UPDATE SET can_view=excluded.can_view,can_write=excluded.can_write,can_manage=excluded.can_manage;
 INSERT INTO public.poc_comm_grants(actor,can_view,can_write,can_manage) VALUES(rid,enabled,public.poc_identity_can(rid,'editCases'),public.poc_identity_can(rid,'manageMailSettings')) ON CONFLICT(actor) DO UPDATE SET can_view=excluded.can_view,can_write=excluded.can_write,can_manage=excluded.can_manage;
 INSERT INTO public.poc_file_grants(actor,can_view,can_write) VALUES(rid,public.poc_identity_can(rid,'viewDocuments'),public.poc_identity_can(rid,'editDocuments')) ON CONFLICT(actor) DO UPDATE SET can_view=excluded.can_view,can_write=excluded.can_write;
 INSERT INTO public.poc_bank_grants(actor,can_view,can_manage) VALUES(rid,public.poc_identity_can(rid,'viewBankData'),public.poc_identity_can(rid,'manageBankConnections')) ON CONFLICT(actor) DO UPDATE SET can_view=excluded.can_view,can_manage=excluded.can_manage;
 INSERT INTO public.poc_bank_payment_grants(actor,can_pay) VALUES(rid,public.poc_identity_can(rid,'initiatePayments')) ON CONFLICT(actor) DO UPDATE SET can_pay=excluded.can_pay;
END $$;
REVOKE EXECUTE ON FUNCTION public.poc_identity_project(text) FROM PUBLIC;
