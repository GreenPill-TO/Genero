/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createBearerSupabaseClient } from "./bearerClient";

describe("createBearerSupabaseClient", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://project-ref.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "publishable-key";
  });

  it("binds the real SDK RPC request to the verified bearer without cookie principal leakage", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify({ scopeKey: "tcoin:11142220" }), {
      status: 200, headers: { "Content-Type": "application/json" },
    }));
    const client = createBearerSupabaseClient("verified-bearer", { fetch: fetchImpl });
    await client.rpc("request_indexer_touch_v1", { p_city_slug: "tcoin", p_chain_id: 11142220, p_source: "next-api" });
    const headers = new Headers(fetchImpl.mock.calls[0]?.[1]?.headers);
    expect(headers.get("authorization")).toBe("Bearer verified-bearer");
    expect(headers.get("cookie")).toBeNull();
  });
});
