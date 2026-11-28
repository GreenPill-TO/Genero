/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ getSession: vi.fn() }));
vi.mock("@shared/lib/supabase/client", () => ({ createClient: () => ({ auth: { getSession: h.getSession } }) }));
import { observeIndexerTouchRequest, triggerIndexerTouch } from "./trigger";

describe("triggerIndexerTouch", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    h.getSession.mockReset().mockResolvedValue({ data: { session: { access_token: "access-token" } }, error: null });
  });

  it("shares an exact observation and stops after its terminal receipt", async () => {
    const fetchMock = vi.spyOn(window, "fetch").mockImplementation(async () => Response.json({
      requestId: 12, scopeKey: "tcoin:11142220", chainId: 11142220,
      status: "completed", runStatus: "success", completedAt: "now",
    }));
    const options = { requestId: 12, scopeKey: "tcoin:11142220", intervalMs: 1 };
    const [first, duplicate] = await Promise.all([observeIndexerTouchRequest(options), observeIndexerTouchRequest(options)]);
    expect(first.runStatus).toBe("success");
    expect(duplicate).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects a status receipt from a different request instead of refreshing data", async () => {
    vi.spyOn(window, "fetch").mockResolvedValue(Response.json({
      requestId: 99, scopeKey: "tcoin:11142220", chainId: 11142220,
      status: "completed", runStatus: "success", completedAt: "now",
    }));
    await expect(observeIndexerTouchRequest({ requestId: 12, scopeKey: "tcoin:11142220" }))
      .rejects.toThrow("did not match its receipt");
  });

  it("does not let one cancelled subscriber poison another subscriber to the same receipt", async () => {
    let release!: (response: Response) => void;
    const fetchMock = vi.spyOn(window, "fetch").mockImplementation(() => new Promise<Response>((resolve) => { release = resolve; }));
    const firstController = new AbortController();
    const secondController = new AbortController();
    const options = { requestId: 12, scopeKey: "tcoin:11142220" };
    const first = observeIndexerTouchRequest({ ...options, signal: firstController.signal });
    const second = observeIndexerTouchRequest({ ...options, signal: secondController.signal });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    firstController.abort();
    await expect(first).rejects.toMatchObject({ name: "AbortError" });
    release(Response.json({ requestId: 12, scopeKey: "tcoin:11142220", chainId: 11142220, status: "completed", runStatus: "success", completedAt: "now" }));
    await expect(second).resolves.toMatchObject({ runStatus: "success" });
  });

  it("lets two authenticated participants observe the same coalesced job to completion", async () => {
    h.getSession
      .mockResolvedValueOnce({ data: { session: { access_token: "user-a-token" } }, error: null })
      .mockResolvedValueOnce({ data: { session: { access_token: "user-b-token" } }, error: null });
    const fetchMock = vi.spyOn(window, "fetch").mockImplementation(async () => Response.json({
      requestId: 12, scopeKey: "tcoin:11142220", chainId: 11142220,
      status: "completed", runStatus: "success", completedAt: "now",
    }));
    const options = { requestId: 12, scopeKey: "tcoin:11142220" };
    await expect(observeIndexerTouchRequest(options)).resolves.toMatchObject({ runStatus: "success" });
    await expect(observeIndexerTouchRequest(options)).resolves.toMatchObject({ runStatus: "success" });
    expect(fetchMock).toHaveBeenNthCalledWith(1, expect.any(String), expect.objectContaining({ headers: expect.objectContaining({ Authorization: "Bearer user-a-token" }) }));
    expect(fetchMock).toHaveBeenNthCalledWith(2, expect.any(String), expect.objectContaining({ headers: expect.objectContaining({ Authorization: "Bearer user-b-token" }) }));
  });

  it("coalesces concurrent deliberate clicks and permits a later explicit retry", async () => {
    let release!: (value: Response) => void;
    const fetchMock = vi.spyOn(window, "fetch").mockImplementation(() => new Promise((resolve) => { release = resolve; }));
    const first = triggerIndexerTouch({ citySlug: "tcoin" });
    const duplicate = triggerIndexerTouch({ citySlug: "tcoin" });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    release(new Response(JSON.stringify({ scopeKey: "tcoin:11142220", queued: true, skipped: false, dispatchStatus: "accepted" }), { status: 202 }));
    await expect(Promise.all([first, duplicate])).resolves.toHaveLength(2);

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ scopeKey: "tcoin:11142220", queued: false, skipped: true, reason: "already_queued", dispatchStatus: "accepted" }), { status: 200 }));
    await triggerIndexerTouch({ citySlug: "tcoin" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toMatchObject({ Authorization: "Bearer access-token" });
  });
});
