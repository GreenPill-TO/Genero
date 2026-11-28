import { NextResponse } from "next/server";
import { createClient } from "@shared/lib/supabase/server";
import { CELO_SEPOLIA_CHAIN_ID, dispatchIndexerWake } from "@shared/lib/indexer/dispatch";
import { createBearerSupabaseClient } from "@shared/lib/supabase/bearerClient";

const DEFAULT_CITY_SLUG = "tcoin";

function normaliseCitySlug(value?: string | null) {
  const trimmed = value?.trim().toLowerCase();
  if (!trimmed || trimmed === "undefined") {
    return "";
  }

  return trimmed;
}

function getConfiguredCitySlug() {
  return normaliseCitySlug(process.env.NEXT_PUBLIC_CITYCOIN) || DEFAULT_CITY_SLUG;
}

function getConfiguredChainId() {
  const parsed = Number(process.env.INDEXER_CHAIN_ID ?? "");
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function readBearer(req: Request) {
  const value = req.headers.get("authorization")?.trim() ?? "";
  return /^Bearer\s+\S+$/i.test(value) ? value.replace(/^Bearer\s+/i, "") : null;
}

function getSafeIndexerTouchError(error: unknown) {
  const message = error instanceof Error ? error.message : "Unexpected indexer touch error";
  if (
    message.includes("NEXT_PUBLIC_SUPABASE_URL") ||
    message.includes("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY") ||
    message.includes("SUPABASE_SERVICE_ROLE_KEY")
  ) {
    return "Indexer touch is not configured for this environment.";
  }
  return "Unexpected indexer touch error";
}

export async function POST(req: Request) {
  try {
    const supabase = createClient();
    const bearer = readBearer(req);
    if (!bearer) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser(bearer);

    if (userError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let body: { citySlug?: string } = {};
    try {
      body = (await req.json()) as { citySlug?: string };
    } catch {
      body = {};
    }

    const configuredCitySlug = getConfiguredCitySlug();
    const configuredChainId = getConfiguredChainId();
    if (configuredChainId !== CELO_SEPOLIA_CHAIN_ID) {
      return NextResponse.json(
        { error: "Wallet refresh is unavailable until Celo Sepolia is configured." },
        { status: 503 }
      );
    }
    const requestedCitySlug = normaliseCitySlug(body.citySlug) || configuredCitySlug;
    if (requestedCitySlug !== configuredCitySlug) {
      return NextResponse.json(
        {
          error: `Indexer touch only supports the configured city scope "${configuredCitySlug}".`,
        },
        { status: 400 }
      );
    }

    const bearerClient = createBearerSupabaseClient(bearer);
    const { data, error } = await bearerClient.rpc("request_indexer_touch_v1", {
      p_city_slug: requestedCitySlug,
      p_chain_id: configuredChainId,
      p_source: "next-api",
    });

    if (error) {
      throw new Error(error.message);
    }

    const result = (data ?? {}) as {
      scopeKey?: string;
      runStatus?: string;
      queued?: boolean;
      skipped?: boolean;
      reason?: string;
      nextEligibleAt?: string;
      requestId?: number;
      requestedAt?: string;
    };

    const payload = {
      scopeKey: result.scopeKey ?? `${requestedCitySlug}:${configuredChainId}`,
      started: false,
      queued: Boolean(result.queued),
      skipped: Boolean(result.skipped),
      reason: result.reason,
      nextEligibleAt: result.nextEligibleAt,
      requestId: result.requestId,
      requestedAt: result.requestedAt,
      runStatus: result.runStatus,
    };

    const shouldWake = result.queued || result.reason === "already_queued" || result.reason === "already_running";
    const dispatch = shouldWake
      ? await dispatchIndexerWake({ bearer, scopeKey: payload.scopeKey, requestId: result.requestId })
      : { dispatchStatus: "not_requested" as const, reason: result.reason };

    return NextResponse.json(
      {
        ...payload,
        started: dispatch.dispatchStatus === "accepted",
        dispatchStatus: dispatch.dispatchStatus,
        reason: dispatch.reason ?? payload.reason,
      },
      { status: result.queued ? 202 : 200 }
    );
  } catch (error) {
    return NextResponse.json({ error: getSafeIndexerTouchError(error) }, { status: 500 });
  }
}
