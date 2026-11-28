import type { Address } from "viem";

export type IndexerRunStatus = "idle" | "queued" | "running" | "success" | "error" | "skipped";
export type IndexerCompletedRequestStatus = Extract<IndexerRunStatus, "success" | "error" | "skipped">;
export type IndexerSource = "tracker" | "rpc";
export type ContractKey =
  | "TCOIN"
  | "TTC"
  | "CAD"
  | "ORCHESTRATOR"
  | "ORACLE_ROUTER"
  | "VOTING";

export type BiaScopeSummary = {
  activeBias: number;
  mappedPools: number;
  unmappedPools: number;
  staleMappings: number;
  componentMismatches: number;
  lastActivityByBia: Array<{
    biaId: string;
    biaCode: string;
    biaName: string;
    lastIndexedBlock: number | null;
    indexedEventCount: number;
  }>;
};

export type VoucherScopeSummary = {
  trackedVoucherTokens: number;
  walletsWithVoucherBalances: number;
  merchantCreditRows: number;
  lastVoucherBlock: number | null;
};

export type CityContracts = Partial<Record<ContractKey, Address>>;

export type StrictIndexerProfile = {
  citySlug: string;
  chainId: 11142220;
  scopeKey: string;
  rpcUrl: string;
  cityVersion: number;
  contracts: CityContracts;
  poolAddresses: Address[];
  initialBlock: number;
  maxBlocksPerRun: number;
};

export type TorontoCoinRuntimeEnrichment = {
  chainId: number;
  liquidityRouter: Address;
  poolRegistry: Address;
  reserveRegistry: Address;
  reserveInputRouter: Address;
  sarafuSwapPoolAdapter: Address;
  mentoBrokerSwapAdapter: Address;
  mrTcoin: Address;
  cplTcoin: Address;
  bootstrapPoolId: `0x${string}`;
  bootstrapSwapPool: Address;
  trackedPools: Array<{
    poolId: `0x${string}`;
    poolAddress: Address;
    name: string;
  }>;
};

export type CityContractSet = {
  citySlug: string;
  cityVersion: number;
  chainId: number;
  contracts: CityContracts;
  metadataURI?: string;
  torontoCoinRuntime?: TorontoCoinRuntimeEnrichment;
};

export type TrackedPoolLink = {
  citySlug: string;
  cityVersion: number;
  chainId: number;
  poolAddress: Address;
  tokenRegistry?: Address;
  tokenLimiter?: Address;
  quoter?: Address;
  ownerAddress?: Address;
  feeAddress?: Address;
  isActive: boolean;
  tokenAddresses: Address[];
  poolName?: string;
  poolSymbol?: string;
};

export type TrackerEvent = {
  block: number;
  contractAddress: string;
  success: boolean;
  timestamp: number;
  transactionHash: string;
  transactionType: string;
  payload: Record<string, unknown>;
  logIndex?: number;
};

export type NormalizedEvent = {
  source: IndexerSource;
  chainId: number;
  blockNumber: number;
  txHash: string;
  logIndex: number;
  contractAddress: Address;
  success: boolean;
  timestamp: number;
  transactionType: string;
  payload: Record<string, unknown>;
};

export type IndexerScopeStatus = {
  scopeKey: string;
  citySlug: string;
  chainId: number;
  runControl: {
    lastStartedAt: string | null;
    lastCompletedAt: string | null;
    lastStatus: IndexerRunStatus;
    lastError: string | null;
    nextEligibleStartAt: string | null;
    nextEligibleCompleteAt: string | null;
    updatedAt: string;
  } | null;
  queue: {
    pendingRequestCount: number;
    oldestPendingRequestedAt: string | null;
    lastCompletedRequestAt: string | null;
    lastCompletedRequestStatus: IndexerCompletedRequestStatus | null;
    blocked: boolean;
    stale: boolean;
  };
  checkpoints: Array<{
    source: IndexerSource;
    lastBlock: number;
    lastTxHash: string | null;
    updatedAt: string;
  }>;
  activePoolCount: number;
  activeTokenCount: number;
  biaSummary: BiaScopeSummary;
  voucherSummary: VoucherScopeSummary;
  torontoCoinTracking?: {
    requiredTokenAddress: Address;
    cplTcoinTracked: boolean;
    trackedPools: Array<{
      poolId: `0x${string}`;
      poolAddress: Address;
      expected: boolean;
      tracked: boolean;
      tokenAddresses: Address[];
      healthy: boolean;
    }>;
  };
};

export type IndexerTouchResult = {
  scopeKey: string;
  started: boolean;
  queued?: boolean;
  skipped: boolean;
  requestId?: number;
  requestedAt?: string;
  reason?: string;
  nextEligibleAt?: string;
  runStatus?: IndexerRunStatus;
  error?: string;
  ingestion?: {
    source: IndexerSource;
    fromBlock: number;
    toBlock: number;
    eventsSeen: number;
    eventsPersisted: number;
  };
  discovery?: {
    scannedPools: number;
    activePools: number;
    trackedAddresses: number;
  };
  bia?: {
    mappedPools: number;
    unmappedPools: number;
    staleMappings: number;
    componentMismatches: number;
    rollupRows: number;
    riskSignals: number;
  };
  voucher?: VoucherScopeSummary;
};
