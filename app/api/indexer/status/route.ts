import { NextResponse } from "next/server";
import { createClient } from "@shared/lib/supabase/server";
import { isLocalOrDevelopmentEnvironment } from "@shared/lib/bia/apiAuth";
import { getIndexerScopeStatusReadModel } from "@shared/lib/indexer/statusReadModel";
import { createBearerSupabaseClient } from "@shared/lib/supabase/bearerClient";

function bearerFromRequest(req: Request) {
  const value = req.headers.get("authorization")?.trim() ?? "";
  return /^Bearer\s+\S+$/i.test(value) ? value.replace(/^Bearer\s+/i, "") : null;
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const requestIdValue = searchParams.get("requestId");
    if (requestIdValue !== null) {
      const requestId = Number(requestIdValue);
      const bearer = bearerFromRequest(req);
      if (!Number.isInteger(requestId) || requestId <= 0) {
        return NextResponse.json({ error: "Invalid request." }, { status: 400 });
      }
      if (!bearer) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      const verifier = createClient();
      const { data: { user }, error: userError } = await verifier.auth.getUser(bearer);
      if (userError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      const { data, error } = await createBearerSupabaseClient(bearer).rpc(
        "indexer_touch_request_status_v1", { p_request_id: requestId },
      );
      if (error) return NextResponse.json({ error: "Wallet refresh status unavailable." }, { status: 503 });
      if (!data) return NextResponse.json({ error: "Wallet refresh request not found." }, { status: 404 });
      return NextResponse.json(data);
    }
    const supabase = createClient();
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if ((userError || !user) && !isLocalOrDevelopmentEnvironment()) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const citySlug = searchParams.get("citySlug") ?? undefined;

    const status = await getIndexerScopeStatusReadModel({
      supabase,
      citySlug,
    });

    return NextResponse.json(status);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected indexer status error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
