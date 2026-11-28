/** @vitest-environment node */
import { describe, expect, it } from "vitest";
import { resolveStrictIndexerProfile } from "./config";

const valid = {
  citySlug: "tcoin", chainId: 11142220, scopeKey: "tcoin:11142220", rpcUrl: "https://rpc.example.test",
  contracts: { TCOIN: "0x0000000000000000000000000000000000000001" }, poolAddresses: [],
};

function withFixtureCredentials(rawUrl: string) {
  const url = new URL(rawUrl);
  url.username = "fixture-user";
  url.password = "fixture-password";
  return url.toString();
}

describe("strict indexer profile", () => {
  it("accepts an explicit empty pool list without global fallback", () => {
    expect(resolveStrictIndexerProfile(JSON.stringify(valid))).toMatchObject({ chainId: 11142220, poolAddresses: [] });
  });

  it.each([
    [{ ...valid, chainId: 42220, scopeKey: "tcoin:42220" }, "Celo Sepolia"],
    [{ ...valid, rpcUrl: withFixtureCredentials("https://rpc.example.test") }, "credential-free"],
    [{ ...valid, contracts: { TCOIN: "0x0000000000000000000000000000000000000000" } }, "TCOIN"],
    [{ ...valid, poolAddresses: undefined }, "poolAddresses"],
  ])("rejects unsafe profile %#", (value, message) => {
    expect(() => resolveStrictIndexerProfile(JSON.stringify(value))).toThrow(message);
  });
});
