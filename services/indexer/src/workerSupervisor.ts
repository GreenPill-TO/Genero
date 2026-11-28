import { spawn, type ChildProcess } from "node:child_process";
import path from "node:path";
import type { ClaimedIndexerTouchRequest } from "./touchQueue";
import type { StrictIndexerProfile } from "./types";

type ChildLike = Pick<ChildProcess, "once" | "kill" | "exitCode">;

export class WorkerDeadlineError extends Error {
  constructor(timeoutMs: number) {
    super(`Strict indexer worker exceeded its ${timeoutMs}ms deadline and was terminated.`);
    this.name = "WorkerDeadlineError";
  }
}

export async function waitForChildWithDeadline(child: ChildLike, timeoutMs: number): Promise<void> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new Error("Worker timeout must be positive.");
  if (child.exitCode !== null) {
    if (child.exitCode !== 0) throw new Error("Strict indexer worker exited unsuccessfully.");
    return;
  }
  await new Promise<void>((resolve, reject) => {
    let timedOut = false;
    let killTimer: ReturnType<typeof setTimeout> | undefined;
    const deadline = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
      killTimer = setTimeout(() => child.kill("SIGKILL"), 5_000);
    }, timeoutMs);
    child.once("exit", (code) => {
      clearTimeout(deadline);
      if (killTimer) clearTimeout(killTimer);
      if (timedOut) reject(new WorkerDeadlineError(timeoutMs));
      else if (code === 0) resolve();
      else reject(new Error("Strict indexer worker exited unsuccessfully."));
    });
    child.once("error", () => {
      clearTimeout(deadline);
      if (killTimer) clearTimeout(killTimer);
      reject(new Error("Strict indexer worker could not be started."));
    });
  });
}

export async function superviseStrictWorkerChild(options: {
  request: ClaimedIndexerTouchRequest;
  profile: StrictIndexerProfile;
  timeoutMs: number;
  spawnImpl?: typeof spawn;
}) {
  const childScript = path.resolve(process.cwd(), "scripts/indexer-strict-touch-child.ts");
  const child = (options.spawnImpl ?? spawn)(process.execPath, ["--import", "tsx", childScript, JSON.stringify(options.request)], {
    cwd: process.cwd(),
    env: { ...process.env, INDEXER_STRICT_PROFILE_JSON: JSON.stringify(options.profile) },
    stdio: ["ignore", "ignore", "ignore"],
  });
  await waitForChildWithDeadline(child, options.timeoutMs);
}
