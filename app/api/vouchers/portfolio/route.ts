import { proxyEdgeRequest } from "@shared/lib/edge/serverProxy";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const params = new URLSearchParams();
  const environment = (process.env.NEXT_PUBLIC_APP_ENVIRONMENT ?? "").trim().toLowerCase();
  const configuredCitySlug = (process.env.NEXT_PUBLIC_CITYCOIN ?? "tcoin").trim().toLowerCase();
  const requestedCitySlug = (url.searchParams.get("citySlug") ?? "").trim().toLowerCase();
  const requestedChainId = Number(url.searchParams.get("chainId") ?? "");
  const expectedChainId = environment === "production"
    ? 42220
    : ["local", "development", "staging"].includes(environment) && Number(process.env.NEXT_PUBLIC_TCOIN_READ_CHAIN_ID) === 11142220
      ? 11142220
      : null;
  if (expectedChainId == null) {
    return Response.json({ error: "Voucher reads are not configured for this environment." }, { status: 503 });
  }
  if (requestedChainId !== expectedChainId) {
    return Response.json({ error: "Voucher read chain does not match the configured environment." }, { status: 400 });
  }
  if (!configuredCitySlug || requestedCitySlug !== configuredCitySlug) {
    return Response.json({ error: "Voucher read city does not match the configured environment." }, { status: 400 });
  }

  params.set("chainId", String(expectedChainId));
  params.set("citySlug", configuredCitySlug);
  for (const key of ["wallet"]) {
    const value = url.searchParams.get(key);
    if (value) {
      params.set(key, value);
    }
  }

  const path = `/portfolio${params.size > 0 ? `?${params.toString()}` : ""}`;
  return proxyEdgeRequest({
    req,
    functionName: "voucher-runtime",
    path,
    method: "GET",
  });
}
