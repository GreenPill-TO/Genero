"use client";

import { useCallback } from "react";
import { observeIndexerTouchRequest, triggerIndexerTouch } from "@shared/lib/indexer/trigger";

export function useIndexerTrigger(options?: {
  citySlug?: string;
  enabled?: boolean;
}) {
  const enabled = options?.enabled ?? true;

  const touch = useCallback(async () => {
    if (!enabled) {
      return {
        scopeKey: options?.citySlug ?? "tcoin",
        started: false,
        queued: false,
        skipped: true,
        dispatchStatus: "not_requested" as const,
        reason: "disabled",
      };
    }
    return triggerIndexerTouch({ citySlug: options?.citySlug });
  }, [enabled, options?.citySlug]);

  return {
    triggerNow: touch,
    observeRequest: observeIndexerTouchRequest,
  };
}
