/** @vitest-environment node */
import http from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StrictIndexerProfile } from "./types";

const h = vi.hoisted(() => ({ claim: vi.fn(), finish: vi.fn() }));
vi.mock("./touchQueue", async (load) => ({ ...(await load<typeof import("./touchQueue")>()), claimStrictIndexerTouchRequest: h.claim, finishOwnedIndexerTouchRequest: h.finish }));
import { createIndexerWakeNodeHandler, handleIndexerWake, waitForRetainedWakeRunsForTests, type WakeReceiverDependencies } from "./wakeReceiver";

const profile: StrictIndexerProfile = {
  citySlug: "tcoin", chainId: 11142220, scopeKey: "tcoin:11142220", rpcUrl: "https://rpc.example.test/",
  cityVersion: 1, contracts: { TCOIN: "0x0000000000000000000000000000000000000001" }, poolAddresses: [], initialBlock: 0, maxBlocksPerRun: 10,
};
const claimed = {
  requestId: 4, scopeKey: profile.scopeKey, citySlug: "tcoin", chainId: 11142220, source: "next-api",
  requestedAt: "now", claimedAt: "now", attemptCount: 1, runAttemptId: "00000000-0000-0000-0000-000000000004",
};
const wakeRequest = (body: unknown = { scopeKey: profile.scopeKey, chainId: profile.chainId, requestId: 4 }, token = "good") =>
  new Request("http://receiver/wake", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
const dependencies = (overrides: Partial<WakeReceiverDependencies> = {}): WakeReceiverDependencies => ({
  verifyBearer: vi.fn().mockResolvedValue(true), supabase: {} as never, client: {} as never, profile,
  runClaimedWorker: vi.fn().mockResolvedValue(undefined), appEnvironment: "staging", workerTimeoutMs: 240_000,
  ...overrides,
});

describe("handleIndexerWake", () => {
  beforeEach(() => { h.claim.mockReset(); h.finish.mockReset(); });
  afterEach(() => vi.useRealTimers());

  it.each(["", "preview", "production", "unknown"])("rejects environment %j before claim", async (appEnvironment) => {
    const response = await handleIndexerWake(wakeRequest(), dependencies({ appEnvironment }));
    expect(response.status).toBe(403);
    expect(h.claim).not.toHaveBeenCalled();
  });

  it("rejects invalid deadlines before claim or child execution", async () => {
    const runClaimedWorker = vi.fn();
    const response = await handleIndexerWake(wakeRequest(), dependencies({ workerTimeoutMs: 0, runClaimedWorker }));
    expect(response.status).toBe(503);
    expect(h.claim).not.toHaveBeenCalled();
    expect(runClaimedWorker).not.toHaveBeenCalled();
  });

  it.each([
    ["bad auth", wakeRequest(undefined, "bad"), false],
    ["null body", wakeRequest(null), true],
    ["wrong scope", wakeRequest({ scopeKey: "other:11142220", chainId: 11142220 }), true],
    ["wrong chain", wakeRequest({ scopeKey: profile.scopeKey, chainId: 42220 }), true],
  ])("rejects %s without claim", async (_label, request, auth) => {
    const response = await handleIndexerWake(request as Request, dependencies({ verifyBearer: vi.fn().mockResolvedValue(auth) }));
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(h.claim).not.toHaveBeenCalled();
  });

  it("acknowledges promptly and finishes only the claimed attempt after child failure", async () => {
    h.claim.mockResolvedValue(claimed); h.finish.mockResolvedValue(true);
    const response = await handleIndexerWake(wakeRequest(), dependencies({ runClaimedWorker: vi.fn().mockRejectedValue(new Error("deadline")) }));
    expect(response.status).toBe(202);
    await waitForRetainedWakeRunsForTests();
    expect(h.finish).toHaveBeenCalledWith(expect.objectContaining({ request: claimed, status: "failed" }));
  });

  it("returns the accepted receipt without awaiting the retained worker", async () => {
    let release!: () => void;
    h.claim.mockResolvedValue(claimed);
    const runClaimedWorker = vi.fn(() => new Promise<void>((resolve) => { release = resolve; }));
    const response = await handleIndexerWake(wakeRequest(), dependencies({ runClaimedWorker }));
    expect(response.status).toBe(202);
    await expect(response.json()).resolves.toMatchObject({ status: "accepted", requestId: claimed.requestId });
    expect(runClaimedWorker).toHaveBeenCalledTimes(1);
    release();
    await waitForRetainedWakeRunsForTests();
  });

  it("reports an active non-stale request without starting duplicate execution", async () => {
    h.claim.mockResolvedValue(null);
    const runClaimedWorker = vi.fn();
    const response = await handleIndexerWake(wakeRequest(), dependencies({ runClaimedWorker }));
    expect(response.status).toBe(202);
    await expect(response.json()).resolves.toMatchObject({ status: "running", requestId: 4 });
    expect(runClaimedWorker).not.toHaveBeenCalled();
  });

  it("contains malformed and claim failures so the same HTTP server handles a following request", async () => {
    h.claim.mockRejectedValueOnce(new Error("database unavailable")).mockResolvedValueOnce(null);
    const server = http.createServer(createIndexerWakeNodeHandler(dependencies()));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("missing test address");
    const headers = { Authorization: "Bearer good", "Content-Type": "application/json" };
    const malformed = await fetch(`http://127.0.0.1:${address.port}/wake`, { method: "POST", headers, body: "{" });
    expect(malformed.status).toBe(400);
    const failed = await fetch(`http://127.0.0.1:${address.port}/wake`, { method: "POST", headers, body: JSON.stringify({ scopeKey: profile.scopeKey, chainId: profile.chainId, requestId: 4 }) });
    expect(failed.status).toBe(503);
    const following = await fetch(`http://127.0.0.1:${address.port}/wake`, { method: "POST", headers, body: JSON.stringify({ scopeKey: profile.scopeKey, chainId: profile.chainId, requestId: 4 }) });
    expect(following.status).toBe(202);
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  });

  it("contains verifier failures before claim", async () => {
    const response = await handleIndexerWake(wakeRequest(), dependencies({ verifyBearer: vi.fn().mockRejectedValue(new Error("verifier unavailable")) }));
    expect(response.status).toBe(503);
    expect(h.claim).not.toHaveBeenCalled();
  });
});
