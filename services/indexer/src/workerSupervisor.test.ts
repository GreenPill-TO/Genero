/** @vitest-environment node */
import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { superviseStrictWorkerChild, waitForChildWithDeadline } from "./workerSupervisor";

describe("worker child deadline", () => {
  it.each([0, Number.NaN, 14 * 60 * 1000 + 1])("does not spawn for invalid timeout %s", async (timeoutMs) => {
    const spawnImpl = vi.fn();
    await expect(superviseStrictWorkerChild({
      request: { requestId: 1, scopeKey: "tcoin:11142220", citySlug: "tcoin", chainId: 11142220, source: "test", requestedAt: "now", claimedAt: "now", attemptCount: 1, runAttemptId: "00000000-0000-0000-0000-000000000001" },
      profile: {
        citySlug: "tcoin", chainId: 11142220, scopeKey: "tcoin:11142220", rpcUrl: "https://rpc.example.test/", cityVersion: 1,
        contracts: { TCOIN: "0x0000000000000000000000000000000000000001" }, poolAddresses: [], initialBlock: 0, maxBlocksPerRun: 10,
      },
      timeoutMs, spawnImpl: spawnImpl as never,
    })).rejects.toThrow("Worker timeout must be between");
    expect(spawnImpl).not.toHaveBeenCalled();
  });

  it("terminates the real child boundary and waits for exit before reporting timeout", async () => {
    vi.useFakeTimers();
    const child = new EventEmitter() as EventEmitter & { exitCode: number | null; kill: ReturnType<typeof vi.fn> };
    child.exitCode = null;
    child.kill = vi.fn((signal: string) => {
      if (signal === "SIGTERM") queueMicrotask(() => child.emit("exit", null));
      return true;
    });
    let settled = false;
    const pending = waitForChildWithDeadline(child as never, 50).finally(() => { settled = true; });
    const rejection = expect(pending).rejects.toThrow("was terminated");
    await vi.advanceTimersByTimeAsync(50);
    expect(child.kill).toHaveBeenCalledWith("SIGTERM");
    await rejection;
    expect(settled).toBe(true);
    vi.useRealTimers();
  });

  it("pins the child to the exact profile already checked before claim", async () => {
    const spawnImpl = vi.fn().mockReturnValue({ exitCode: 0, once: vi.fn(), kill: vi.fn() });
    const profile = {
      citySlug: "tcoin", chainId: 11142220 as const, scopeKey: "tcoin:11142220", rpcUrl: "https://rpc.example.test/",
      cityVersion: 1, contracts: { TCOIN: "0x0000000000000000000000000000000000000001" as const }, poolAddresses: [], initialBlock: 0, maxBlocksPerRun: 10,
    };
    await superviseStrictWorkerChild({
      request: { requestId: 1, scopeKey: profile.scopeKey, citySlug: "tcoin", chainId: 11142220, source: "test", requestedAt: "now", claimedAt: "now", attemptCount: 1, runAttemptId: "00000000-0000-0000-0000-000000000001" },
      profile, timeoutMs: 100, spawnImpl: spawnImpl as never,
    });
    expect(spawnImpl.mock.calls[0]?.[2]?.env?.INDEXER_STRICT_PROFILE_JSON).toBe(JSON.stringify(profile));
  });
});
