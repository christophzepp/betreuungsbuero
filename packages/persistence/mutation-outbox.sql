-- AP-08 additive upgrade of the isolated modular schema; not a v0.7/office migration.
-- Existing receipts and payloads remain byte-for-byte equivalent JSON values. No TTL cleanup.
BEGIN;
ALTER TABLE poc_receipts
  ADD COLUMN created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ADD CONSTRAINT receipt_fingerprint CHECK (fingerprint ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT receipt_identity CHECK ((receipt->>'status' = 'committed' AND receipt->>'caseId' = case_id::text AND receipt->>'mutationId' = mutation_id::text) IS TRUE);
ALTER TABLE poc_outbox
  ADD COLUMN job_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  ADD COLUMN state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','running','completed','failed')),
  ADD COLUMN attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  ADD COLUMN available_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ADD COLUMN lease_token uuid,
  ADD COLUMN lease_until timestamptz,
  ADD COLUMN completed_at timestamptz,
  ADD COLUMN failure text CHECK (failure ~ '^[A-Z_]{1,64}$'),
  ADD CONSTRAINT outbox_lease CHECK ((state='running' AND lease_token IS NOT NULL AND lease_until IS NOT NULL)
    OR (state<>'running' AND lease_token IS NULL AND lease_until IS NULL)),
  ADD CONSTRAINT outbox_completion CHECK ((state='completed') = (completed_at IS NOT NULL));
CREATE INDEX poc_outbox_ready ON poc_outbox(available_at,job_id) WHERE state IN ('pending','running');
COMMIT;
