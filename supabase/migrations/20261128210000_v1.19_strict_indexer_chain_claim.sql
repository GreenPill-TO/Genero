-- v1.19: chain-and-scope isolated service-role claims for lazy Celo Sepolia wakes.
BEGIN;

ALTER TABLE indexer.touch_requests
  ADD COLUMN IF NOT EXISTS run_attempt_id uuid NULL;

ALTER TABLE indexer.run_control
  ADD COLUMN IF NOT EXISTS active_attempt_id uuid NULL;

CREATE OR REPLACE FUNCTION indexer.claim_touch_request_for_chain_v1(
  p_scope_key text,
  p_chain_id bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, indexer
AS $$
DECLARE
  normalized_scope_key text := NULLIF(lower(trim(p_scope_key)), '');
  claim_row indexer.touch_requests%ROWTYPE;
BEGIN
  IF normalized_scope_key IS NULL OR p_chain_id IS NULL OR p_chain_id <= 0 THEN
    RAISE EXCEPTION 'scope key and positive chain id are required';
  END IF;

  IF p_chain_id <> 11142220 THEN
    RAISE EXCEPTION 'strict touch claims are limited to Celo Sepolia 11142220';
  END IF;

  IF normalized_scope_key <> (split_part(normalized_scope_key, ':', 1) || ':' || p_chain_id::text) THEN
    RAISE EXCEPTION 'scope key does not match chain id';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(normalized_scope_key));
  PERFORM 1 FROM indexer.run_control WHERE scope_key = normalized_scope_key FOR UPDATE;

  WITH stale AS (
    SELECT tr.scope_key, tr.run_attempt_id
    FROM indexer.touch_requests tr
    WHERE tr.status = 'running'
      AND tr.scope_key = normalized_scope_key
      AND tr.chain_id = p_chain_id
      AND lower(tr.city_slug) = split_part(normalized_scope_key, ':', 1)
      AND COALESCE(tr.claimed_at, tr.updated_at, tr.requested_at) <= timezone('utc', now()) - interval '15 minutes'
  )
  UPDATE indexer.run_control rc
  SET last_status = 'error',
      last_error = 'recovered stale owned touch run before reclaim',
      active_attempt_id = NULL,
      next_eligible_start_at = timezone('utc', now()),
      updated_at = timezone('utc', now())
  FROM stale
  WHERE rc.scope_key = stale.scope_key
    AND rc.active_attempt_id = stale.run_attempt_id;

  UPDATE indexer.touch_requests tr
  SET status = 'queued', claimed_at = NULL, updated_at = timezone('utc', now()),
      last_error = 'reclaimed stale running touch request after worker timeout'
  WHERE tr.status = 'running'
    AND tr.scope_key = normalized_scope_key
    AND tr.chain_id = p_chain_id
    AND lower(tr.city_slug) = split_part(normalized_scope_key, ':', 1)
    AND COALESCE(tr.claimed_at, tr.updated_at, tr.requested_at) <= timezone('utc', now()) - interval '15 minutes';

  WITH candidate AS (
    SELECT tr.id
    FROM indexer.touch_requests tr
    WHERE tr.status = 'queued'
      AND tr.scope_key = normalized_scope_key
      AND tr.chain_id = p_chain_id
      AND lower(tr.city_slug) = split_part(normalized_scope_key, ':', 1)
    ORDER BY tr.requested_at ASC, tr.id ASC
    LIMIT 1
    FOR UPDATE SKIP LOCKED
  )
  UPDATE indexer.touch_requests tr
  SET status = 'running', claimed_at = timezone('utc', now()), updated_at = timezone('utc', now()),
      attempt_count = tr.attempt_count + 1, run_attempt_id = gen_random_uuid()
  FROM candidate
  WHERE tr.id = candidate.id
  RETURNING tr.* INTO claim_row;

  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'requestId', claim_row.id, 'scopeKey', claim_row.scope_key,
    'citySlug', claim_row.city_slug, 'chainId', claim_row.chain_id,
    'source', claim_row.source, 'requestedAt', claim_row.requested_at,
    'claimedAt', claim_row.claimed_at, 'attemptCount', claim_row.attempt_count,
    'runAttemptId', claim_row.run_attempt_id
  );
END;
$$;

COMMENT ON FUNCTION indexer.claim_touch_request_for_chain_v1(text, bigint) IS
  'Atomically reclaims and claims only one exact scope and chain. Used by strict on-demand workers.';
