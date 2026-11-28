import type { IndexerTouchResponse } from "./types";

export const CELO_SEPOLIA_CHAIN_ID = 11142220;

type DispatchFetch = typeof fetch;

export function resolveWakeDispatchConfig(env: NodeJS.ProcessEnv = process.env) {
  const enabled = env.INDEXER_WAKE_ENABLED?.trim().toLowerCase() === "true";
  const url = env.INDEXER_WAKE_URL?.trim() ?? "";
  const appEnvironment = env.NEXT_PUBLIC_APP_ENVIRONMENT?.trim().toLowerCase() ?? "";
  const chainId = Number(env.INDEXER_CHAIN_ID ?? "");

  if (!["local", "development", "staging"].includes(appEnvironment)) {
    return { enabled: false, reason: "production_refused" as const };
  }
  if (!enabled) return { enabled: false, reason: "dispatch_disabled" as const };
  if (chainId !== CELO_SEPOLIA_CHAIN_ID) {
    return { enabled: false, reason: "celo_sepolia_not_configured" as const };
  }
  if (!url) return { enabled: false, reason: "wake_target_missing" as const };

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { enabled: false, reason: "wake_target_invalid" as const };
  }
  if (parsed.protocol !== "https:" && parsed.hostname !== "127.0.0.1" && parsed.hostname !== "localhost") {
    return { enabled: false, reason: "wake_target_insecure" as const };
  }
  if (parsed.username || parsed.password) return { enabled: false, reason: "wake_target_invalid" as const };
  return { enabled: true, url: parsed.toString(), chainId, reason: null } as const;
}

export async function dispatchIndexerWake(options: {
  bearer: string;
  scopeKey: string;
  requestId?: number;
  fetchImpl?: DispatchFetch;
  env?: NodeJS.ProcessEnv;
}): Promise<Pick<IndexerTouchResponse, "dispatchStatus" | "reason">> {
  const config = resolveWakeDispatchConfig(options.env);
  if (!config.enabled || !("url" in config)) return { dispatchStatus: "unavailable", reason: config.reason };
  const targetUrl = config.url as string;

  try {
    const response = await (options.fetchImpl ?? fetch)(targetUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${options.bearer}`,
      },
      body: JSON.stringify({
        scopeKey: options.scopeKey,
        chainId: config.chainId,
        requestId: options.requestId,
      }),
      signal: AbortSignal.timeout(10_000),
      redirect: "error",
    });
    if (!response.ok) return { dispatchStatus: "unavailable", reason: "wake_rejected" };
    const receipt = await response.json() as Record<string, unknown>;
    const receiptStatus = receipt.status;
    if (
      !["accepted", "running"].includes(String(receiptStatus)) ||
      receipt.scopeKey !== options.scopeKey ||
      Number(receipt.requestId) !== Number(options.requestId) ||
      Number(receipt.chainId) !== config.chainId
    ) {
      return { dispatchStatus: "unavailable", reason: "wake_receipt_mismatch" };
    }
    return { dispatchStatus: "accepted", reason: undefined };
  } catch {
    return { dispatchStatus: "unavailable", reason: "wake_unreachable" };
  }
}
