CREATE FUNCTION public.poc_office_month_boundary(d date,n integer) RETURNS date LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT CASE WHEN extract(day FROM d)>extract(day FROM ((date_trunc('month',d)+make_interval(months=>n+1))::date-1)) THEN (date_trunc('month',d)+make_interval(months=>n+1))::date ELSE (date_trunc('month',d)+make_interval(months=>n))::date+extract(day FROM d)::integer-1 END;
$$;
CREATE FUNCTION public.poc_office_factor(a date,b date) RETURNS numeric LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
DECLARE full_months integer=0;
BEGIN WHILE full_months<600 AND public.poc_office_month_boundary(a,full_months+1)<=b+1 LOOP full_months=full_months+1;END LOOP;RETURN full_months*30+greatest(0,b+1-public.poc_office_month_boundary(a,full_months));END $$;
CREATE FUNCTION public.poc_office_remuneration(c jsonb) RETURNS numeric LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
DECLARE rates jsonb='{"1|NM|S|EARLY":233,"1|NM|S|LATE":115,"1|NM|A|EARLY":325,"1|NM|A|LATE":192,"1|M|S|EARLY":208,"1|M|S|LATE":98,"1|M|A|EARLY":247,"1|M|A|LATE":144,"2|NM|S|EARLY":305,"2|NM|S|LATE":155,"2|NM|A|EARLY":427,"2|NM|A|LATE":250,"2|M|S|EARLY":275,"2|M|S|LATE":130,"2|M|A|EARLY":324,"2|M|A|LATE":190}';r jsonb;a date;b date;late date;rate numeric;key text;total numeric=0;
BEGIN
 IF jsonb_typeof(c)<>'object' OR EXISTS(SELECT 1 FROM jsonb_each(c-'rows'-'confirmedForPeriod') WHERE jsonb_typeof(value)<>'string') OR NOT c ?& ARRAY['rule','confirmedForPeriod','careStart','stage','rows'] OR (SELECT count(*) FROM jsonb_object_keys(c))<>5 OR c->>'rule'<>'legacy-v0.7-remuneration-615f4436' OR c->'confirmedForPeriod' IS DISTINCT FROM 'true'::jsonb OR c->>'stage' NOT IN('1','2') OR jsonb_typeof(c->'rows')<>'array' OR jsonb_array_length(c->'rows') NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Invalid remuneration rule' USING ERRCODE='P0422';END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(c->'rows') WITH ORDINALITY a(v,n) JOIN jsonb_array_elements(c->'rows') WITH ORDINALITY b(v,n) ON a.n<b.n WHERE a.v->>'from'<=b.v->>'through' AND b.v->>'from'<=a.v->>'through') THEN RAISE EXCEPTION 'Overlapping remuneration' USING ERRCODE='P0422';END IF;
 FOR r IN SELECT value FROM jsonb_array_elements(c->'rows') LOOP
  IF jsonb_typeof(r)<>'object' OR EXISTS(SELECT 1 FROM jsonb_each(r) WHERE jsonb_typeof(value)<>'string') OR NOT r ?& ARRAY['from','through','asset','housing','duration'] OR (SELECT count(*) FROM jsonb_object_keys(r))<>5 OR r->>'asset' NOT IN('M','NM') OR r->>'housing' NOT IN('A','S') OR r->>'duration' NOT IN('AUTO','EARLY','LATE') OR (r->>'from')::date::text<>r->>'from' OR (r->>'through')::date::text<>r->>'through' THEN RAISE EXCEPTION 'Invalid remuneration period' USING ERRCODE='P0422';END IF;
  a=(r->>'from')::date;b=(r->>'through')::date;IF b<a OR b-a>18300 THEN RAISE EXCEPTION 'Invalid period length' USING ERRCODE='P0422';END IF;key=(c->>'stage')||'|'||(r->>'asset')||'|'||(r->>'housing')||'|';
  IF r->>'duration'='AUTO' THEN
   IF coalesce(c->>'careStart','')='' THEN RAISE EXCEPTION 'Care start required' USING ERRCODE='P0422';END IF;late=public.poc_office_month_boundary((c->>'careStart')::date,12);
   IF b<late THEN rate=(rates->>(key||'EARLY'))::numeric;ELSIF a>=late THEN rate=(rates->>(key||'LATE'))::numeric;ELSE total=total+round(public.poc_office_factor(a,late-1)*(rates->>(key||'EARLY'))::numeric/30,2)+round(public.poc_office_factor(late,b)*(rates->>(key||'LATE'))::numeric/30,2);CONTINUE;END IF;
  ELSE rate=(rates->>(key||(r->>'duration')))::numeric;END IF;
  total=total+round(public.poc_office_factor(a,b)*rate/30,2);
 END LOOP;RETURN total;
END $$;
REVOKE ALL ON FUNCTION public.poc_office_month_boundary(date,integer),public.poc_office_factor(date,date),public.poc_office_remuneration(jsonb) FROM PUBLIC;
