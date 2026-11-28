/** @vitest-environment jsdom */
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useVoucherPortfolio } from "./useVoucherPortfolio";

describe("useVoucherPortfolio chain scope", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    process.env.NEXT_PUBLIC_APP_ENVIRONMENT = "staging";
    process.env.NEXT_PUBLIC_TCOIN_READ_CHAIN_ID = "11142220";
  });

  it("sends the configured Celo Sepolia city and chain on completion-driven refresh", async () => {
    const fetchMock = vi.spyOn(window, "fetch").mockImplementation(async () => Response.json({ portfolio: { chainId: 11142220 } }));
    const { result, rerender } = renderHook(({ revision }) => useVoucherPortfolio({ citySlug: "tcoin", enabled: true, dataRevision: revision }), { initialProps: { revision: 0 } });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("citySlug=tcoin&chainId=11142220");
    rerender({ revision: 1 });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(result.current.error).toBeNull();
  });

  it("fails closed before fetch when the non-Production read chain is missing or mismatched", async () => {
    process.env.NEXT_PUBLIC_TCOIN_READ_CHAIN_ID = "42220";
    const fetchMock = vi.spyOn(window, "fetch");
    const { result } = renderHook(() => useVoucherPortfolio({ enabled: true, dataRevision: 1 }));
    await waitFor(() => expect(result.current.error).toContain("Celo Sepolia"));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps the legacy Production portfolio chain explicit", async () => {
    process.env.NEXT_PUBLIC_APP_ENVIRONMENT = "production";
    const fetchMock = vi.spyOn(window, "fetch").mockResolvedValue(Response.json({ portfolio: { chainId: 42220 } }));
    renderHook(() => useVoucherPortfolio({ enabled: true }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("chainId=42220");
  });
});
