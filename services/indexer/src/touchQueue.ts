import type { SupabaseClient } from "@supabase/supabase-js";
import { runIndexerTouch } from "./index";
import { completeRun } from "./state/runControl";
import type { IndexerTouchResult } from "./types";
import type { PublicClient } from "viem";
import type { StrictIndexerProfile } from "./types";

export type ClaimedIndexerTouchRequest = {
  requestId: number;
  scopeKey: string;
  citySlug: string;
  chainId: number;
  source: string;
  requestedAt: string;
  claimedAt: string | null;
  attemptCount: number;
  runAttemptId?: string;
};

export type DrainIndexerTouchQueueResult =
  | {
      processed: false;
      request: null;
      result: null;
    }
  | {
      processed: true;
      request: ClaimedIndexerTouchRequest;
      result: IndexerTouchResult;
    };

class IndexerTouchWorkerTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`Indexer touch worker timed out after ${timeoutMs}ms.`);
    this.name = "IndexerTouchWorkerTimeoutError";
  }
}

function isPositiveTimeout(timeoutMs?: number | null): timeoutMs is number {
  return typeof timeoutMs === "number" && Number.isFinite(timeoutMs) && timeoutMs > 0;
}

async function withWorkerTimeout<T>(promise: Promise<T>, timeoutMs?: number | null): Promise<T> {
  if (!isPositiveTimeout(timeoutMs)) {
    return promise;
  }

  let timeout: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(() => reject(new IndexerTouchWorkerTimeoutError(timeoutMs)), timeoutMs);
      }),
    ]);
  } finally {
    if (timeout) {
      clearTimeout(timeout);
    }
  }
}

function parseClaimedRequest(data: unknown): ClaimedIndexerTouchRequest | null {
  if (!data || typeof data !== "object") {
    return null;
  }

  const value = data as Record<string, unknown>;
  const requestId = Number(value.requestId);
  const chainId = Number(value.chainId);
  const attemptCount = Number(value.attemptCount ?? 0);
  const runAttemptId = typeof value.runAttemptId === "string" ? value.runAttemptId : "";

  if (!Number.isFinite(requestId) || !Number.isFinite(chainId)) {
    return null;
  }

  return {
    requestId,
    scopeKey: String(value.scopeKey ?? ""),
    citySlug: String(value.citySlug ?? ""),
    chainId,
    source: String(value.source ?? "worker"),
    requestedAt: String(value.requestedAt ?? ""),
    claimedAt: typeof value.claimedAt === "string" ? value.claimedAt : null,
    attemptCount,
    runAttemptId,
  };
}

export async function claimIndexerTouchRequest(options: {
  supabase: SupabaseClient<any, any, any>;
  scopeKey?: string | null;
}): Promise<ClaimedIndexerTouchRequest | null> {
  const supabase = options?.supabase;
  if (!supabase) {
    throw new Error("A scoped service-role Supabase client is required to claim indexer touch requests.");
  }

  const { data, error } = await supabase.schema("indexer").rpc("claim_touch_request_v1", {
    p_scope_key: options?.scopeKey ?? null,
  });

  if (error) {
    throw new Error(`Failed to claim indexer touch request: ${error.message}`);
  }

  return parseClaimedRequest(data);
}

export async function claimStrictIndexerTouchRequest(options: {
  supabase: SupabaseClient<any, any, any>;
  client: PublicClient;
  profile: StrictIndexerProfile;
}): Promise<ClaimedIndexerTouchRequest | null> {
  if (options.profile.chainId !== 11142220 || options.profile.scopeKey !== `${options.profile.citySlug}:11142220`) {
    throw new Error("Strict queue claim requires the configured Celo Sepolia city scope.");
  }
  const rpcChainId = await options.client.getChainId();
  if (rpcChainId !== options.profile.chainId) {
    throw new Error("Strict queue claim refused an RPC endpoint that is not Celo Sepolia 11142220.");
  }

  const { data, error } = await options.supabase.schema("indexer").rpc("claim_touch_request_for_chain_v1", {
    p_scope_key: options.profile.scopeKey,
    p_chain_id: options.profile.chainId,
  });
  if (error) throw new Error(`Failed to claim strict indexer touch request: ${error.message}`);
  const claimed = parseClaimedRequest(data);
  if (claimed && (claimed.scopeKey !== options.profile.scopeKey || claimed.chainId !== options.profile.chainId)) {
    throw new Error("Strict queue claim returned a request outside its configured chain and scope.");
  }
  if (claimed && !claimed.runAttemptId) {
    throw new Error("Strict queue claim returned no run ownership.");
  }
  return claimed;
}

