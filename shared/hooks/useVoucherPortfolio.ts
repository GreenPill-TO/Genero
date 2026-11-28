"use client";

import { useCallback, useEffect, useState } from "react";
import type { VoucherPortfolio } from "@shared/lib/vouchers/types";

function resolveVoucherReadChainId(explicitChainId?: number) {
  const environment = (process.env.NEXT_PUBLIC_APP_ENVIRONMENT ?? "").trim().toLowerCase();
  if (environment === "production") return explicitChainId ?? 42220;
  if (!["local", "development", "staging"].includes(environment)) return null;
  const configured = Number(process.env.NEXT_PUBLIC_TCOIN_READ_CHAIN_ID ?? "");
  if (configured !== 11142220 || (explicitChainId != null && explicitChainId !== configured)) return null;
  return configured;
}

export function useVoucherPortfolio(options?: { citySlug?: string; chainId?: number; enabled?: boolean; dataRevision?: number }) {
  const citySlug = options?.citySlug ?? "tcoin";
  const enabled = options?.enabled ?? true;
  const dataRevision = options?.dataRevision ?? 0;

  const [portfolio, setPortfolio] = useState<VoucherPortfolio | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    void dataRevision;
    if (!enabled) {
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const chainId = resolveVoucherReadChainId(options?.chainId);
      if (!chainId) throw new Error("Celo Sepolia voucher reads are not configured.");
      const params = new URLSearchParams({ citySlug, chainId: String(chainId) });
      const response = await fetch(`/api/vouchers/portfolio?${params.toString()}`, {
        credentials: "include",
      });

      const body = await response.json();
      if (!response.ok) {
        throw new Error(typeof body?.error === "string" ? body.error : "Failed to load voucher portfolio.");
      }

      setPortfolio((body?.portfolio ?? null) as VoucherPortfolio | null);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to load voucher portfolio.";
      setError(message);
      setPortfolio(null);
    } finally {
      setLoading(false);
    }
  }, [citySlug, dataRevision, enabled, options?.chainId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return {
    portfolio,
    loading,
    error,
    refresh,
  };
}
