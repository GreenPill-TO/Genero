/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ getUser: vi.fn(), rpc: vi.fn() }));
vi.mock("@shared/lib/supabase/server", () => ({ createClient: () => ({ auth: { getUser: h.getUser } }) }));
vi.mock("@shared/lib/supabase/bearerClient", () => ({ createBearerSupabaseClient: () => ({ rpc: h.rpc }) }));
vi.mock("@shared/lib/indexer/statusReadModel", () => ({ getIndexerScopeStatusReadModel: vi.fn() }));
import { GET } from "./route";

const request = (id = "12", bearer = "verified") => new Request(`http://wallet/api/indexer/status?requestId=${id}`, {
  headers: bearer ? { Authorization: `Bearer ${bearer}` } : {},
});

describe("GET /api/indexer/status exact request", () => {
  beforeEach(() => {
    h.getUser.mockReset().mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
    h.rpc.mockReset().mockResolvedValue({ data: { requestId: 12, scopeKey: "tcoin:11142220", chainId: 11142220, status: "completed", runStatus: "success", completedAt: "now" }, error: null });
  });

  it("requires a verified bearer and performs only the narrow read RPC", async () => {
    expect((await GET(request("12", ""))).status).toBe(401);
    const response = await GET(request());
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ requestId: 12, scopeKey: "tcoin:11142220", chainId: 11142220, status: "completed", runStatus: "success", completedAt: "now" });
    expect(h.rpc).toHaveBeenCalledWith("indexer_touch_request_status_v1", { p_request_id: 12 });
  });

  it("allows a second authenticated TCOIN participant to observe the same coalesced request", async () => {
    const first = await GET(request("12", "user-a-token"));
    h.getUser.mockResolvedValueOnce({ data: { user: { id: "user-b" } }, error: null });
    const second = await GET(request("12", "user-b-token"));
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    await expect(second.json()).resolves.toMatchObject({ requestId: 12, scopeKey: "tcoin:11142220", chainId: 11142220 });
  });

  it("returns not found rather than another user's or another-chain row", async () => {
    h.rpc.mockResolvedValue({ data: null, error: null });
    expect((await GET(request())).status).toBe(404);
  });
});