REVOKE ALL ON FUNCTION indexer.claim_touch_request_for_chain_v1(text, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION indexer.claim_touch_request_for_chain_v1(text, bigint) TO service_role;

CREATE OR REPLACE FUNCTION indexer.start_owned_touch_run_v1(
  p_scope_key text,
  p_city_slug text,
  p_chain_id bigint,
  p_attempt_id uuid,
  p_cooldown_seconds integer DEFAULT 300
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, indexer
AS $$
DECLARE
  now_utc timestamptz := timezone('utc', now());
  cooldown interval := make_interval(secs => GREATEST(p_cooldown_seconds, 1));
  run_row indexer.run_control%ROWTYPE;
  next_start timestamptz;
  next_complete timestamptz;
BEGIN
  IF p_chain_id <> 11142220 OR lower(trim(p_scope_key)) <> (lower(trim(p_city_slug)) || ':11142220') OR p_attempt_id IS NULL THEN
    RAISE EXCEPTION 'invalid owned Celo Sepolia run identity';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext(lower(trim(p_scope_key))));
  INSERT INTO indexer.run_control (scope_key, city_slug, chain_id, last_status, next_eligible_start_at, next_eligible_complete_at)
  VALUES (lower(trim(p_scope_key)), lower(trim(p_city_slug)), p_chain_id, 'idle', now_utc, now_utc)
  ON CONFLICT (scope_key) DO NOTHING;
  SELECT * INTO run_row FROM indexer.run_control WHERE scope_key = lower(trim(p_scope_key)) FOR UPDATE;
  PERFORM 1 FROM indexer.touch_requests tr
  WHERE tr.scope_key = lower(trim(p_scope_key)) AND tr.city_slug = lower(trim(p_city_slug))
    AND tr.chain_id = p_chain_id AND tr.status = 'running' AND tr.run_attempt_id = p_attempt_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('started', false, 'skipped', true, 'reason', 'ownership_lost');
  END IF;
  IF run_row.last_status = 'running' AND run_row.active_attempt_id IS DISTINCT FROM p_attempt_id THEN
    RETURN jsonb_build_object('started', false, 'skipped', true, 'reason', 'run_in_progress');
  END IF;
  next_start := COALESCE(run_row.next_eligible_start_at, now_utc - cooldown);
  next_complete := COALESCE(run_row.next_eligible_complete_at, now_utc - cooldown);
  IF now_utc < next_start OR now_utc < next_complete THEN
    RETURN jsonb_build_object('started', false, 'skipped', true, 'reason', 'cooldown', 'nextEligibleAt', GREATEST(next_start, next_complete));
  END IF;
  UPDATE indexer.run_control
  SET city_slug = lower(trim(p_city_slug)), chain_id = p_chain_id, last_started_at = now_utc,
      last_status = 'running', last_error = NULL, active_attempt_id = p_attempt_id,
      next_eligible_start_at = now_utc + cooldown, updated_at = now_utc
  WHERE scope_key = lower(trim(p_scope_key));
  RETURN jsonb_build_object('started', true, 'skipped', false);
END;
$$;

CREATE OR REPLACE FUNCTION indexer.complete_owned_touch_run_v1(
  p_scope_key text, p_attempt_id uuid, p_status text, p_error text DEFAULT NULL,
  p_cooldown_seconds integer DEFAULT 300
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, indexer
AS $$
DECLARE now_utc timestamptz := timezone('utc', now());
BEGIN
  IF p_status NOT IN ('success', 'error', 'skipped') THEN RAISE EXCEPTION 'invalid status'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext(lower(trim(p_scope_key))));
  PERFORM 1 FROM indexer.run_control WHERE scope_key = lower(trim(p_scope_key)) FOR UPDATE;
  PERFORM 1 FROM indexer.touch_requests
  WHERE scope_key = lower(trim(p_scope_key)) AND run_attempt_id = p_attempt_id AND status = 'running'
  FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE indexer.run_control
  SET last_status = p_status, last_error = NULLIF(trim(COALESCE(p_error, '')), ''),
      last_completed_at = CASE WHEN p_status = 'success' THEN now_utc ELSE last_completed_at END,
      next_eligible_complete_at = CASE WHEN p_status = 'success' THEN now_utc + make_interval(secs => GREATEST(p_cooldown_seconds, 1)) ELSE next_eligible_complete_at END,
      active_attempt_id = NULL, updated_at = now_utc
  WHERE scope_key = lower(trim(p_scope_key)) AND active_attempt_id = p_attempt_id AND last_status = 'running';
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION indexer.recover_owned_touch_run_v1(
  p_scope_key text, p_attempt_id uuid, p_error text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, indexer
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(lower(trim(p_scope_key))));
  PERFORM 1 FROM indexer.run_control WHERE scope_key = lower(trim(p_scope_key)) FOR UPDATE;
  PERFORM 1 FROM indexer.touch_requests
  WHERE scope_key = lower(trim(p_scope_key)) AND run_attempt_id = p_attempt_id AND status = 'running'
  FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE indexer.run_control
  SET last_status = 'error', last_error = NULLIF(trim(COALESCE(p_error, '')), ''),
      active_attempt_id = NULL, next_eligible_start_at = timezone('utc', now()), updated_at = timezone('utc', now())
  WHERE scope_key = lower(trim(p_scope_key)) AND active_attempt_id = p_attempt_id AND last_status = 'running';
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION indexer.finish_owned_touch_request_v1(
  p_scope_key text, p_request_id bigint, p_attempt_id uuid,
  p_queue_status text, p_run_status text, p_error text DEFAULT NULL,
  p_cooldown_seconds integer DEFAULT 300
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, indexer
AS $$
DECLARE now_utc timestamptz := timezone('utc', now());
BEGIN
  IF p_queue_status NOT IN ('completed', 'failed') OR p_run_status NOT IN ('success', 'error', 'skipped') THEN
    RAISE EXCEPTION 'invalid strict terminal status';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext(lower(trim(p_scope_key))));
  PERFORM 1 FROM indexer.run_control WHERE scope_key = lower(trim(p_scope_key)) FOR UPDATE;
  PERFORM 1 FROM indexer.touch_requests
  WHERE id = p_request_id AND scope_key = lower(trim(p_scope_key))
    AND run_attempt_id = p_attempt_id AND status = 'running'
  FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF p_run_status = 'success' AND NOT EXISTS (
    SELECT 1 FROM indexer.run_control WHERE scope_key = lower(trim(p_scope_key))
      AND active_attempt_id = p_attempt_id AND last_status = 'running'
  ) THEN RETURN false; END IF;
  UPDATE indexer.run_control
  SET last_status = p_run_status, last_error = NULLIF(trim(COALESCE(p_error, '')), ''),
      last_completed_at = CASE WHEN p_run_status = 'success' THEN now_utc ELSE last_completed_at END,
      next_eligible_complete_at = CASE WHEN p_run_status = 'success' THEN now_utc + make_interval(secs => GREATEST(p_cooldown_seconds, 1)) ELSE next_eligible_complete_at END,
      next_eligible_start_at = CASE WHEN p_run_status = 'error' THEN now_utc ELSE next_eligible_start_at END,
      active_attempt_id = NULL, updated_at = now_utc
  WHERE scope_key = lower(trim(p_scope_key)) AND active_attempt_id = p_attempt_id AND last_status = 'running';
  UPDATE indexer.touch_requests
  SET status = p_queue_status, completed_at = now_utc, updated_at = now_utc,
      last_run_status = p_run_status, last_error = NULLIF(trim(COALESCE(p_error, '')), '')
  WHERE id = p_request_id AND scope_key = lower(trim(p_scope_key))
    AND run_attempt_id = p_attempt_id AND status = 'running';
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.indexer_touch_request_status_v1(p_request_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, indexer
AS $$
DECLARE row_value indexer.touch_requests%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'authentication required'; END IF;
  SELECT * INTO row_value FROM indexer.touch_requests
  WHERE id = p_request_id AND chain_id = 11142220
    AND scope_key = 'tcoin:11142220' AND lower(city_slug) = 'tcoin';
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'requestId', row_value.id, 'scopeKey', row_value.scope_key, 'chainId', row_value.chain_id,
    'status', row_value.status, 'runStatus', row_value.last_run_status,
    'completedAt', row_value.completed_at
  );
END;
$$;

REVOKE ALL ON FUNCTION indexer.start_owned_touch_run_v1(text, text, bigint, uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION indexer.complete_owned_touch_run_v1(text, uuid, text, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION indexer.recover_owned_touch_run_v1(text, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION indexer.finish_owned_touch_request_v1(text, bigint, uuid, text, text, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.indexer_touch_request_status_v1(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION indexer.start_owned_touch_run_v1(text, text, bigint, uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION indexer.complete_owned_touch_run_v1(text, uuid, text, text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION indexer.recover_owned_touch_run_v1(text, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION indexer.finish_owned_touch_request_v1(text, bigint, uuid, text, text, text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.indexer_touch_request_status_v1(bigint) TO authenticated;

COMMIT;

-- DOWN: drop the six v1.19 functions, then drop the two attempt-id columns when no strict worker is active.
