// @ts-nocheck
import { useState, useEffect, useCallback } from "react";
import { createPublicClient, formatUnits, http, type Address } from "viem";
import { tokenAbi } from "./abi";
import {
  getActiveCityContracts,
  getRpcUrlForChainId,
} from "@shared/lib/contracts/cityContracts";
import {
  getTorontoCoinRuntimeConfig,
  TORONTOCOIN_RUNTIME,
} from "@shared/lib/contracts/torontocoinRuntime";

const publicClientCache = new Map<string, ReturnType<typeof createPublicClient>>();

function getCachedPublicClient(chainId: number, rpcUrl: string) {
  const cacheKey = `${chainId}:${rpcUrl}`;
  const cached = publicClientCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const client = createPublicClient({
    transport: http(rpcUrl),
  });
  publicClientCache.set(cacheKey, client);
  return client;
}

function normaliseWalletAddress(value: string): Address {
  return value as Address;
}

async function resolveBalanceReadProfile() {
  const environment = (process.env.NEXT_PUBLIC_APP_ENVIRONMENT ?? "").trim().toLowerCase();
  if (environment === "production") {
    const runtime = getTorontoCoinRuntimeConfig({
      citySlug: process.env.NEXT_PUBLIC_CITYCOIN ?? "tcoin",
      chainId: TORONTOCOIN_RUNTIME.chainId,
    });
    if (runtime) return { tokenAddress: runtime.cplTcoin.address, rpcUrl: runtime.rpcUrl, chainId: runtime.chainId, tokenDecimals: runtime.cplTcoin.decimals, verifyChain: false };
    const activeContracts = await getActiveCityContracts();
    return { tokenAddress: activeContracts.contracts.TCOIN, chainId: activeContracts.chainId, rpcUrl: getRpcUrlForChainId(activeContracts.chainId), tokenDecimals: 18, verifyChain: false };
  }
  if (!["local", "development", "staging"].includes(environment)) return null;
  const chainId = Number(process.env.NEXT_PUBLIC_TCOIN_READ_CHAIN_ID ?? "");
  const tokenAddress = (process.env.NEXT_PUBLIC_TCOIN_READ_TOKEN_ADDRESS ?? "").trim();
  const rpcValue = (process.env.NEXT_PUBLIC_TCOIN_READ_RPC_URL ?? "").trim();
  if (chainId !== 11142220 || !/^0x[0-9a-fA-F]{40}$/.test(tokenAddress) || /^0x0{40}$/i.test(tokenAddress)) return null;
  try {
    const rpc = new URL(rpcValue);
    if ((rpc.protocol !== "https:" && !["127.0.0.1", "localhost"].includes(rpc.hostname)) || rpc.username || rpc.password) return null;
    return { tokenAddress, rpcUrl: rpc.toString(), chainId, tokenDecimals: 6, verifyChain: true };
  } catch { return null; }
}

export const useTokenBalance = (walletAddress: string | null, options?: { dataRevision?: number }) => {
  const dataRevision = options?.dataRevision ?? 0;
  const [balance, setBalance] = useState<string>("0");
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const fetchBalance = useCallback(async () => {
    void dataRevision;
    if (!walletAddress) {
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const profile = await resolveBalanceReadProfile();
      if (!profile) throw new Error("Celo Sepolia balance read is not configured.");
      const { tokenAddress, rpcUrl, chainId, tokenDecimals, verifyChain } = profile;

      const client = getCachedPublicClient(chainId, rpcUrl);
      if (verifyChain && await client.getChainId() !== 11142220) {
        throw new Error("Celo Sepolia balance RPC reported a different chain.");
      }

      const [balanceRaw, decimalsRaw] = await Promise.all([
        client.readContract({
          address: tokenAddress as Address,
          abi: tokenAbi as any,
          functionName: "balanceOf",
          args: [normaliseWalletAddress(walletAddress)],
        }),
        client
          .readContract({
            address: tokenAddress as Address,
            abi: tokenAbi as any,
            functionName: "decimals",
            args: [],
          })
          .catch(() => tokenDecimals),
      ]);

      const formattedBalance = formatUnits(BigInt(balanceRaw), Number(decimalsRaw));

      setBalance(formattedBalance);
    } catch (err: any) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : "Failed to fetch token balance.";
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [dataRevision, walletAddress]);

  useEffect(() => {
    fetchBalance();
  }, [fetchBalance]);

  return { balance, loading, error, refreshBalance: fetchBalance };
};
