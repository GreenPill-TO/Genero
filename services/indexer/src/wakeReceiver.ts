import type { SupabaseClient } from "@supabase/supabase-js";
import type { PublicClient } from "viem";
import { claimStrictIndexerTouchRequest, completeIndexerTouchRequest, type ClaimedIndexerTouchRequest } from "./touchQueue";
import { recoverOwnedRun } from "./state/runControl";
import type { StrictIndexerProfile } from "./types";
import { validateWorkerTimeoutMs } from "./workerSupervisor";
import type { IncomingMessage, ServerResponse } from "node:http";

export type WakeReceiverDependencies = {
  verifyBearer: (bearer: string) => Promise<boolean>;
  supabase: SupabaseClient<any, any, any>;
  client: PublicClient;
  profile: StrictIndexerProfile;
  runClaimedWorker: (request: ClaimedIndexerTouchRequest, profile: StrictIndexerProfile) => Promise<void>;
  appEnvironment: string;
  workerTimeoutMs: number;
};

function bearerFromRequest(request: Request) {
  const value = request.headers.get("authorization")?.trim() ?? "";
  return /^Bearer\s+\S+$/i.test(value) ? value.replace(/^Bearer\s+/i, "") : null;
}

export async function handleIndexerWake(request: Request, dependencies: WakeReceiverDependencies) {
  try {
    if (request.method !== "POST") return new Response(null, { status: 405 });
    const appEnvironment = dependencies.appEnvironment.trim().toLowerCase();
    if (!["local", "development", "staging"].includes(appEnvironment)) {
      return Response.json({ error: "Wake environment is unavailable." }, { status: 403 });
    }
    validateWorkerTimeoutMs(dependencies.workerTimeoutMs);
    const bearer = bearerFromRequest(request);
    if (!bearer || !(await dependencies.verifyBearer(bearer))) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: "Invalid request." }, { status: 400 });
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return Response.json({ error: "Invalid request." }, { status: 400 });
    }
    const value = body as Record<string, unknown>;
    if (value.scopeKey !== dependencies.profile.scopeKey || Number(value.chainId) !== dependencies.profile.chainId) {
      return Response.json({ error: "Wake scope is unavailable." }, { status: 409 });
    }

    const claimed = await claimStrictIndexerTouchRequest({
      supabase: dependencies.supabase, client: dependencies.client, profile: dependencies.profile,
    });
    if (!claimed) return Response.json({ status: "idle" }, { status: 200 });
    try {
      await dependencies.runClaimedWorker(claimed, dependencies.profile);
      return Response.json({ status: "completed", requestId: claimed.requestId }, { status: 200 });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Strict worker failed.";
      if (claimed.runAttemptId) {
        try {
          await recoverOwnedRun({ supabase: dependencies.supabase, scopeKey: claimed.scopeKey, runAttemptId: claimed.runAttemptId, errorMessage: message });
        } catch {
          // Safe response containment; exact owned recovery remains visible in queue health.
        }
      }
      try {
        await completeIndexerTouchRequest({ supabase: dependencies.supabase, requestId: claimed.requestId, status: "failed", runStatus: "error", error: message });
      } catch {
        // The child may already have recorded its own terminal failure.
      }
      return Response.json({ status: "unavailable", requestId: claimed.requestId }, { status: 503 });
    }
  } catch {
    return Response.json({ error: "Wake request unavailable." }, { status: 503 });
  }
}

export function createIndexerWakeNodeHandler(dependencies: WakeReceiverDependencies) {
  return async (incoming: IncomingMessage, outgoing: ServerResponse) => {
    try {
      const chunks: Buffer[] = [];
      for await (const chunk of incoming) chunks.push(Buffer.from(chunk));
      const request = new Request(`http://127.0.0.1${incoming.url ?? "/"}`, {
        method: incoming.method, headers: incoming.headers as HeadersInit,
        body: incoming.method === "GET" || incoming.method === "HEAD" ? undefined : Buffer.concat(chunks),
      });
      const response = await handleIndexerWake(request, dependencies);
      outgoing.statusCode = response.status;
      response.headers.forEach((value, key) => outgoing.setHeader(key, value));
      outgoing.end(Buffer.from(await response.arrayBuffer()));
    } catch {
      if (!outgoing.headersSent) outgoing.statusCode = 503;
      outgoing.end(JSON.stringify({ error: "Wake request unavailable." }));
    }
  };
}
