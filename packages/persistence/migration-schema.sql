-- Isolated AP-10 target only. No down migration or replacement of a populated target.
CREATE TABLE sf_migration_run (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  source_identity text NOT NULL, policy_identity text NOT NULL,
  state text NOT NULL CHECK(state IN ('importing','verifying','verified','blocked','failed')),
  production_approved boolean NOT NULL DEFAULT false CHECK(NOT production_approved)
);
CREATE TABLE sf_source_tables (
  ordinal integer PRIMARY KEY CHECK(ordinal>=0), name text COLLATE "C" NOT NULL UNIQUE, definition jsonb NOT NULL
);
CREATE TABLE sf_source_objects(ordinal integer PRIMARY KEY,definition jsonb NOT NULL);
CREATE TABLE sf_source_rows (
  table_name text COLLATE "C" NOT NULL REFERENCES sf_source_tables(name), ordinal bigint NOT NULL CHECK(ordinal>=0),
  cells jsonb NOT NULL CHECK(jsonb_typeof(cells)='array'), PRIMARY KEY(table_name,ordinal)
);
CREATE TABLE sf_migration_issues (
  ordinal bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  location jsonb NOT NULL, code text NOT NULL CHECK(code ~ '^[A-Z0-9_]+$')
);
CREATE TABLE sf_cases (
  id text COLLATE "C" PRIMARY KEY, source_table text COLLATE "C" NOT NULL, source_row bigint NOT NULL,
  raw_json text NOT NULL, data jsonb NOT NULL, revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),
  FOREIGN KEY(source_table,source_row) REFERENCES sf_source_rows(table_name,ordinal)
);
CREATE TABLE sf_document_references (
  ordinal integer PRIMARY KEY, reference jsonb NOT NULL, object_sha256 text,
  state text NOT NULL CHECK(state IN ('retained','blocked'))
);
CREATE INDEX sf_document_reference_id ON sf_document_references((reference->>'table'),(reference->>'id'));
REVOKE ALL ON sf_migration_run,sf_source_tables,sf_source_objects,sf_source_rows,sf_migration_issues,sf_cases,sf_document_references FROM PUBLIC;
