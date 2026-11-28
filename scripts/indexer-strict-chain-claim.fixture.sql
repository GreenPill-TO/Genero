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
  attempt_id uuid;
BEGIN
  SELECT value INTO claimed FROM strict_claim_result;
  attempt_id := (claimed->>'runAttemptId')::uuid;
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

  IF NOT ((indexer.start_owned_touch_run_v1('tcoin:11142220', 'tcoin', 11142220, attempt_id, 1))->>'started')::boolean THEN
    RAISE EXCEPTION 'owned run did not start';
  END IF;
  IF indexer.recover_owned_touch_run_v1('tcoin:11142220', '00000000-0000-0000-0000-000000000099', 'wrong owner') THEN
    RAISE EXCEPTION 'wrong owner recovered active run';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM indexer.run_control WHERE scope_key = 'tcoin:11142220' AND active_attempt_id = attempt_id AND last_status = 'running') THEN
    RAISE EXCEPTION 'wrong-owner recovery stomped active run';
  END IF;
  IF NOT indexer.recover_owned_touch_run_v1('tcoin:11142220', attempt_id, 'fixture timeout after child exit') THEN
    RAISE EXCEPTION 'exact owner did not recover timed-out run';
  END IF;
  PERFORM indexer.complete_touch_request_v1((claimed->>'requestId')::bigint, 'failed', 'error', 'fixture timeout');

  INSERT INTO indexer.touch_requests (scope_key, city_slug, chain_id, source, status)
  VALUES ('tcoin:11142220', 'tcoin', 11142220, 'fixture-retry', 'queued');
  claimed := indexer.claim_touch_request_for_chain_v1('tcoin:11142220', 11142220);
  IF claimed->>'source' <> 'fixture-retry' THEN
    RAISE EXCEPTION 'later deliberate retry was not claimable: %', claimed;
  END IF;
  IF NOT ((indexer.start_owned_touch_run_v1(
    'tcoin:11142220', 'tcoin', 11142220, (claimed->>'runAttemptId')::uuid, 1
  ))->>'started')::boolean THEN
    RAISE EXCEPTION 'later deliberate retry could not start after owned timeout recovery';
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
