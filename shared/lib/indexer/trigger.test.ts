/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ getSession: vi.fn() }));
vi.mock("@shared/lib/supabase/client", () => ({ createClient: () => ({ auth: { getSession: h.getSession } }) }));
import { triggerIndexerTouch } from "./trigger";

describe("triggerIndexerTouch", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    h.getSession.mockResolvedValue({ data: { session: { access_token: "access-token" } }, error: null });
  });

  it("coalesces concurrent deliberate clicks and permits a later explicit retry", async () => {
    let release!: (value: Response) => void;
    const fetchMock = vi.spyOn(window, "fetch").mockImplementation(() => new Promise((resolve) => { release = resolve; }));
    const first = triggerIndexerTouch({ citySlug: "tcoin" });
    const duplicate = triggerIndexerTouch({ citySlug: "tcoin" });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    release(new Response(JSON.stringify({ scopeKey: "tcoin:11142220", queued: true, skipped: false, dispatchStatus: "dispatched" }), { status: 202 }));
    await expect(Promise.all([first, duplicate])).resolves.toHaveLength(2);

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ scopeKey: "tcoin:11142220", queued: false, skipped: true, reason: "already_queued", dispatchStatus: "dispatched" }), { status: 200 }));
    await triggerIndexerTouch({ citySlug: "tcoin" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toMatchObject({ Authorization: "Bearer access-token" });
  });
});
