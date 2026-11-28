import type { SupabaseClient } from "@supabase/supabase-js";
import type { PublicClient } from "viem";
import { claimStrictIndexerTouchRequest, completeIndexerTouchRequest, type ClaimedIndexerTouchRequest } from "./touchQueue";
import type { StrictIndexerProfile } from "./types";

export type WakeReceiverDependencies = {
  verifyBearer: (bearer: string) => Promise<boolean>;
  supabase: SupabaseClient<any, any, any>;
  client: PublicClient;
  profile: StrictIndexerProfile;
  runClaimedWorker: (request: ClaimedIndexerTouchRequest, profile: StrictIndexerProfile) => Promise<void>;
  appEnvironment: string;
};

function bearerFromRequest(request: Request) {
  const value = request.headers.get("authorization")?.trim() ?? "";
  return /^Bearer\s+\S+$/i.test(value) ? value.replace(/^Bearer\s+/i, "") : null;
}

export async function handleIndexerWake(request: Request, dependencies: WakeReceiverDependencies) {
  if (request.method !== "POST") return new Response(null, { status: 405 });
  if (dependencies.appEnvironment.trim().toLowerCase() === "production") {
    return Response.json({ error: "Production wake is disabled." }, { status: 403 });
  }
  const bearer = bearerFromRequest(request);
  if (!bearer || !(await dependencies.verifyBearer(bearer))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  let body: { scopeKey?: string; chainId?: number };
  try {
    body = (await request.json()) as { scopeKey?: string; chainId?: number };
  } catch {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }
  if (body.scopeKey !== dependencies.profile.scopeKey || Number(body.chainId) !== dependencies.profile.chainId) {
    return Response.json({ error: "Wake scope is unavailable." }, { status: 409 });
  }

  const claimed = await claimStrictIndexerTouchRequest({
    supabase: dependencies.supabase,
    client: dependencies.client,
    profile: dependencies.profile,
  });
  if (!claimed) return Response.json({ status: "idle" }, { status: 200 });
  try {
    await dependencies.runClaimedWorker(claimed, dependencies.profile);
    return Response.json({ status: "completed", requestId: claimed.requestId }, { status: 200 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Strict worker failed.";
    try {
      await completeIndexerTouchRequest({ supabase: dependencies.supabase, requestId: claimed.requestId, status: "failed", runStatus: "error", error: message });
    } catch {
      // The child may already have recorded its own terminal failure.
    }
    return Response.json({ status: "unavailable", requestId: claimed.requestId }, { status: 503 });
  }
}
