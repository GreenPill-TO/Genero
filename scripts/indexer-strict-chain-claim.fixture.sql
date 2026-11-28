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
  IF has_function_privilege('authenticated', 'indexer.recover_owned_touch_run_v1(text,uuid,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated must not recover owned runs';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.indexer_touch_request_status_v1(bigint)', 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated must be able to read its exact minimal touch status';
  END IF;
END;
$$;

INSERT INTO indexer.touch_requests
  (scope_key, city_slug, chain_id, source, status, requested_at, claimed_at, updated_at)
VALUES
  ('tcoin:42220', 'tcoin', 42220, 'fixture-mainnet', 'running', now() - interval '30 minutes', now() - interval '30 minutes', now() - interval '30 minutes'),
  ('other:11142220', 'other', 11142220, 'fixture-other-scope', 'queued', now() - interval '25 minutes', NULL, now() - interval '25 minutes'),
  ('wrongcity:11142220', 'tcoin', 11142220, 'fixture-mismatched-city', 'queued', now() - interval '25 minutes', NULL, now() - interval '25 minutes'),
  ('tcoin:11142220', 'tcoin', 11142220, 'fixture-stale', 'running', now() - interval '20 minutes', now() - interval '20 minutes', now() - interval '20 minutes');

CREATE TEMP TABLE strict_claim_result (value jsonb);
GRANT INSERT, SELECT ON strict_claim_result TO service_role;

SET LOCAL ROLE service_role;
INSERT INTO strict_claim_result
SELECT indexer.claim_touch_request_for_chain_v1('tcoin:11142220', 11142220);
RESET ROLE;

SET LOCAL ROLE authenticated;
DO $$
BEGIN
  BEGIN
    PERFORM indexer.claim_touch_request_for_chain_v1('tcoin:11142220', 11142220);
    RAISE EXCEPTION 'authenticated strict claim unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$$;

RESET ROLE;

SET LOCAL ROLE anon;
DO $$
BEGIN
  BEGIN
    PERFORM indexer.claim_touch_request_for_chain_v1('tcoin:11142220', 11142220);
    RAISE EXCEPTION 'anon strict claim unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$$;
RESET ROLE;

DO $$
DECLARE
  claimed jsonb;
  attempt_a uuid;
  attempt_b uuid;
  request_id bigint;
BEGIN
  SELECT value INTO claimed FROM strict_claim_result;
  attempt_a := (claimed->>'runAttemptId')::uuid;
  request_id := (claimed->>'requestId')::bigint;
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
    WHERE (source = 'fixture-mainnet' AND status <> 'running')
       OR (source IN ('fixture-other-scope', 'fixture-mismatched-city') AND status <> 'queued')
  ) THEN
    RAISE EXCEPTION 'mixed-chain, mixed-scope, or mismatched-city row was mutated';
  END IF;

  IF NOT ((indexer.start_owned_touch_run_v1('tcoin:11142220', 'tcoin', 11142220, attempt_a, 1))->>'started')::boolean THEN
    RAISE EXCEPTION 'owned run did not start';
  END IF;
  IF indexer.recover_owned_touch_run_v1('tcoin:11142220', '00000000-0000-0000-0000-000000000099', 'wrong owner') THEN
    RAISE EXCEPTION 'wrong owner recovered active run';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM indexer.run_control WHERE scope_key = 'tcoin:11142220' AND active_attempt_id = attempt_a AND last_status = 'running') THEN
    RAISE EXCEPTION 'wrong-owner recovery stomped active run';
  END IF;
  UPDATE indexer.touch_requests SET claimed_at = now() - interval '20 minutes', updated_at = now() - interval '20 minutes'
  WHERE id = request_id;
  claimed := indexer.claim_touch_request_for_chain_v1('tcoin:11142220', 11142220);
  attempt_b := (claimed->>'runAttemptId')::uuid;
  IF attempt_b = attempt_a THEN RAISE EXCEPTION 'stale reclaim did not rotate ownership'; END IF;
  IF NOT ((indexer.start_owned_touch_run_v1(
    'tcoin:11142220', 'tcoin', 11142220, attempt_b, 1
  ))->>'started')::boolean THEN
    RAISE EXCEPTION 'reclaimed attempt did not start';
  END IF;
  IF indexer.finish_owned_touch_request_v1('tcoin:11142220', request_id, attempt_a, 'completed', 'success', NULL, 1)
     OR indexer.recover_owned_touch_run_v1('tcoin:11142220', attempt_a, 'late timeout') THEN
    RAISE EXCEPTION 'late attempt A changed reclaimed attempt B';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM indexer.run_control WHERE scope_key = 'tcoin:11142220' AND active_attempt_id = attempt_b AND last_status = 'running')
     OR NOT EXISTS (SELECT 1 FROM indexer.touch_requests WHERE id = request_id AND run_attempt_id = attempt_b AND status = 'running') THEN
    RAISE EXCEPTION 'late attempt A stomped attempt B state';
  END IF;
  IF NOT indexer.finish_owned_touch_request_v1('tcoin:11142220', request_id, attempt_b, 'completed', 'success', NULL, 1) THEN
    RAISE EXCEPTION 'exact attempt B could not finish';
  END IF;
END;
$$;

UPDATE indexer.touch_requests
SET requested_by = '00000000-0000-0000-0000-000000000123'::uuid
WHERE source = 'fixture-stale';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '00000000-0000-0000-0000-000000000123';
DO $$
DECLARE status_value jsonb;
BEGIN
  SELECT public.indexer_touch_request_status_v1(id) INTO status_value
  FROM indexer.touch_requests WHERE source = 'fixture-stale';
  IF status_value IS NULL
     OR (SELECT array_agg(key ORDER BY key) FROM jsonb_object_keys(status_value) key)
        <> ARRAY['chainId','completedAt','requestId','runStatus','scopeKey','status'] THEN
    RAISE EXCEPTION 'authenticated exact status was absent or exposed a non-minimal projection: %', status_value;
  END IF;
  IF public.indexer_touch_request_status_v1((SELECT id FROM indexer.touch_requests WHERE source = 'fixture-mainnet')) IS NOT NULL THEN
    RAISE EXCEPTION 'authenticated exact status exposed an out-of-chain row';
  END IF;
END;
$$;
RESET ROLE;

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
