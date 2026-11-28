import { describe, expect, it, vi } from "vitest";
import { discoverTrackedPools, hasTokenOverlap } from "./pools";

describe("hasTokenOverlap", () => {
  it("returns true when pool tokens intersect city tokens", () => {
    expect(
      hasTokenOverlap(
        ["0x00000000000000000000000000000000000000AA"],
        ["0x00000000000000000000000000000000000000aa", "0x00000000000000000000000000000000000000bb"]
      )
    ).toBe(true);
  });

  it("returns false when there is no intersection", () => {
    expect(
      hasTokenOverlap(
        ["0x00000000000000000000000000000000000000AA"],
        ["0x00000000000000000000000000000000000000bb"]
      )
    ).toBe(false);
  });
});

describe("strict pool discovery", () => {
  it("uses an explicit empty list without global Sarafu or TorontoCoin registry reads", async () => {
    const builder: any = {
      select: vi.fn(), eq: vi.fn(), update: vi.fn(), in: vi.fn(), upsert: vi.fn(),
      then(resolve: (value: unknown) => void) { resolve({ data: [], error: null }); },
    };
    for (const method of ["select", "eq", "update", "in", "upsert"] as const) builder[method].mockReturnValue(builder);
    const client = { readContract: vi.fn() };
    const result = await discoverTrackedPools({
      supabase: { schema: vi.fn().mockReturnValue({ from: vi.fn().mockReturnValue(builder) }) } as never,
      client: client as never,
      cityContracts: { citySlug: "tcoin", cityVersion: 1, chainId: 11142220, contracts: { TCOIN: "0x0000000000000000000000000000000000000001" } },
      strictPoolAddresses: [],
    });
    expect(result).toMatchObject({ scannedPools: 0, activePools: [] });
    expect(client.readContract).not.toHaveBeenCalled();
  });
});