export async function executeClaimedStrictIndexerTouchRequest(options: {
  supabase: SupabaseClient<any, any, any>;
  client: PublicClient;
  profile: StrictIndexerProfile;
  request: ClaimedIndexerTouchRequest;
}) {
  if (options.request.scopeKey !== options.profile.scopeKey || options.request.chainId !== options.profile.chainId) {
    throw new Error("Claimed request does not match the strict indexer profile.");
  }
  if (!options.request.runAttemptId) throw new Error("Strict claimed request is missing run ownership.");
  let result: IndexerTouchResult;
  try {
    result = await runIndexerTouch({
      supabase: options.supabase,
      citySlug: options.request.citySlug,
      strictProfile: options.profile,
      client: options.client,
      runAttemptId: options.request.runAttemptId,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown strict indexer error";
    await finishOwnedIndexerTouchRequest({ supabase: options.supabase, request: options.request, status: "failed", runStatus: "error", error: message });
    throw error;
  }

  const finished = await finishOwnedIndexerTouchRequest({
    supabase: options.supabase, request: options.request,
    status: result.runStatus === "error" ? "failed" : "completed",
    runStatus: result.runStatus === "error" ? "error" : result.runStatus === "skipped" ? "skipped" : "success",
    error: result.error,
  });
  if (!finished) throw new Error("Strict indexer run ownership was superseded before completion.");
  if (result.runStatus === "error") {
    throw new Error("Strict indexer run reported failure.");
  }
  return result;
}

export async function finishOwnedIndexerTouchRequest(options: {
  supabase: SupabaseClient<any, any, any>;
  request: ClaimedIndexerTouchRequest;
  status: "completed" | "failed";
  runStatus: "success" | "error" | "skipped";
  error?: string;
}) {
  if (!options.request.runAttemptId) return false;
  const { data, error } = await options.supabase.schema("indexer").rpc("finish_owned_touch_request_v1", {
    p_scope_key: options.request.scopeKey,
    p_request_id: options.request.requestId,
    p_attempt_id: options.request.runAttemptId,
    p_queue_status: options.status,
    p_run_status: options.runStatus,
    p_error: options.error ?? null,
    p_cooldown_seconds: 300,
  });
  if (error) throw new Error(`Failed to finish owned indexer touch request: ${error.message}`);
  return data === true;
}

export async function completeIndexerTouchRequest(options: {
  supabase: SupabaseClient<any, any, any>;
  requestId: number;
  status: "completed" | "failed";
  runStatus?: "success" | "error" | "skipped";
  error?: string;
}) {
  const supabase = options?.supabase;
  if (!supabase) {
    throw new Error("A scoped service-role Supabase client is required to complete indexer touch requests.");
  }

  const { error } = await supabase.schema("indexer").rpc("complete_touch_request_v1", {
    p_request_id: options.requestId,
    p_status: options.status,
    p_run_status: options.runStatus ?? null,
    p_error: options.error ?? null,
  });

  if (error) {
    throw new Error(`Failed to complete indexer touch request: ${error.message}`);
  }
}

export async function drainIndexerTouchQueueOnce(options: {
  supabase: SupabaseClient<any, any, any>;
  scopeKey?: string | null;
  timeoutMs?: number | null;
}): Promise<DrainIndexerTouchQueueResult> {
  const supabase = options?.supabase;
  if (!supabase) {
    throw new Error("A scoped service-role Supabase client is required to drain indexer touch requests.");
  }

  const request = await claimIndexerTouchRequest({
    supabase,
    scopeKey: options.scopeKey,
  });

  if (!request) {
    return {
      processed: false,
      request: null,
      result: null,
    };
  }

  try {
    const result = await withWorkerTimeout(
      runIndexerTouch({
        supabase,
        citySlug: request.citySlug,
      }),
      options.timeoutMs
    );

    await completeIndexerTouchRequest({
      supabase,
      requestId: request.requestId,
      status: result.runStatus === "error" ? "failed" : "completed",
      runStatus:
        result.runStatus === "error"
          ? "error"
          : result.runStatus === "skipped"
            ? "skipped"
            : "success",
      error: result.error,
    });

    return {
      processed: true,
      request,
      result,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown indexer queue error";
    if (error instanceof IndexerTouchWorkerTimeoutError) {
      await completeRun({
        supabase,
        scopeKey: request.scopeKey,
        status: "error",
        errorMessage: message,
      });
    }
    await completeIndexerTouchRequest({
      supabase,
      requestId: request.requestId,
      status: "failed",
      runStatus: "error",
      error: message,
    });
    throw error;
  }
}
