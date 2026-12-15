import { type Address } from "@coral-xyz/anchor";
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
  /** Instruction groups the caller must send, in order. Groups for accounts the caller reported as existing are omitted. */
  instructionGroups: TransactionInstruction[][];
  /** Stake pool the instructions target. */
  stakePool: PublicKey;
  /** Fixed reward pool the instructions target, when it was derived while preparing them. */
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

/** Inputs for creating a fund-once stake pool, its fixed reward pool and the funding group. */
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

/** Inputs for topping up an existing fixed reward pool. */
export type FundRewardPoolParams = Omit<FundPoolArgs, "feeValue" | "rewardPoolType"> & {
  /** `FundPoolArgs.feeValue`, defaults to null. */
  feeValue?: Address | null;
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
