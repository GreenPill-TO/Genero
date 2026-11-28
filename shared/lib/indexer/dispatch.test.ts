/** @vitest-environment node */
import { describe, expect, it, vi } from "vitest";
import { dispatchIndexerWake, resolveWakeDispatchConfig } from "./dispatch";

const baseEnv = {
  INDEXER_WAKE_ENABLED: "true",
  INDEXER_WAKE_URL: "https://worker.example.test/wake",
  INDEXER_CHAIN_ID: "11142220",
  NEXT_PUBLIC_APP_ENVIRONMENT: "staging",
} as unknown as NodeJS.ProcessEnv;

function withFixtureCredentials(rawUrl: string) {
  const url = new URL(rawUrl);
  url.username = "fixture-user";
  url.password = "fixture-password";
  return url.toString();
}

describe("indexer wake dispatch", () => {
  it("is disabled for unknown/Production environments and credential-bearing targets", () => {
    expect(resolveWakeDispatchConfig({ ...baseEnv, NEXT_PUBLIC_APP_ENVIRONMENT: "" }).enabled).toBe(false);
    expect(resolveWakeDispatchConfig({ ...baseEnv, NEXT_PUBLIC_APP_ENVIRONMENT: "production" }).enabled).toBe(false);
    expect(resolveWakeDispatchConfig({ ...baseEnv, INDEXER_WAKE_URL: withFixtureCredentials("https://worker.example.test") }).enabled).toBe(false);
  });

  it("forwards the caller bearer only to the configured target and refuses redirects", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(Response.json({ status: "accepted", requestId: 12, scopeKey: "tcoin:11142220", chainId: 11142220 }, { status: 202 }));
    await expect(dispatchIndexerWake({ bearer: "caller-jwt", scopeKey: "tcoin:11142220", requestId: 12, fetchImpl, env: baseEnv })).resolves.toMatchObject({ dispatchStatus: "accepted" });
    expect(fetchImpl).toHaveBeenCalledWith("https://worker.example.test/wake", expect.objectContaining({ redirect: "error", headers: expect.objectContaining({ Authorization: "Bearer caller-jwt" }) }));
  });
});
