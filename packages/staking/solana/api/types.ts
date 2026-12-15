import {
  type Commitment,
  Connection,
  type Keypair,
  type PublicKey,
  type TransactionInstruction,
} from "@solana/web3.js";
import { ICluster } from "@streamflow/common";
import type BN from "bn.js";

import { SolanaStakingClient } from "../client.js";
import type { ClawbackRewardPoolArgs, CreateStakePoolArgs, FundPoolArgs, IInteractExt } from "../types.js";

type ProgramIds = {
  stakePool?: string;
  rewardPool?: string;
  rewardPoolDynamic?: string;
  feeManager?: string;
  governor?: string;
};

type EnvBase = {
  commitment?: Commitment;
  client?: SolanaStakingClient;
  programIds?: ProgramIds;
};

type EnvWithClient = EnvBase & { client: SolanaStakingClient };

type EnvWithConnection = EnvBase & { connection: Connection; cluster: ICluster };

type EnvWithRpcUrl = EnvBase & { rpcUrl: string; cluster?: ICluster };

/** Client, connection, or RPC URL the helpers use to build instructions. */
export type Env = EnvWithClient | EnvWithConnection | EnvWithRpcUrl;

/** Keypair or wallet adapter that supplies the authority and payer public key. */
export type Invoker = IInteractExt["invoker"];

/** Instruction groups a flow returns, in the order you send them. */
export interface InstructionGroupsResult {
  /** Instruction groups the caller must send, in order. */
  instructionGroups: TransactionInstruction[][];
  /** Stake pool the instructions target. */
  stakePool: PublicKey;
  /** Reward pool the instructions target, when it was derived while preparing them. */
  rewardPool?: PublicKey;
}

/** Instructions a wrapper returns for one transaction, with optional signers. */
export interface InstructionResult {
  instructions: TransactionInstruction[];
  signers?: Keypair[];
}

/** Returns the env connection, or creates one from `rpcUrl` and `commitment`. */
export function resolveConnection(env: Env): Connection {
  if ("connection" in env) {
    return env.connection;
  }

  if ("rpcUrl" in env) {
    return new Connection(env.rpcUrl, {
      commitment: env.commitment,
    });
  }

  throw new Error("Env must provide a client, a connection, or an rpcUrl");
}

/** Params of a stake pool to create as part of the call. */
export type NewStakePool = Omit<CreateStakePoolArgs, "nonce"> & { nonce?: number };
/** An existing stake pool: its address. Token program defaults to SPL Token when the pool exists. */
export type StakePoolRef = { stakePool: string | PublicKey };
/** Exactly one of the two: address or creation params, never both. */
export type StakePoolInput =
  | (StakePoolRef & Partial<Record<keyof NewStakePool, never>>)
  | (NewStakePool & { stakePool?: never });

export interface FundedRewards {
  rewardMint: string | PublicKey;
  /** Rate: raw reward tokens per unit of effective stake per `rewardPeriod`. */
  rewardAmount: BN;
  rewardPeriod: BN;
  /** Reward pool `permissionless` flag. Defaults to false. */
  rewardPoolPermissionless?: boolean;
  /** Reward pool `lastClaimPeriodOpt`. Defaults to null. */
  lastClaimPeriod?: BN | null;
  /** Initial `fund_pool` deposit. */
  amount: BN;
  feeValue?: string | PublicKey | null;
}

export type CreateFundedStakePoolParams = StakePoolInput & FundedRewards;

export function isStakePoolRef<T extends StakePoolInput>(
  params: T,
): params is T & StakePoolRef & Partial<Record<keyof NewStakePool, never>> {
  return "stakePool" in params;
}

export async function findFreeStakePoolNonce(client: SolanaStakingClient, mint: PublicKey): Promise<number> {
  const stakePools = await client.searchStakePools({ mint });
  const usedNonces = new Set(stakePools.map(({ account }) => account.nonce));

  let nonce = 0;
  while (usedNonces.has(nonce)) {
    nonce += 1;
  }

  return nonce;
}

export interface FundDelegateSchedule {
  startTs: BN;
  period: BN;
  expiryTs: BN;
}

export interface ContinuousRewards {
  rewardMint: string | PublicKey;
  /** Reward pool nonce. Defaults to 0. */
  rewardPoolNonce?: number;
  /** Reward pool `permissionless` flag. Defaults to false. */
  rewardPoolPermissionless?: boolean;
  /** Minimum seconds between claims. Defaults to 0 (no gating). */
  claimPeriod?: BN;
  /** Base timestamp for `claimPeriod`. Defaults to 0. */
  claimStartTs?: BN;
  /** Governor account of the same stake pool: claims then require a vote on its active proposal. */
  governor?: string | PublicKey;
  /** Funding streamed into the pool by a worker from `startTs` to `expiryTs` every `period`. */
  fundDelegate: FundDelegateSchedule;
  rewardTokenProgramId?: string | PublicKey;
}

export type CreateContinuousStakePoolParams = StakePoolInput & ContinuousRewards;

export type ContinuousStakePoolResult = InstructionGroupsResult & {
  rewardPool: PublicKey;
  fundDelegate: PublicKey;
  fundDelegateTokenAccount: PublicKey;
};

export type FundRewardPoolParams = Omit<FundPoolArgs, "feeValue" | "rewardPoolType"> & {
  /** Reward pool program variant. Defaults to `"fixed"`. */
  rewardPoolType?: "fixed" | "dynamic";
  /** `FundPoolArgs.feeValue`, defaults to null. */
  feeValue?: string | PublicKey | null;
};

/** Inputs for clawing back an expired fixed reward pool. */
export type ClawbackRewardsParams = ClawbackRewardPoolArgs;

/** Reuses `env.client`, or constructs a `SolanaStakingClient` from the connection or RPC URL. */
export function createClientFromEnv(env: Env): SolanaStakingClient {
  if (env.client) return env.client;

  if ("connection" in env) {
    return new SolanaStakingClient({
      clusterUrl: env.connection.rpcEndpoint,
      cluster: env.cluster,
      commitment: env.commitment,
      programIds: env.programIds,
    });
  }

  if ("rpcUrl" in env) {
    return new SolanaStakingClient({
      clusterUrl: env.rpcUrl,
      cluster: env.cluster ?? ICluster.Mainnet,
      commitment: env.commitment,
      programIds: env.programIds,
    });
  }

  throw new Error("Env must provide a client, a connection, or an rpcUrl");
}
