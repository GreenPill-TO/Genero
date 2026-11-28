/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StrictIndexerProfile } from "./types";

const h = vi.hoisted(() => ({ claim: vi.fn(), complete: vi.fn() }));
vi.mock("./touchQueue", async (load) => ({
  ...(await load<typeof import("./touchQueue")>()),
  claimStrictIndexerTouchRequest: h.claim,
  completeIndexerTouchRequest: h.complete,
}));
import { handleIndexerWake } from "./wakeReceiver";

const profile: StrictIndexerProfile = {
  citySlug: "tcoin", chainId: 11142220, scopeKey: "tcoin:11142220", rpcUrl: "https://rpc.example.test/",
  cityVersion: 1, contracts: { TCOIN: "0x0000000000000000000000000000000000000001" }, poolAddresses: [], initialBlock: 0, maxBlocksPerRun: 10,
};
const claimed = { requestId: 4, scopeKey: profile.scopeKey, citySlug: "tcoin", chainId: 11142220, source: "next-api", requestedAt: "now", claimedAt: "now", attemptCount: 1 };
const request = (scopeKey = profile.scopeKey, chainId: number = profile.chainId, token = "good") => new Request("http://receiver/wake", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ scopeKey, chainId }) });

describe("handleIndexerWake", () => {
  beforeEach(() => { h.claim.mockReset(); h.complete.mockReset(); });

  it.each([
    ["bad auth", request(profile.scopeKey, profile.chainId, "bad"), "preview", false],
    ["wrong scope", request("other:11142220"), "preview", true],
    ["wrong chain", request(profile.scopeKey, 42220), "preview", true],
    ["Production", request(), "production", true],
  ])("rejects %s without claiming or executing", async (_label, wakeRequest, appEnvironment, auth) => {
    const runClaimedWorker = vi.fn();
    const response = await handleIndexerWake(wakeRequest as Request, {
      verifyBearer: vi.fn().mockResolvedValue(auth), supabase: {} as never, client: {} as never,
      profile, runClaimedWorker, appEnvironment: appEnvironment as string,
    });
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(h.claim).not.toHaveBeenCalled();
    expect(runClaimedWorker).not.toHaveBeenCalled();
  });

  it("runs at most one claimed strict job for one accepted user wake", async () => {
    h.claim.mockResolvedValue(claimed);
    const runClaimedWorker = vi.fn().mockResolvedValue(undefined);
    const response = await handleIndexerWake(request(), {
      verifyBearer: vi.fn().mockResolvedValue(true), supabase: {} as never, client: {} as never,
      profile, runClaimedWorker, appEnvironment: "preview",
    });
    expect(response.status).toBe(200);
    expect(h.claim).toHaveBeenCalledTimes(1);
    expect(runClaimedWorker).toHaveBeenCalledTimes(1);
  });
});
