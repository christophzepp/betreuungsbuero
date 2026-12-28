-- Legacy civil-date spellings are read without modifying the source values.
CREATE FUNCTION public.poc_care_day(value text) RETURNS date LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
DECLARE day text; result date;
BEGIN
 IF value ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN day=value;
 ELSIF value ~ '^[0-9]{2}\.[0-9]{2}\.[0-9]{4}$' THEN day=substring(value,7,4)||'-'||substring(value,4,2)||'-'||substring(value,1,2);
 ELSIF value ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' THEN day=substring(value,1,10);
 ELSE RETURN NULL; END IF;
 result=day::date;IF to_char(result,'YYYY-MM-DD')<>day THEN RETURN NULL; END IF;
 RETURN result;
EXCEPTION WHEN OTHERS THEN RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.poc_care_day(text) FROM PUBLIC;
