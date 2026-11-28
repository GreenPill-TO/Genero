/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StrictIndexerProfile } from "@services/indexer/src/types";

const h = vi.hoisted(() => ({
  auth: vi.fn(), settings: vi.fn(), push: vi.fn(), getSession: vi.fn(), getUser: vi.fn(),
  enqueue: vi.fn(), claim: vi.fn(), complete: vi.fn(), worker: vi.fn(), externalAttempts: 0,
  status: vi.fn(),
}));
vi.mock("@shared/api/hooks/useAuth", () => ({ useAuth: () => h.auth() }));
vi.mock("@shared/hooks/useUserSettings", () => ({ useUserSettings: () => h.settings() }));
vi.mock("@shared/lib/supabase/client", () => ({ createClient: () => ({ auth: { getSession: h.getSession } }) }));
vi.mock("@shared/lib/supabase/server", () => ({ createClient: () => ({ auth: { getUser: h.getUser } }) }));
vi.mock("@shared/lib/supabase/bearerClient", () => ({ createBearerSupabaseClient: () => ({ rpc: h.enqueue }) }));
vi.mock("@services/indexer/src/touchQueue", async (load) => ({ ...(await load<typeof import("@services/indexer/src/touchQueue")>()), claimStrictIndexerTouchRequest: h.claim, completeIndexerTouchRequest: h.complete }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: h.push }), useSearchParams: () => ({ get: () => null }) }));
vi.mock("@shared/components/ErrorBoundary", () => ({ ErrorBoundary: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@shared/contexts/ModalContext", () => ({ useModal: () => ({ openModal: vi.fn(), closeModal: vi.fn() }) }));
vi.mock("@tcoin/wallet/components/landing-header", () => ({ LandingHeader: () => null }));
vi.mock("@tcoin/wallet/components/footer", () => ({ Footer: () => null }));
vi.mock("@tcoin/wallet/components/modals/SignInModal", () => ({ default: () => null }));
vi.mock("@tcoin/wallet/components/DashboardFooter", () => ({ DashboardFooter: () => null }));
vi.mock("@tcoin/wallet/components/dashboard/WalletHome", () => ({ WalletHome: ({ onOpenTransactionHistory, dataRevision }: { onOpenTransactionHistory: () => void; dataRevision: number }) => <><button onClick={onOpenTransactionHistory}>Open actual history</button><span data-testid="wallet-data-revision">balance revision {dataRevision}</span></> }));
vi.mock("@tcoin/wallet/components/dashboard/SimpleWalletHome", () => ({ SimpleWalletHome: () => <div>simple home</div> }));
vi.mock("@tcoin/wallet/components/dashboard/ContactsTab", () => ({ ContactsTab: () => null }));
vi.mock("@tcoin/wallet/components/dashboard/SendTab", () => ({ SendTab: () => null }));
vi.mock("@tcoin/wallet/components/dashboard/ReceiveTab", () => ({ ReceiveTab: () => null }));
vi.mock("@tcoin/wallet/components/dashboard/MoreTab", () => ({ MoreTab: () => null }));
vi.mock("@tcoin/wallet/components/dashboard/TransactionHistoryTab", () => ({ TransactionHistoryTab: () => <div>history</div> }));

import DashboardPage from "./page";
import HomePage from "../page";
import { POST } from "../../../api/indexer/touch/route";
import { handleIndexerWake } from "@services/indexer/src/wakeReceiver";

const profile: StrictIndexerProfile = {
  citySlug: "tcoin", chainId: 11142220, scopeKey: "tcoin:11142220", rpcUrl: "https://rpc.example.test/",
  cityVersion: 1, contracts: { TCOIN: "0x0000000000000000000000000000000000000001" }, poolAddresses: [], initialBlock: 0, maxBlocksPerRun: 10,
};
const claimed = {
  requestId: 88, scopeKey: profile.scopeKey, citySlug: "tcoin", chainId: 11142220, source: "next-api",
  requestedAt: "now", claimedAt: "now", attemptCount: 1, runAttemptId: "00000000-0000-0000-0000-000000000088",
};

function installFetch(options?: { firstWakeUnavailable?: boolean; statusFetch?: (init?: RequestInit) => Promise<Response> }) {
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url === "/api/indexer/touch") {
      return POST(new Request("http://wallet/api/indexer/touch", init));
    }
    if (url === "https://worker.example.test/wake") {
      h.externalAttempts += 1;
      if (options?.firstWakeUnavailable && h.externalAttempts === 1) throw new Error("receiver unavailable");
      return handleIndexerWake(new Request(url, init), {
        verifyBearer: vi.fn().mockResolvedValue(true), supabase: {} as never, client: {} as never,
        profile, runClaimedWorker: h.worker, appEnvironment: "staging", workerTimeoutMs: 240_000,
      });
    }
    if (url.startsWith("/api/indexer/status?requestId=")) {
      if (options?.statusFetch) return options.statusFetch(init);
      return Response.json(await h.status(), { status: 200 });
    }
    throw new Error(`Unexpected fetch target: ${url}`);
  }));
}

