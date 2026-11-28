/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from "vitest";

const proxy = vi.hoisted(() => vi.fn());
vi.mock("@shared/lib/edge/serverProxy", () => ({ proxyEdgeRequest: proxy }));
import { GET } from "./route";

describe("GET /api/vouchers/portfolio chain scope", () => {
  beforeEach(() => {
    proxy.mockReset().mockResolvedValue(Response.json({ ok: true }));
    process.env.NEXT_PUBLIC_APP_ENVIRONMENT = "staging";
    process.env.NEXT_PUBLIC_TCOIN_READ_CHAIN_ID = "11142220";
    process.env.NEXT_PUBLIC_CITYCOIN = "tcoin";
  });

  it("forwards the configured Celo Sepolia city and chain to the Edge boundary", async () => {
    const response = await GET(new Request("http://wallet/api/vouchers/portfolio?citySlug=tcoin&chainId=11142220"));
    expect(response.status).toBe(200);
    expect(proxy).toHaveBeenCalledWith(expect.objectContaining({ path: "/portfolio?chainId=11142220&citySlug=tcoin" }));
  });

  it("rejects missing or mismatched non-Production chain before the Edge call", async () => {
    expect((await GET(new Request("http://wallet/api/vouchers/portfolio?citySlug=tcoin"))).status).toBe(400);
    expect((await GET(new Request("http://wallet/api/vouchers/portfolio?citySlug=tcoin&chainId=42220"))).status).toBe(400);
    expect(proxy).not.toHaveBeenCalled();
  });

  it("preserves the explicit legacy Production chain", async () => {
    process.env.NEXT_PUBLIC_APP_ENVIRONMENT = "production";
    const response = await GET(new Request("http://wallet/api/vouchers/portfolio?citySlug=tcoin&chainId=42220"));
    expect(response.status).toBe(200);
    expect(proxy).toHaveBeenCalledWith(expect.objectContaining({ path: "/portfolio?chainId=42220&citySlug=tcoin" }));
  });
});
