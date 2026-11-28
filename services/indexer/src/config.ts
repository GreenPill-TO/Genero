import { getAddress, isAddress, type Address } from "viem";
import type { ContractKey, StrictIndexerProfile } from "./types";
import { TORONTOCOIN_RUNTIME } from "@shared/lib/contracts/torontocoinRuntime";

export const INDEXER_COOLDOWN_SECONDS = 300;
export const INDEXER_CLIENT_COOLDOWN_MS = INDEXER_COOLDOWN_SECONDS * 1000;

export const DEFAULT_CITY_SLUG = (process.env.NEXT_PUBLIC_CITYCOIN ?? "tcoin").trim().toLowerCase();
export const DEFAULT_CHAIN_ID = Number(process.env.INDEXER_CHAIN_ID ?? 42220);
export const DEFAULT_CHAIN_RPC_URL = process.env.INDEXER_CHAIN_RPC_URL ?? "https://forno.celo.org";

export const DEFAULT_INITIAL_BLOCK = Number(process.env.INDEXER_INITIAL_BLOCK ?? 0);
export const DEFAULT_MAX_BLOCKS_PER_RUN = Number(process.env.INDEXER_MAX_BLOCKS_PER_RUN ?? 2_000);

export const DEFAULT_DISCOVERY_POOL_LIMIT = Number(process.env.INDEXER_DISCOVERY_POOL_LIMIT ?? 500);

export const TRACKER_PULL_URL = process.env.INDEXER_TRACKER_PULL_URL;

export const SARAFU_POOL_INDEX_ADDRESS =
  "0x01eD8Fe01a2Ca44Cb26D00b1309d7D777471D00C" as Address;

export const REQUIRED_POOL_ADDRESSES: readonly Address[] = [
  ...TORONTOCOIN_RUNTIME.trackedPools.map((pool) => pool.poolAddress),
] as const;

export const REQUIRED_POOL_COMPONENTS = {
  pool: TORONTOCOIN_RUNTIME.bootstrapSwapPool,
  feeAddress: "0xc9Bb94fbB9C93Dbf0058c2E2830F9E15567F6624" as Address,
  quoter: "0xdE91Ab8a327F1988B0Eb768f909dE8022b91De71" as Address,
  tokenRegistry: "0xa7645962B193Ec07E0FC9B6CaEcd31c64EBA5A6F" as Address,
  tokenLimiter: "0x250F96375332af6Dd512056B0046F033d2092e78" as Address,
};

export const REQUIRED_TCOIN_TOKEN = TORONTOCOIN_RUNTIME.cplTcoin.address;

export function toPositiveNumber(value: number, fallback: number): number {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

export function resolveIndexerConfig() {
  const appEnvironment = (process.env.NEXT_PUBLIC_APP_ENVIRONMENT ?? "").trim().toLowerCase();
  if (appEnvironment !== "production") {
    if (process.env.INDEXER_CHAIN_ID?.trim() !== "11142220" || !process.env.INDEXER_CHAIN_RPC_URL?.trim()) {
      throw new Error("Non-Production indexer configuration must explicitly bind Celo Sepolia 11142220 and its RPC URL.");
    }
  }
  return {
    citySlug: DEFAULT_CITY_SLUG,
    chainId: toPositiveNumber(DEFAULT_CHAIN_ID, 42220),
    rpcUrl: DEFAULT_CHAIN_RPC_URL,
    initialBlock: Math.max(0, Number.isFinite(DEFAULT_INITIAL_BLOCK) ? DEFAULT_INITIAL_BLOCK : 0),
    maxBlocksPerRun: toPositiveNumber(DEFAULT_MAX_BLOCKS_PER_RUN, 2_000),
    discoveryPoolLimit: toPositiveNumber(DEFAULT_DISCOVERY_POOL_LIMIT, 500),
    cooldownSeconds: INDEXER_COOLDOWN_SECONDS,
    trackerPullUrl: TRACKER_PULL_URL,
  };
}

export function resolveStrictIndexerProfile(raw = process.env.INDEXER_STRICT_PROFILE_JSON): StrictIndexerProfile {
  if (!raw?.trim()) throw new Error("INDEXER_STRICT_PROFILE_JSON is required for the Celo Sepolia worker.");
  let value: Record<string, unknown>;
  try {
    value = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    throw new Error("INDEXER_STRICT_PROFILE_JSON must be valid JSON.");
  }

  const citySlug = String(value.citySlug ?? "").trim().toLowerCase();
  const chainId = Number(value.chainId);
  const scopeKey = String(value.scopeKey ?? "").trim().toLowerCase();
  const rpcUrl = String(value.rpcUrl ?? "").trim();
  if (!citySlug || chainId !== 11142220 || scopeKey !== `${citySlug}:11142220`) {
    throw new Error("Strict indexer profile must bind one city scope to Celo Sepolia 11142220.");
  }
  const parsedRpcUrl = new URL(rpcUrl);
  if (!["http:", "https:"].includes(parsedRpcUrl.protocol) || parsedRpcUrl.username || parsedRpcUrl.password) {
    throw new Error("Strict indexer profile requires a credential-free HTTP(S) RPC URL.");
  }
  if (parsedRpcUrl.protocol !== "https:" && parsedRpcUrl.hostname !== "127.0.0.1" && parsedRpcUrl.hostname !== "localhost") {
    throw new Error("Strict indexer profile requires an HTTPS RPC URL (or loopback for injected local tests).");
  }

  const rawContracts = value.contracts && typeof value.contracts === "object"
    ? (value.contracts as Record<string, unknown>)
    : {};
  const contracts: Partial<Record<ContractKey, Address>> = {};
  for (const key of ["TCOIN", "TTC", "CAD", "ORCHESTRATOR", "ORACLE_ROUTER", "VOTING"] as ContractKey[]) {
    const candidate = rawContracts[key];
    if (typeof candidate === "string" && isAddress(candidate) && BigInt(candidate) !== 0n) contracts[key] = getAddress(candidate);
  }
  if (!contracts.TCOIN) throw new Error("Strict indexer profile requires an explicit TCOIN contract.");

  if (!Array.isArray(value.poolAddresses)) throw new Error("Strict indexer profile requires an explicit poolAddresses array.");
  const poolAddresses = Array.isArray(value.poolAddresses)
    ? value.poolAddresses.map((candidate) => {
        if (typeof candidate !== "string" || !isAddress(candidate) || BigInt(candidate) === 0n) {
          throw new Error("Strict indexer profile contains an invalid pool address.");
        }
        return getAddress(candidate);
      })
    : [];
  if (poolAddresses.length > 20) {
    throw new Error("Strict indexer profile requires a bounded explicit pool list (at most 20 pools).");
  }

  return {
    citySlug,
    chainId: 11142220,
    scopeKey,
    rpcUrl: parsedRpcUrl.toString(),
    cityVersion: Math.max(1, Number(value.cityVersion) || 1),
    contracts,
    poolAddresses: Array.from(new Map(poolAddresses.map((address) => [address.toLowerCase(), address])).values()),
    initialBlock: Math.max(0, Number(value.initialBlock) || 0),
    maxBlocksPerRun: toPositiveNumber(Number(value.maxBlocksPerRun), 2_000),
  };
}
