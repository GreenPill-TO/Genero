-- Local-only regression fixture. Run after migrations against an isolated local database.
-- Every mutation is rolled back; this is not a hosted acceptance script.
BEGIN;

DO $$
BEGIN
  IF NOT has_function_privilege('service_role', 'indexer.claim_touch_request_for_chain_v1(text,bigint)', 'EXECUTE') THEN
    RAISE EXCEPTION 'service_role must be able to execute the strict claim';
  END IF;
  IF has_function_privilege('authenticated', 'indexer.claim_touch_request_for_chain_v1(text,bigint)', 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated must not execute the strict claim';
  END IF;
END;
$$;

INSERT INTO indexer.touch_requests
  (scope_key, city_slug, chain_id, source, status, requested_at, claimed_at, updated_at)
VALUES
  ('tcoin:42220', 'tcoin', 42220, 'fixture-mainnet', 'queued', now() - interval '30 minutes', NULL, now() - interval '30 minutes'),
  ('other:11142220', 'other', 11142220, 'fixture-other-scope', 'queued', now() - interval '25 minutes', NULL, now() - interval '25 minutes'),
  ('tcoin:11142220', 'tcoin', 11142220, 'fixture-stale', 'running', now() - interval '20 minutes', now() - interval '20 minutes', now() - interval '20 minutes');

CREATE TEMP TABLE strict_claim_result AS
SELECT indexer.claim_touch_request_for_chain_v1('tcoin:11142220', 11142220) AS value;

DO $$
DECLARE claimed jsonb;
BEGIN
  SELECT value INTO claimed FROM strict_claim_result;
  IF claimed->>'scopeKey' <> 'tcoin:11142220' OR (claimed->>'chainId')::bigint <> 11142220 THEN
    RAISE EXCEPTION 'strict claim selected an unexpected row: %', claimed;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM indexer.touch_requests
    WHERE source = 'fixture-stale' AND status = 'running' AND attempt_count = 1
  ) THEN
    RAISE EXCEPTION 'stale in-boundary request was not reclaimed and claimed';
  END IF;
  IF EXISTS (
    SELECT 1 FROM indexer.touch_requests
    WHERE source IN ('fixture-mainnet', 'fixture-other-scope') AND status <> 'queued'
  ) THEN
    RAISE EXCEPTION 'mixed-chain or mixed-scope row was mutated';
  END IF;
END;
$$;

DO $$
BEGIN
  BEGIN
    PERFORM indexer.claim_touch_request_for_chain_v1('tcoin:42220', 42220);
    RAISE EXCEPTION 'mainnet strict claim unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'mainnet strict claim unexpectedly succeeded' THEN RAISE; END IF;
  END;
END;
$$;

ROLLBACK;
