/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from "vitest";

const getUser = vi.hoisted(() => vi.fn());
vi.mock("@shared/lib/supabase/server", () => ({ createClient: () => ({ auth: { getUser } }) }));
import { POST } from "./route";

describe("POST bearer principal binding", () => {
  beforeEach(() => {
    Object.assign(process.env, {
      NEXT_PUBLIC_CITYCOIN: "tcoin", INDEXER_CHAIN_ID: "11142220",
      NEXT_PUBLIC_SUPABASE_URL: "https://project-ref.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "publishable-key",
    });
    getUser.mockResolvedValue({ data: { user: { id: "verified-user" } }, error: null });
  });

  it("uses the supplied verified bearer for enqueue even when cookies identify another principal", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      scopeKey: "tcoin:11142220", queued: false, skipped: true, reason: "run_in_progress",
    }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    const response = await POST(new Request("http://wallet/api/indexer/touch", {
      method: "POST",
      headers: { Authorization: "Bearer verified-bearer", Cookie: "sb-access-token=conflicting-cookie-token", "Content-Type": "application/json" },
      body: JSON.stringify({ citySlug: "tcoin" }),
    }));
    expect(response.status).toBe(200);
    expect(getUser).toHaveBeenCalledWith("verified-bearer");
    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
    expect(headers.get("authorization")).toBe("Bearer verified-bearer");
    expect(headers.get("cookie")).toBeNull();
    vi.unstubAllGlobals();
  });
});
