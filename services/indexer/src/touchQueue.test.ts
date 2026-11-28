/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  mockRunIndexerTouch: vi.fn(),
}));

vi.mock("./index", () => ({
  runIndexerTouch: h.mockRunIndexerTouch,
}));

import { claimStrictIndexerTouchRequest, drainIndexerTouchQueueOnce, executeClaimedStrictIndexerTouchRequest } from "./touchQueue";

describe("drainIndexerTouchQueueOnce", () => {
  beforeEach(() => {
    h.mockRunIndexerTouch.mockReset();
  });

  it("no-ops cleanly when the queue is empty", async () => {
    const rpc = vi.fn().mockResolvedValueOnce({
      data: null,
      error: null,
    });
    const schema = vi.fn().mockReturnValue({ rpc });

    const result = await drainIndexerTouchQueueOnce({
      supabase: { schema, rpc } as never,
    });

    expect(result).toEqual({
      processed: false,
      request: null,
      result: null,
    });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("requires the worker boundary to pass a scoped service-role client", async () => {
    await expect(
      drainIndexerTouchQueueOnce(undefined as unknown as Parameters<typeof drainIndexerTouchQueueOnce>[0])
    ).rejects.toThrow("A scoped service-role Supabase client is required to drain indexer touch requests.");
  });

  it("can claim only one configured scheduler scope", async () => {
    const rpc = vi.fn().mockResolvedValueOnce({
      data: null,
      error: null,
    });
    const schema = vi.fn().mockReturnValue({ rpc });

    await drainIndexerTouchQueueOnce({
      supabase: { schema, rpc } as never,
      scopeKey: "tcoin:42220",
    });

    expect(rpc).toHaveBeenCalledWith("claim_touch_request_v1", {
      p_scope_key: "tcoin:42220",
    });
  });

  it("claims a queued request, runs the indexer, and marks success", async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({
        data: {
          requestId: 7,
          scopeKey: "tcoin:42220",
          citySlug: "tcoin",
          chainId: 42220,
          source: "next-api",
          requestedAt: "2026-04-26T12:00:00.000Z",
          claimedAt: "2026-04-26T12:00:01.000Z",
          attemptCount: 1,
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: null,
      });
    const schema = vi.fn().mockReturnValue({ rpc });

    h.mockRunIndexerTouch.mockResolvedValue({
      scopeKey: "tcoin:42220",
      started: true,
      skipped: false,
      runStatus: "success",
    });

    const result = await drainIndexerTouchQueueOnce({
      supabase: { schema, rpc } as never,
    });

    expect(h.mockRunIndexerTouch).toHaveBeenCalledWith({
      supabase: { schema, rpc },
      citySlug: "tcoin",
    });
    expect(rpc).toHaveBeenNthCalledWith(2, "complete_touch_request_v1", {
      p_request_id: 7,
      p_status: "completed",
      p_run_status: "success",
      p_error: null,
    });
    expect(result).toMatchObject({
      processed: true,
      request: {
        requestId: 7,
        citySlug: "tcoin",
      },
      result: {
        runStatus: "success",
      },
    });
  });

  it("marks failure when the indexer throws after claiming a request", async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({
        data: {
          requestId: 9,
          scopeKey: "tcoin:42220",
          citySlug: "tcoin",
          chainId: 42220,
          source: "next-api",
          requestedAt: "2026-04-26T12:00:00.000Z",
          claimedAt: "2026-04-26T12:00:01.000Z",
          attemptCount: 1,
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: null,
      });
    const schema = vi.fn().mockReturnValue({ rpc });

    h.mockRunIndexerTouch.mockRejectedValue(new Error("boom"));

    await expect(
      drainIndexerTouchQueueOnce({
        supabase: { schema, rpc } as never,
      })
    ).rejects.toThrow("boom");

    expect(rpc).toHaveBeenNthCalledWith(2, "complete_touch_request_v1", {
      p_request_id: 9,
      p_status: "failed",
      p_run_status: "error",
      p_error: "boom",
    });
  });

  it("marks run control and queue request failed when the worker times out", async () => {
    const schemaRpc = vi
      .fn()
      .mockResolvedValueOnce({
        data: {
          requestId: 11,
          scopeKey: "tcoin:42220",
          citySlug: "tcoin",
          chainId: 42220,
          source: "scheduler",
          requestedAt: "2026-04-26T12:00:00.000Z",
          claimedAt: "2026-04-26T12:00:01.000Z",
          attemptCount: 1,
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: null,
      });
    const rootRpc = vi.fn().mockResolvedValue({
      data: null,
      error: null,
    });
    const schema = vi.fn().mockReturnValue({ rpc: schemaRpc });

    h.mockRunIndexerTouch.mockReturnValue(new Promise(() => {}));

    await expect(
      drainIndexerTouchQueueOnce({
        supabase: { schema, rpc: rootRpc } as never,
        timeoutMs: 1,
      })
    ).rejects.toThrow("Indexer touch worker timed out after 1ms.");

    expect(rootRpc).toHaveBeenCalledWith("indexer_complete_run", {
      p_scope_key: "tcoin:42220",
      p_status: "error",
      p_error: "Indexer touch worker timed out after 1ms.",
      p_cooldown_seconds: 300,
    });
    expect(schemaRpc).toHaveBeenNthCalledWith(2, "complete_touch_request_v1", {
      p_request_id: 11,
      p_status: "failed",
      p_run_status: "error",
      p_error: "Indexer touch worker timed out after 1ms.",
    });
  });
});

describe("claimStrictIndexerTouchRequest", () => {
  it("verifies the RPC chain before the atomic chain-and-scope claim", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
    const schema = vi.fn().mockReturnValue({ rpc });
    await claimStrictIndexerTouchRequest({
      supabase: { schema } as never,
      client: { getChainId: vi.fn().mockResolvedValue(11142220) } as never,
      profile: {
        citySlug: "tcoin", chainId: 11142220, scopeKey: "tcoin:11142220", rpcUrl: "https://rpc.example.test",
        cityVersion: 1, contracts: { TCOIN: "0x0000000000000000000000000000000000000001" }, poolAddresses: [], initialBlock: 0, maxBlocksPerRun: 10,
      },
    });
    expect(rpc).toHaveBeenCalledWith("claim_touch_request_for_chain_v1", { p_scope_key: "tcoin:11142220", p_chain_id: 11142220 });
  });

  it("makes no claim when the endpoint reports another chain", async () => {
    const rpc = vi.fn();
    await expect(claimStrictIndexerTouchRequest({
      supabase: { schema: () => ({ rpc }) } as never,
      client: { getChainId: vi.fn().mockResolvedValue(42220) } as never,
      profile: {
        citySlug: "tcoin", chainId: 11142220, scopeKey: "tcoin:11142220", rpcUrl: "https://rpc.example.test",
        cityVersion: 1, contracts: { TCOIN: "0x0000000000000000000000000000000000000001" }, poolAddresses: [], initialBlock: 0, maxBlocksPerRun: 10,
      },
    })).rejects.toThrow("not Celo Sepolia");
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("executeClaimedStrictIndexerTouchRequest", () => {
  const strictOptions = (rpc: ReturnType<typeof vi.fn>) => ({
    supabase: { schema: () => ({ rpc }) } as never,
    client: {} as never,
    profile: {
      citySlug: "tcoin", chainId: 11142220 as const, scopeKey: "tcoin:11142220", rpcUrl: "https://rpc.example.test", cityVersion: 1,
      contracts: { TCOIN: "0x0000000000000000000000000000000000000001" as const }, poolAddresses: [], initialBlock: 0, maxBlocksPerRun: 10,
    },
    request: {
      requestId: 12, scopeKey: "tcoin:11142220", citySlug: "tcoin", chainId: 11142220, source: "test",
      requestedAt: "now", claimedAt: "now", attemptCount: 1, runAttemptId: "00000000-0000-0000-0000-000000000012",
    },
  });

  it("finishes the exact queue attempt when execution fails before strict run start", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
    h.mockRunIndexerTouch.mockRejectedValue(new Error("pre-start RPC failure"));
    await expect(executeClaimedStrictIndexerTouchRequest(strictOptions(rpc))).rejects.toThrow("pre-start RPC failure");
    expect(rpc).toHaveBeenCalledWith("finish_owned_touch_request_v1", expect.objectContaining({
      p_request_id: 12, p_attempt_id: "00000000-0000-0000-0000-000000000012", p_queue_status: "failed", p_run_status: "error",
    }));
  });

  it("finishes an exact pre-execution skip without claiming successful work", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
    h.mockRunIndexerTouch.mockResolvedValue({ scopeKey: "tcoin:11142220", started: false, skipped: true, runStatus: "skipped" });
    await expect(executeClaimedStrictIndexerTouchRequest(strictOptions(rpc))).resolves.toMatchObject({ runStatus: "skipped" });
    expect(rpc).toHaveBeenCalledWith("finish_owned_touch_request_v1", expect.objectContaining({ p_queue_status: "completed", p_run_status: "skipped" }));
  });

  it("records and propagates a normal runStatus error instead of reporting completion", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
    h.mockRunIndexerTouch.mockResolvedValue({ scopeKey: "tcoin:11142220", started: true, skipped: false, runStatus: "error", error: "fixture failure" });
    await expect(executeClaimedStrictIndexerTouchRequest(strictOptions(rpc))).rejects.toThrow("reported failure");
    expect(rpc).toHaveBeenCalledWith("finish_owned_touch_request_v1", expect.objectContaining({ p_queue_status: "failed", p_run_status: "error" }));
  });
});
