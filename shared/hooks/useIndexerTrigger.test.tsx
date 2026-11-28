/** @vitest-environment jsdom */
import React from "react";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const trigger = vi.hoisted(() => vi.fn());
vi.mock("@shared/lib/indexer/trigger", async (load) => ({
  ...(await load<typeof import("@shared/lib/indexer/trigger")>()),
  triggerIndexerTouch: trigger,
}));
import { useIndexerTrigger } from "./useIndexerTrigger";

describe("useIndexerTrigger", () => {
  it("stays idle through old heartbeat windows, focus and visibility events", () => {
    vi.useFakeTimers();
    renderHook(() => useIndexerTrigger({ enabled: true, citySlug: "tcoin" }));
    act(() => {
      vi.advanceTimersByTime(10 * 60 * 1000);
      window.dispatchEvent(new Event("focus"));
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(trigger).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});
