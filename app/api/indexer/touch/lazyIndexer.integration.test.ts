/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StrictIndexerProfile } from "@services/indexer/src/types";

const h = vi.hoisted(() => ({ getUser: vi.fn(), rpc: vi.fn(), claim: vi.fn(), complete: vi.fn() }));
vi.mock("@shared/lib/supabase/server", () => ({ createClient: () => ({ auth: { getUser: h.getUser }, rpc: h.rpc }) }));
vi.mock("@shared/lib/supabase/bearerClient", () => ({ createBearerSupabaseClient: () => ({ rpc: h.rpc }) }));
vi.mock("@services/indexer/src/touchQueue", async (load) => ({ ...(await load<typeof import("@services/indexer/src/touchQueue")>()), claimStrictIndexerTouchRequest: h.claim, completeIndexerTouchRequest: h.complete }));
import { POST } from "./route";
import { handleIndexerWake } from "@services/indexer/src/wakeReceiver";

const profile: StrictIndexerProfile = {
  citySlug: "tcoin", chainId: 11142220, scopeKey: "tcoin:11142220", rpcUrl: "https://rpc.example.test/",
  cityVersion: 1, contracts: { TCOIN: "0x0000000000000000000000000000000000000001" }, poolAddresses: [], initialBlock: 0, maxBlocksPerRun: 10,
};

describe("wallet POST to external receiver integration", () => {
  beforeEach(() => {
    Object.assign(process.env, { NEXT_PUBLIC_CITYCOIN: "tcoin", INDEXER_CHAIN_ID: "11142220", NEXT_PUBLIC_APP_ENVIRONMENT: "staging", INDEXER_WAKE_ENABLED: "true", INDEXER_WAKE_URL: "https://worker.example.test/wake" });
    h.getUser.mockResolvedValue({ data: { user: { id: "fixture-user" } }, error: null });
    h.rpc.mockResolvedValue({ data: { scopeKey: profile.scopeKey, queued: true, skipped: false, requestId: 88 }, error: null });
    h.claim.mockResolvedValue({ requestId: 88, scopeKey: profile.scopeKey, citySlug: "tcoin", chainId: 11142220, source: "next-api", requestedAt: "now", claimedAt: "now", attemptCount: 1, runAttemptId: "00000000-0000-0000-0000-000000000088" });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("completes one scoped fixture job from one authenticated deliberate POST with recurrence absent", async () => {
    const runClaimedWorker = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("fetch", vi.fn(async (url: string | URL | Request, init?: RequestInit) => handleIndexerWake(new Request(url, init), {
      verifyBearer: vi.fn().mockResolvedValue(true), supabase: {} as never, client: {} as never,
      profile, runClaimedWorker, appEnvironment: "staging", workerTimeoutMs: 240_000,
    })));
    const response = await POST(new Request("http://wallet/api/indexer/touch", {
      method: "POST", headers: { Authorization: "Bearer fixture-user-token", "Content-Type": "application/json" }, body: JSON.stringify({ citySlug: "tcoin" }),
    }));
    await expect(response.json()).resolves.toMatchObject({ dispatchStatus: "dispatched", started: true, scopeKey: profile.scopeKey });
    expect(runClaimedWorker).toHaveBeenCalledTimes(1);
    expect(h.claim).toHaveBeenCalledTimes(1);
  });
});
