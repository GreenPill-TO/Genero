import type { IndexerScopeStatus, IndexerTouchRequestStatus, IndexerTouchResponse } from "./types";
import { createClient } from "@shared/lib/supabase/client";

const IN_FLIGHT_TOUCHES = new Map<string, Promise<IndexerTouchResponse>>();
const IN_FLIGHT_OBSERVATIONS = new Map<string, Promise<IndexerTouchRequestStatus>>();
const RECEIPT_STORAGE_KEY = "indexer-touch:receipt:v1";
export const INDEXER_TOUCH_RECEIPT_EVENT = "indexer-touch-receipt";

function normalizeCitySlug(citySlug?: string): string {
  return (citySlug ?? process.env.NEXT_PUBLIC_CITYCOIN ?? "tcoin").trim().toLowerCase();
}

export async function triggerIndexerTouch(options?: {
  citySlug?: string;
  bypassLocalCooldown?: boolean;
}): Promise<IndexerTouchResponse> {
  const citySlug = normalizeCitySlug(options?.citySlug);
  const existing = IN_FLIGHT_TOUCHES.get(citySlug);
  if (existing) return existing;

  const request = (async () => {
    const { data, error } = await createClient().auth.getSession();
    const accessToken = data.session?.access_token?.trim();
    if (error || !accessToken) throw new Error("Sign in before refreshing wallet data.");

    const response = await fetch("/api/indexer/touch", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ citySlug }),
    });
    const body = (await response.json()) as IndexerTouchResponse | { error?: string };
    if (!response.ok) {
      throw new Error("error" in body ? body.error : "Indexer touch request failed");
    }
    const payload = body as IndexerTouchResponse;
    const receipt = { ...payload, started: Boolean(payload.started), queued: Boolean(payload.queued) };
    if (receipt.dispatchStatus === "accepted" && receipt.requestId && typeof window !== "undefined") {
      window.sessionStorage.setItem(RECEIPT_STORAGE_KEY, JSON.stringify(receipt));
      window.dispatchEvent(new CustomEvent(INDEXER_TOUCH_RECEIPT_EVENT, { detail: receipt }));
    }
    return receipt;
  })();

  IN_FLIGHT_TOUCHES.set(citySlug, request);
  try {
    return await request;
  } finally {
    if (IN_FLIGHT_TOUCHES.get(citySlug) === request) IN_FLIGHT_TOUCHES.delete(citySlug);
  }
}

export function readPendingIndexerReceipt(): IndexerTouchResponse | null {
  if (typeof window === "undefined") return null;
  try {
    return JSON.parse(window.sessionStorage.getItem(RECEIPT_STORAGE_KEY) ?? "null") as IndexerTouchResponse | null;
  } catch {
    return null;
  }
}

export function clearPendingIndexerReceipt(requestId: number) {
  const current = readPendingIndexerReceipt();
  if (current?.requestId === requestId) window.sessionStorage.removeItem(RECEIPT_STORAGE_KEY);
}

const waitForNextStatusRead = (delayMs: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal?.aborted) return reject(new DOMException("Aborted", "AbortError"));
  const timer = window.setTimeout(resolve, delayMs);
  signal?.addEventListener("abort", () => {
    window.clearTimeout(timer);
    reject(new DOMException("Aborted", "AbortError"));
  }, { once: true });
});

export async function observeIndexerTouchRequest(options: {
  requestId: number;
  scopeKey: string;
  signal?: AbortSignal;
  maxAttempts?: number;
  intervalMs?: number;
}): Promise<IndexerTouchRequestStatus> {
  const key = `${options.scopeKey}:${options.requestId}`;
  const existing = IN_FLIGHT_OBSERVATIONS.get(key);
  if (existing) return existing;
  const observation = (async () => {
    const { data, error } = await createClient().auth.getSession();
    const accessToken = data.session?.access_token?.trim();
    if (error || !accessToken) throw new Error("Sign in before observing wallet refresh.");
    const maxAttempts = Math.max(1, Math.min(options.maxAttempts ?? 120, 840));
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      if (options.signal?.aborted) throw new DOMException("Aborted", "AbortError");
      const response = await fetch(`/api/indexer/status?requestId=${options.requestId}`, {
        method: "GET", headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      });
      const body = await response.json() as IndexerTouchRequestStatus | { error?: string };
      if (!response.ok) throw new Error("error" in body ? body.error : "Wallet refresh status unavailable.");
      const status = body as IndexerTouchRequestStatus;
      if (status.requestId !== options.requestId || status.scopeKey !== options.scopeKey || status.chainId !== 11142220) {
        throw new Error("Wallet refresh status did not match its receipt.");
      }
      if (status.status === "completed" || status.status === "failed") return status;
      await waitForNextStatusRead(options.intervalMs ?? 1_000, options.signal);
    }
    throw new Error("Wallet refresh status observation reached its limit.");
  })();
  IN_FLIGHT_OBSERVATIONS.set(key, observation);
  try {
    return await observation;
  } finally {
    if (IN_FLIGHT_OBSERVATIONS.get(key) === observation) IN_FLIGHT_OBSERVATIONS.delete(key);
  }
}

export async function fetchIndexerStatus(citySlug?: string): Promise<IndexerScopeStatus> {
  const slug = normalizeCitySlug(citySlug);
  const response = await fetch(`/api/indexer/status?citySlug=${encodeURIComponent(slug)}`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
  });

  const body = (await response.json()) as IndexerScopeStatus | { error?: string };
  if (!response.ok) {
    const message = "error" in body ? body.error : "Failed to fetch indexer status";
    throw new Error(message);
  }

  return body as IndexerScopeStatus;
}
