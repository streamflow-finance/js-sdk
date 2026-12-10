import { type Address } from "@coral-xyz/anchor";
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
  /** Instruction groups the caller must send, in order. Groups for accounts the caller reported as existing are omitted. */
  instructionGroups: TransactionInstruction[][];
  /** Stake pool the instructions target. */
  stakePool: PublicKey;
  /** Fixed reward pool the instructions target, when it was derived while preparing them. */
  rewardPool?: PublicKey;
}

export interface CreateFundedStakePoolParams extends Omit<CreateStakePoolArgs, "nonce"> {
  /** Stake pool nonce. When omitted, a free nonce for the mint is looked up through `searchStakePools`. */
  nonce?: number;
  /** Existing stake pool address. Required when `stakePoolExists` is true. */
  stakePool?: Address;
  /** Set to true when the stake pool account already exists on-chain, so only the reward pool and fund groups are built. */
  stakePoolExists?: boolean;
  /** Set to true when the fixed reward pool account already exists on-chain, so only the fund group is built. */
  rewardPoolExists?: boolean;
  rewardMint: Address;
  /** Reward amount per reward period, passed through as-is. */
  rewardAmount: BN;
  rewardPeriod: BN;
  /** Reward pool `permissionless` flag. Defaults to true. */
  rewardPoolPermissionless?: boolean;
  /** Reward pool `lastClaimPeriodOpt`. Defaults to null. */
  lastClaimPeriodOpt?: BN | null;
  /** Amount deposited into the reward pool right after creation (`FundPoolArgs.amount`). */
  amount: BN;
  /** `FundPoolArgs.feeValue`, defaults to null. */
  feeValue?: Address | null;
}

export type FundRewardPoolParams = Omit<FundPoolArgs, "feeValue" | "rewardPoolType"> & {
  /** `FundPoolArgs.feeValue`, defaults to null. */
  feeValue?: Address | null;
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
