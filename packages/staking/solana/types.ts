import { type Address, type IdlAccounts } from "@coral-xyz/anchor";
import { type Keypair, type PublicKey } from "@solana/web3.js";
import {
  type IInteractExt as CommonIInteractExt,
  type IPrepareExt,
  type ITransactionResult,
  type IPrepareResult,
} from "@streamflow/common";
import type BN from "bn.js";

import { type RewardPool as RewardPoolIDL } from "./descriptor/reward_pool.js";
import { type StakePool as StakePoolIDL } from "./descriptor/stake_pool.js";
import { type FeeManager as FeeManagerIDL } from "./descriptor/fee_manager.js";

export type StakePool = IdlAccounts<StakePoolIDL>["stakePool"];
export type StakeEntry = IdlAccounts<StakePoolIDL>["stakeEntry"];
export type RewardEntry = IdlAccounts<RewardPoolIDL>["rewardEntry"];
export type RewardPool = IdlAccounts<RewardPoolIDL>["rewardPool"];
export type FeeValue = IdlAccounts<FeeManagerIDL>["feeValue"];
export type DefaultFeeValueConfig = IdlAccounts<FeeManagerIDL>["config"];

export type IInteractExt = CommonIInteractExt;

/** The staker may differ from the payer; `authority` is the staker when it does. */
export interface IInteractWithAurhorityExt extends IInteractExt {
  // an authority public key used for transactions where payer/signer
  authority?: PublicKey;
}

export type IPrepareInteractExt = IPrepareExt;

export interface IPrepareInteractWithAurhorityExt extends IPrepareExt {
  authority?: PublicKey;
}

export interface BaseStakePoolArgs {
  stakePool: Address;
  stakePoolMint: Address;
}

/** `tokenProgramId` defaults to the SPL Token program; pass the mint owner for Token-2022 mints. */
interface TokenProgram {
  tokenProgramId?: Address;
}

interface RewardPoolProgram {
  rewardPoolType?: "fixed" | "dynamic";
}

interface StakeBaseArgs extends BaseStakePoolArgs, TokenProgram {
  nonce: number;
}

export interface StakeArgs extends StakeBaseArgs {
  amount: BN;
  duration: BN;
  payer?: Keypair;
  authority?: Address;
}

interface RewardPoolArgs extends TokenProgram, RewardPoolProgram {
  nonce: number;
  mint: Address;
}

/**
 * Used only with dynamic reward pools
 */
interface GovernorWithVoteArgs {
  governor?: Address;
  vote?: Address;
}

export interface StakeAndCreateEntriesArgs extends StakeArgs {
  rewardPools: RewardPoolArgs[];
}

export interface UnstakeArgs extends StakeBaseArgs {
  shouldClose?: boolean;
}

export interface UnstakeAndCloseArgs extends UnstakeArgs {
  rewardPools: (RewardPoolArgs & GovernorWithVoteArgs)[];
}

export type UnstakeAndClaimArgs = UnstakeAndCloseArgs;

export type CloseStakeEntryArgs = Omit<StakeBaseArgs, "stakePoolMint" | "tokenProgramId">;

/** `fund_pool` never reads the stake pool mint, so it is not part of the args. */
export interface FundPoolArgs extends Omit<BaseStakePoolArgs, "stakePoolMint">, TokenProgram, RewardPoolProgram {
  /**
   * @deprecated Not read by `fund_pool`. Kept so existing callers compile; removed in the next major.
   */
  stakePoolMint?: Address;
  amount: BN;
  nonce: number;
  rewardMint: Address;
  feeValue: Address | null;
}

export interface ClawbackRewardPoolArgs extends BaseStakePoolArgs, TokenProgram {
  nonce: number;
  rewardMint: Address;
}

export interface CreateRewardEntryArgs extends BaseStakePoolArgs, TokenProgram, RewardPoolProgram {
  depositNonce: number;
  rewardPoolNonce: number;
  rewardMint: Address;
}

/** `create_pool` never reads the stake pool mint, so it is not part of the args. */
export interface CreateRewardPoolArgs extends Omit<BaseStakePoolArgs, "stakePoolMint">, TokenProgram {
  /**
   * @deprecated Not read by `create_pool`. Kept so existing callers compile; removed in the next major.
   */
  stakePoolMint?: Address;
  /**
   * @deprecated Not read by `create_pool`. Kept so existing callers compile; removed in the next major.
   */
  stakePoolNonce?: number;
  rewardMint: Address;
  nonce: number;
  rewardAmount: BN;
  rewardPeriod: BN;
  permissionless: boolean;
  lastClaimPeriodOpt: BN | null;
}

export interface CreateDynamicRewardPoolArgs extends TokenProgram {
  stakePool: Address;
  rewardMint: Address;
  nonce: number;
  permissionless?: boolean;
  claimPeriod?: BN;
  claimStartTs?: BN;
  governor?: Address;
}

export interface UpdateRewardPoolArgs {
  stakePool: Address;
  rewardAmount: BN | null;
  rewardPeriod: BN | null;
  rewardPool: Address;
}

export type ClaimRewardPoolArgs = CreateRewardEntryArgs & GovernorWithVoteArgs;

export type CloseRewardEntryArgs = CreateRewardEntryArgs;

export interface CreateFundDelegateArgs extends TokenProgram {
  rewardPool: Address;
  startTs: BN;
  period: BN;
  expiryTs: BN;
  /**
   * Reward pool mint. Required when the reward pool account does not exist on-chain yet,
   * e.g. when the instruction is built in the same batch as the pool creation.
   * Falls back to the on-chain reward pool mint when omitted.
   */
  mint?: Address;
}

/**
 * Stake with explicitly derived accounts, so the stake entry, stake mint and reward entry
 * can be created in the same batch that creates the stake pool.
 */
export interface SeedStakeArgs extends BaseStakePoolArgs, TokenProgram {
  nonce: number;
  amount: BN;
  duration: BN;
  isNative?: boolean;
}

export interface CreateFundDelegatePrepareResult extends IPrepareResult {
  /** Fund delegate account the instruction creates. */
  publicKey: Address;
  tokenAccount: Address;
}

export interface CreateFundDelegateResult extends ITransactionResult {
  tokenAccount: Address;
}

/** Setting a v2 field selects `create_pool_v2`. */
export interface CreateStakePoolArgs extends TokenProgram {
  mint: Address;
  nonce: number;
  maxWeight: BN;
  minDuration: BN;
  maxDuration: BN;
  permissionless?: boolean;
  freezeStakeMint?: boolean | null;
  unstakePeriod?: BN | null;
  maxTotalStakeCumulative?: BN;
  expiryTs?: BN;
  autoUnstake?: boolean;
  authority?: Keypair;
}
