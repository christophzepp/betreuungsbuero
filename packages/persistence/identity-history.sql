-- Deliberately projected history only: no passwords, device tokens, sessions, policies or unrelated accounts.
CREATE FUNCTION public.poc_identity_field_history(who text,rid text,before_revision integer) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT public.poc_identity_can(who,'administrator') THEN RAISE EXCEPTION 'Administrative history denied' USING ERRCODE='P0403';END IF;
 IF before_revision IS NULL OR before_revision<0 THEN RAISE EXCEPTION 'Invalid history continuation' USING ERRCODE='P0422';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.poc_identity_users WHERE id=rid) THEN RAISE EXCEPTION 'History account missing' USING ERRCODE='P0404';END IF;
 RETURN coalesce((SELECT jsonb_agg(x ORDER BY x.revision DESC) FROM (SELECT revision,actor,action,target,at,summary->'value' AS value FROM public.poc_identity_history WHERE target=rid AND action IN('user','selfProfile') AND (before_revision=0 OR revision<before_revision) ORDER BY revision DESC LIMIT 50) x),'[]');
END $$;
CREATE FUNCTION public.poc_settings_field_history(who text,selected_group text,before_revision integer) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE selected_kind text;
BEGIN
 IF NOT public.poc_identity_can(who,'login') OR NOT public.poc_identity_can(who,'viewAuditLog') THEN RAISE EXCEPTION 'Settings history denied' USING ERRCODE='P0403';END IF;
 IF before_revision IS NULL OR before_revision<0 OR selected_group IS NULL OR selected_group NOT IN('officeProfile','letterhead','theme','timeZone','logo') THEN RAISE EXCEPTION 'Invalid history selection' USING ERRCODE='P0422';END IF;
 IF NOT coalesce((SELECT value->'exportFields' ? selected_group FROM public.poc_settings WHERE scope='office' AND kind='policy'),false) THEN RAISE EXCEPTION 'Historical export not allowed' USING ERRCODE='P0403';END IF;
 selected_kind=CASE selected_group WHEN 'officeProfile' THEN 'profile' ELSE selected_group END;
 RETURN coalesce((SELECT jsonb_agg(x ORDER BY x.revision DESC) FROM (SELECT revision,actor,action,target,at,summary->'value' AS value FROM public.poc_identity_history WHERE action='settings' AND (target='office:'||selected_kind OR selected_kind='theme' AND target=who||':theme') AND (before_revision=0 OR revision<before_revision) ORDER BY revision DESC LIMIT 50) x),'[]');
END $$;
REVOKE ALL ON FUNCTION public.poc_identity_field_history(text,text,integer),public.poc_settings_field_history(text,text,integer) FROM PUBLIC;
