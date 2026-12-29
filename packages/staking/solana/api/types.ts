import {
  type Commitment,
  type Connection,
  type Keypair,
  type PublicKey,
  type TransactionInstruction,
} from "@solana/web3.js";
import { type SignerWalletAdapter } from "@solana/wallet-adapter-base";
import { ICluster } from "@streamflow/common";
import type BN from "bn.js";

import { SolanaStakingClient } from "../client.js";
import type { ClawbackRewardPoolArgs, CreateStakePoolArgs, FundPoolArgs } from "../types.js";

type EnvBase = {
  commitment?: Commitment;
  client?: SolanaStakingClient;
};

type EnvWithClient = EnvBase & { client: SolanaStakingClient };

type EnvWithConnection = EnvBase & { connection: Connection; cluster: ICluster };

type EnvWithRpcUrl = EnvBase & { rpcUrl: string; cluster?: ICluster };

export type Env = EnvWithClient | EnvWithConnection | EnvWithRpcUrl;

export type Invoker = SignerWalletAdapter | Keypair;

export interface InstructionGroupsResult {
  /** Instruction groups the caller must send, in order. */
  instructionGroups: TransactionInstruction[][];
  /** Stake pool the instructions target. */
  stakePool: PublicKey;
  /** Reward pool the instructions target, when it was derived while preparing them. */
  rewardPool?: PublicKey;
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

export type ClawbackRewardsParams = ClawbackRewardPoolArgs;

export function createClientFromEnv(env: Env): SolanaStakingClient {
  if (env.client) return env.client;

  if ("connection" in env) {
    return new SolanaStakingClient({
      clusterUrl: env.connection.rpcEndpoint,
      cluster: env.cluster,
      commitment: env.commitment,
    });
  }

  if ("rpcUrl" in env) {
    return new SolanaStakingClient({
      clusterUrl: env.rpcUrl,
      cluster: env.cluster ?? ICluster.Mainnet,
      commitment: env.commitment,
    });
  }

  return env.client;
}
