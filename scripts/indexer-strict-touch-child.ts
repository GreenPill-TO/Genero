import { createPublicClient, http } from "viem";
import { loadRepoEnv } from "./load-repo-env.ts";
import { createServiceRoleClientCore } from "../shared/lib/supabase/serviceRoleCore.ts";
import { resolveStrictIndexerProfile } from "../services/indexer/src/config.ts";
import { executeClaimedStrictIndexerTouchRequest, type ClaimedIndexerTouchRequest } from "../services/indexer/src/touchQueue.ts";

loadRepoEnv();
async function main() {
  const request = JSON.parse(process.argv[2] ?? "null") as ClaimedIndexerTouchRequest | null;
  if (!request) throw new Error("A claimed request is required.");
  const profile = resolveStrictIndexerProfile();
  await executeClaimedStrictIndexerTouchRequest({
    supabase: createServiceRoleClientCore({ context: "strict indexer child" }),
    client: createPublicClient({ transport: http(profile.rpcUrl) }),
    profile,
    request,
  });
}
main().then(() => process.exit(0)).catch(() => process.exit(1));
