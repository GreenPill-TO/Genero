import http from "node:http";
import { createClient } from "@supabase/supabase-js";
import { createPublicClient, http as viemHttp } from "viem";
import { loadRepoEnv } from "./load-repo-env.ts";
import { createServiceRoleClientCore } from "../shared/lib/supabase/serviceRoleCore.ts";
import { resolveStrictIndexerProfile } from "../services/indexer/src/config.ts";
import { handleIndexerWake } from "../services/indexer/src/wakeReceiver.ts";
import { superviseStrictWorkerChild } from "../services/indexer/src/workerSupervisor.ts";

loadRepoEnv();
const profile = resolveStrictIndexerProfile();
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
if (!supabaseUrl || !publishableKey) throw new Error("Supabase verifier configuration is required.");
const verifier = createClient(supabaseUrl, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
const supabase = createServiceRoleClientCore({ context: "indexer wake receiver" });
const client = createPublicClient({ transport: viemHttp(profile.rpcUrl) });
const timeoutMs = Number(process.env.INDEXER_TOUCH_WORKER_TIMEOUT_MS ?? 240_000);
const port = Number(process.env.INDEXER_WAKE_PORT ?? 8789);

http.createServer(async (incoming, outgoing) => {
  const chunks: Buffer[] = [];
  for await (const chunk of incoming) chunks.push(Buffer.from(chunk));
  const request = new Request(`http://127.0.0.1:${port}${incoming.url ?? "/"}`, {
    method: incoming.method,
    headers: incoming.headers as HeadersInit,
    body: incoming.method === "GET" || incoming.method === "HEAD" ? undefined : Buffer.concat(chunks),
  });
  const response = await handleIndexerWake(request, {
    verifyBearer: async (bearer) => Boolean((await verifier.auth.getUser(bearer)).data.user),
    supabase, client, profile,
    appEnvironment: process.env.NEXT_PUBLIC_APP_ENVIRONMENT ?? "",
    runClaimedWorker: (claimed, strictProfile) => superviseStrictWorkerChild({ request: claimed, profile: strictProfile, timeoutMs }),
  });
  outgoing.statusCode = response.status;
  response.headers.forEach((value, key) => outgoing.setHeader(key, value));
  outgoing.end(Buffer.from(await response.arrayBuffer()));
}).listen(port, "127.0.0.1");
