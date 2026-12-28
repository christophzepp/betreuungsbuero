-- Disposable AP-03 database only. Never apply to a v0.7 database.
CREATE TABLE poc_cases (
  id uuid PRIMARY KEY,
  title text NOT NULL,
  data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object'
    AND data ? 'healthInfo' AND jsonb_typeof(data->'healthInfo') = 'object'
    AND data->'healthInfo' ? 'notes' AND jsonb_typeof(data #> '{healthInfo,notes}') = 'string'),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0)
);
CREATE TABLE poc_access (
  actor text NOT NULL,
  case_id uuid NOT NULL REFERENCES poc_cases(id),
  can_write boolean NOT NULL,
  PRIMARY KEY (actor, case_id)
);
CREATE TABLE poc_receipts (
  actor text NOT NULL,
  mutation_id uuid NOT NULL,
  case_id uuid NOT NULL REFERENCES poc_cases(id),
  fingerprint text NOT NULL,
  receipt jsonb NOT NULL,
  operation text NOT NULL,
  PRIMARY KEY (actor, mutation_id)
);
CREATE TABLE poc_audit (
  actor text NOT NULL,
  mutation_id uuid NOT NULL,
  case_id uuid NOT NULL,
  revision integer NOT NULL,
  PRIMARY KEY (actor, mutation_id),
  FOREIGN KEY (actor, mutation_id) REFERENCES poc_receipts(actor, mutation_id)
);
CREATE TABLE poc_outbox (
  actor text NOT NULL,
  mutation_id uuid NOT NULL,
  event_type text NOT NULL,
  payload jsonb NOT NULL,
  PRIMARY KEY (actor, mutation_id),
  FOREIGN KEY (actor, mutation_id) REFERENCES poc_receipts(actor, mutation_id)
);
CREATE TABLE poc_documentation (
  case_id uuid NOT NULL REFERENCES poc_cases(id),
  id uuid NOT NULL,
  data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object'),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  PRIMARY KEY (case_id, id)
);
CREATE TABLE poc_report_exports (
  id uuid PRIMARY KEY,
  case_id uuid NOT NULL REFERENCES poc_cases(id),
  fingerprint text NOT NULL,
  snapshot jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','ready','failed')),
  manifest jsonb,
  failure text,
  recipe text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  attempts integer NOT NULL DEFAULT 0,
  lease_token uuid,
  lease_until timestamptz
);
CREATE INDEX poc_report_pending ON poc_report_exports(created_at) WHERE status='pending';
