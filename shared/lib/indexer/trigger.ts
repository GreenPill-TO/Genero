import type { IndexerScopeStatus, IndexerTouchResponse } from "./types";
import { createClient } from "@shared/lib/supabase/client";

const IN_FLIGHT_TOUCHES = new Map<string, Promise<IndexerTouchResponse>>();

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
    return { ...payload, started: Boolean(payload.started), queued: Boolean(payload.queued) };
  })();

  IN_FLIGHT_TOUCHES.set(citySlug, request);
  try {
    return await request;
  } finally {
    if (IN_FLIGHT_TOUCHES.get(citySlug) === request) IN_FLIGHT_TOUCHES.delete(citySlug);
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
