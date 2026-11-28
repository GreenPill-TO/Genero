/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ getUser: vi.fn(), rpc: vi.fn(), dispatch: vi.fn() }));
vi.mock("@shared/lib/supabase/server", () => ({ createClient: () => ({ auth: { getUser: h.getUser }, rpc: h.rpc }) }));
vi.mock("@shared/lib/supabase/bearerClient", () => ({ createBearerSupabaseClient: () => ({ rpc: h.rpc }) }));
vi.mock("@shared/lib/indexer/dispatch", () => ({ CELO_SEPOLIA_CHAIN_ID: 11142220, dispatchIndexerWake: h.dispatch }));
import { POST } from "./route";

function request(body?: Record<string, unknown>, bearer = "verified-user-token") {
  return new Request("http://localhost/api/indexer/touch", {
    method: "POST",
    headers: { Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
}

describe("POST /api/indexer/touch", () => {
  beforeEach(() => {
    h.getUser.mockReset(); h.rpc.mockReset(); h.dispatch.mockReset();
    process.env.NEXT_PUBLIC_CITYCOIN = "tcoin";
    process.env.INDEXER_CHAIN_ID = "11142220";
    h.getUser.mockResolvedValue({ data: { user: { id: "auth-user-1" } }, error: null });
    h.dispatch.mockResolvedValue({ dispatchStatus: "accepted" });
  });

  it("requires a verified bearer even in development", async () => {
    const response = await POST(new Request("http://localhost/api/indexer/touch", { method: "POST" }));
    expect(response.status).toBe(401);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("fails closed before queueing when Sepolia is not explicitly configured", async () => {
    process.env.INDEXER_CHAIN_ID = "42220";
    const response = await POST(request());
    expect(response.status).toBe(503);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("rejects a different city before queueing", async () => {
    const response = await POST(request({ citySlug: "othercoin" }));
    expect(response.status).toBe(400);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("queues Sepolia work and forwards only the verified bearer to the dispatcher", async () => {
    h.rpc.mockResolvedValue({ data: { scopeKey: "tcoin:11142220", runStatus: "queued", queued: true, skipped: false, requestId: 12 }, error: null });
    const response = await POST(request({ citySlug: "tcoin" }));
    expect(response.status).toBe(202);
    await expect(response.json()).resolves.toMatchObject({ scopeKey: "tcoin:11142220", started: true, queued: true, dispatchStatus: "accepted" });
    expect(h.rpc).toHaveBeenCalledWith("request_indexer_touch_v1", { p_city_slug: "tcoin", p_chain_id: 11142220, p_source: "next-api" });
    expect(h.dispatch).toHaveBeenCalledWith({ bearer: "verified-user-token", scopeKey: "tcoin:11142220", requestId: 12 });
  });

  it("wakes an existing queued request so a later deliberate click retries a failed wake", async () => {
    h.rpc.mockResolvedValue({ data: { scopeKey: "tcoin:11142220", runStatus: "queued", queued: false, skipped: true, reason: "already_queued", requestId: 42 }, error: null });
    h.dispatch.mockResolvedValue({ dispatchStatus: "unavailable", reason: "wake_unreachable" });
    const response = await POST(request());
    await expect(response.json()).resolves.toMatchObject({ queued: false, dispatchStatus: "unavailable", reason: "wake_unreachable", requestId: 42 });
    expect(h.dispatch).toHaveBeenCalledTimes(1);
  });

  it("wakes an already-running request so an explicit click can recover a stale receiver claim", async () => {
    h.rpc.mockResolvedValue({ data: { scopeKey: "tcoin:11142220", runStatus: "running", queued: false, skipped: true, reason: "already_running", requestId: 43 }, error: null });
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(h.dispatch).toHaveBeenCalledWith({ bearer: "verified-user-token", scopeKey: "tcoin:11142220", requestId: 43 });
    await expect(response.json()).resolves.toMatchObject({ dispatchStatus: "accepted", requestId: 43 });
  });
});