describe("actual wallet UI lazy indexer chain", () => {
  beforeEach(() => {
    Object.assign(process.env, { NEXT_PUBLIC_CITYCOIN: "tcoin", INDEXER_CHAIN_ID: "11142220", NEXT_PUBLIC_APP_ENVIRONMENT: "staging", INDEXER_WAKE_ENABLED: "true", INDEXER_WAKE_URL: "https://worker.example.test/wake" });
    h.auth.mockReturnValue({ isAuthenticated: true, isLoadingUser: false, error: null });
    h.settings.mockReturnValue({ bootstrap: { preferences: { experienceMode: "advanced" } }, isLoading: false });
    h.getSession.mockResolvedValue({ data: { session: { access_token: "user-bearer" } }, error: null });
    h.getUser.mockResolvedValue({ data: { user: { id: "user" } }, error: null });
    h.enqueue.mockReset(); h.claim.mockReset(); h.complete.mockReset(); h.worker.mockReset(); h.push.mockReset();
    h.status.mockReset();
    h.status.mockResolvedValue({ requestId: 88, scopeKey: profile.scopeKey, chainId: 11142220, status: "completed", runStatus: "success", completedAt: "2026-11-28T00:00:00Z" });
    h.externalAttempts = 0;
  });
  afterEach(() => { cleanup(); window.sessionStorage.clear(); vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("stays idle beyond old cooldowns through focus, visibility and passive auth changes", () => {
    vi.useFakeTimers(); installFetch();
    const view = render(<DashboardPage />);
    act(() => {
      vi.advanceTimersByTime(10 * 60 * 1000);
      window.dispatchEvent(new Event("focus"));
      document.dispatchEvent(new Event("visibilitychange"));
    });
    h.auth.mockReturnValue({ isAuthenticated: false, isLoadingUser: false, error: null });
    view.rerender(<DashboardPage />);
    h.auth.mockReturnValue({ isAuthenticated: true, isLoadingUser: false, error: null });
    view.rerender(<DashboardPage />);
    expect(h.enqueue).not.toHaveBeenCalled();
    expect(h.claim).not.toHaveBeenCalled();
    expect(h.worker).not.toHaveBeenCalled();
  });

  it("restarts an outstanding exact-status read after dashboard cleanup without losing revision", async () => {
    let statusCalls = 0;
    installFetch({
      statusFetch: async (init) => {
        statusCalls += 1;
        if (statusCalls === 1) {
          return new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
          });
        }
        return Response.json({ requestId: 88, scopeKey: profile.scopeKey, chainId: 11142220, status: "completed", runStatus: "success", completedAt: "2026-11-28T00:00:00Z" });
      },
    });
    window.sessionStorage.setItem("indexer-touch:receipt:v1", JSON.stringify({
      requestId: 88, scopeKey: profile.scopeKey, dispatchStatus: "accepted", queued: true, skipped: false,
    }));
    const firstDashboard = render(<DashboardPage />);
    await waitFor(() => expect(statusCalls).toBe(1));
    firstDashboard.unmount();
    render(<React.StrictMode><DashboardPage /></React.StrictMode>);
    await waitFor(() => expect(screen.getByTestId("wallet-data-revision").textContent).toContain("revision 1"));
    expect(statusCalls).toBeGreaterThanOrEqual(2);
  });

  it("coalesces actual Refresh and History actions into one effective job", async () => {
    let release!: () => void;
    h.worker.mockImplementation(() => new Promise<void>((resolve) => { release = resolve; }));
    h.enqueue.mockResolvedValue({ data: { scopeKey: profile.scopeKey, queued: true, skipped: false, requestId: 88 }, error: null });
    h.status
      .mockResolvedValueOnce({ requestId: 88, scopeKey: profile.scopeKey, chainId: 11142220, status: "running", runStatus: null, completedAt: null })
      .mockResolvedValue({ requestId: 88, scopeKey: profile.scopeKey, chainId: 11142220, status: "completed", runStatus: "success", completedAt: "2026-11-28T00:00:00Z" });
    h.claim.mockResolvedValue(claimed); installFetch();
    render(<DashboardPage />);
    fireEvent.click(screen.getByRole("button", { name: "Refresh wallet data" }));
    fireEvent.click(screen.getByRole("button", { name: "Open actual history" }));
    await waitFor(() => expect(h.worker).toHaveBeenCalledTimes(1));
    expect(h.enqueue).toHaveBeenCalledTimes(1);
    release();
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("refreshed"));
    expect(screen.getByTestId("wallet-data-revision").textContent).toContain("revision 1");
  });

  it("runs the same real chain from the authenticated Open my wallet entry action", async () => {
    h.enqueue.mockResolvedValue({ data: { scopeKey: profile.scopeKey, queued: true, skipped: false, requestId: 88 }, error: null });
    h.claim.mockResolvedValue(claimed); h.worker.mockResolvedValue(undefined); installFetch();
    render(<HomePage />);
    fireEvent.click(screen.getAllByRole("link", { name: "<open my wallet>" }).at(-1)!);
    await waitFor(() => expect(h.worker).toHaveBeenCalledTimes(1));
    expect(h.enqueue).toHaveBeenCalledTimes(1);
    expect(h.push).toHaveBeenCalledWith("/dashboard");
  });

  it("retries the existing queue immediately after an unavailable wake", async () => {
    h.enqueue
      .mockResolvedValueOnce({ data: { scopeKey: profile.scopeKey, queued: true, skipped: false, requestId: 88 }, error: null })
      .mockResolvedValueOnce({ data: { scopeKey: profile.scopeKey, queued: false, skipped: true, reason: "already_queued", requestId: 88 }, error: null });
    h.claim.mockResolvedValue(claimed); h.worker.mockResolvedValue(undefined); installFetch({ firstWakeUnavailable: true });
    render(<DashboardPage />);
    fireEvent.click(screen.getByRole("button", { name: "Refresh wallet data" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("queued"));
    fireEvent.click(screen.getByRole("button", { name: "Refresh wallet data" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("refreshed"));
    expect(h.enqueue).toHaveBeenCalledTimes(2);
    expect(h.worker).toHaveBeenCalledTimes(1);
  });
});
