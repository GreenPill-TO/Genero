-- v1.19: chain-and-scope isolated service-role claims for lazy Celo Sepolia wakes.
BEGIN;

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

  IF normalized_scope_key <> split_part(normalized_scope_key, ':', 1) || ':' || p_chain_id::text THEN
    RAISE EXCEPTION 'scope key does not match chain id';
  END IF;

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
      attempt_count = tr.attempt_count + 1
  FROM candidate
  WHERE tr.id = candidate.id
  RETURNING tr.* INTO claim_row;

  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'requestId', claim_row.id, 'scopeKey', claim_row.scope_key,
    'citySlug', claim_row.city_slug, 'chainId', claim_row.chain_id,
    'source', claim_row.source, 'requestedAt', claim_row.requested_at,
    'claimedAt', claim_row.claimed_at, 'attemptCount', claim_row.attempt_count
  );
END;
$$;

COMMENT ON FUNCTION indexer.claim_touch_request_for_chain_v1(text, bigint) IS
  'Atomically reclaims and claims only one exact scope and chain. Used by strict on-demand workers.';
REVOKE ALL ON FUNCTION indexer.claim_touch_request_for_chain_v1(text, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION indexer.claim_touch_request_for_chain_v1(text, bigint) TO service_role;

COMMIT;

-- DOWN: DROP FUNCTION IF EXISTS indexer.claim_touch_request_for_chain_v1(text, bigint);
