import { type Address, type IdlAccounts } from "@coral-xyz/anchor";
import { type SignerWalletAdapter } from "@solana/wallet-adapter-base";
import { type Keypair, type PublicKey } from "@solana/web3.js";
import { type ITransactionExt, type ITransactionResult, type IPrepareResult } from "@streamflow/common";
import type BN from "bn.js";

import { type RewardPool as RewardPoolIDL } from "./descriptor/reward_pool.js";
import { type StakePool as StakePoolIDL } from "./descriptor/stake_pool.js";
import { type FeeManager as FeeManagerIDL } from "./descriptor/fee_manager.js";

/** On-chain stake pool account state. */
export type StakePool = IdlAccounts<StakePoolIDL>["stakePool"];
/** On-chain stake entry account state. */
export type StakeEntry = IdlAccounts<StakePoolIDL>["stakeEntry"];
/** On-chain fixed reward entry account state. */
export type RewardEntry = IdlAccounts<RewardPoolIDL>["rewardEntry"];
/** On-chain fixed reward pool account state. */
export type RewardPool = IdlAccounts<RewardPoolIDL>["rewardPool"];
/** Per-target fee override account state. */
export type FeeValue = IdlAccounts<FeeManagerIDL>["feeValue"];
/** Fee manager config account state with the default fee. */
export type DefaultFeeValueConfig = IdlAccounts<FeeManagerIDL>["config"];

/** Invoker and optional transaction parameters accepted by client methods. */
export interface IInteractExt extends ITransactionExt {
  invoker: SignerWalletAdapter | Keypair;
}

/** Extends `IInteractExt` with an optional staker authority separate from the payer. */
export interface IInteractWithAurhorityExt extends IInteractExt {
  // an authority public key used for transactions where payer/signer
  authority?: PublicKey;
}

export interface IPrepareInteractExt extends Omit<IInteractExt, "invoker"> {
  invoker: { publicKey: PublicKey | null };
}

export interface IPrepareInteractWithAurhorityExt extends Omit<IInteractWithAurhorityExt, "invoker"> {
  invoker: { publicKey: PublicKey | null };
}

/** Stake pool address and its staked mint. */
export interface BaseStakePoolArgs {
  stakePool: Address;
  stakePoolMint: Address;
}

interface TokenProgram {
  tokenProgramId?: Address;
}

interface RewardPoolProgram {
  rewardPoolType?: "fixed" | "dynamic";
}

interface StakeBaseArgs extends BaseStakePoolArgs, TokenProgram {
  nonce: number;
}

/** Inputs for the `stake` instruction; `authority` and `payer` are optional. */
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

/** Stake inputs plus reward pools to create entries for. */
export interface StakeAndCreateEntriesArgs extends StakeArgs {
  rewardPools: RewardPoolArgs[];
}

/** Inputs for unstaking; `shouldClose` also closes the stake entry. */
export interface UnstakeArgs extends StakeBaseArgs {
  shouldClose?: boolean;
}

/** Unstake inputs plus reward pools whose entries to close. */
export interface UnstakeAndCloseArgs extends UnstakeArgs {
  rewardPools: (RewardPoolArgs & GovernorWithVoteArgs)[];
}

/** Alias for `UnstakeAndCloseArgs`; claim and close use the same inputs. */
export type UnstakeAndClaimArgs = UnstakeAndCloseArgs;

/** Stake pool address and stake entry nonce for closing an entry. */
export type CloseStakeEntryArgs = Omit<StakeBaseArgs, "stakePoolMint" | "tokenProgramId">;

/** Inputs for funding a fixed or dynamic reward pool. */
export interface FundPoolArgs extends BaseStakePoolArgs, TokenProgram, RewardPoolProgram {
  amount: BN;
  nonce: number;
  rewardMint: Address;
  feeValue: Address | null;
}

/** Inputs for clawing back an expired fixed reward pool. */
export interface ClawbackRewardPoolArgs extends BaseStakePoolArgs, TokenProgram {
  nonce: number;
  rewardMint: Address;
}

/** Inputs for creating a reward entry for a stake entry. */
export interface CreateRewardEntryArgs extends BaseStakePoolArgs, TokenProgram, RewardPoolProgram {
  depositNonce: number;
  rewardPoolNonce: number;
  rewardMint: Address;
}

/** Inputs for creating a fixed reward pool. */
export interface CreateRewardPoolArgs extends BaseStakePoolArgs, TokenProgram {
  stakePoolNonce: number;
  rewardMint: Address;
  nonce: number;
  rewardAmount: BN;
  rewardPeriod: BN;
  permissionless: boolean;
  lastClaimPeriodOpt: BN | null;
}

/** Inputs for creating a dynamic reward pool. */
export interface CreateDynamicRewardPoolArgs extends TokenProgram {
  stakePool: Address;
  rewardMint: Address;
  nonce: number;
  permissionless?: boolean;
  claimPeriod?: BN;
  claimStartTs?: BN;
}

/** Inputs for updating a fixed reward pool's reward amount or period. */
export interface UpdateRewardPoolArgs {
  stakePool: Address;
  rewardAmount: BN | null;
  rewardPeriod: BN | null;
  rewardPool: Address;
}

/** Inputs for claiming rewards from a fixed or dynamic reward pool. */
export type ClaimRewardPoolArgs = CreateRewardEntryArgs & GovernorWithVoteArgs;

/** Alias for `CreateRewardEntryArgs`; identifies the entry to close. */
export type CloseRewardEntryArgs = CreateRewardEntryArgs;

/** Inputs for creating a fund delegate and its schedule on a dynamic reward pool. */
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

/** Instructions and fund delegate token account returned when preparing a fund delegate. */
export interface CreateFundDelegatePrepareResult extends IPrepareResult {
  tokenAccount: Address;
}

/** Transaction result and fund delegate token account returned after creating a fund delegate. */
export interface CreateFundDelegateResult extends ITransactionResult {
  tokenAccount: Address;
}

/** Inputs for creating a stake pool; setting a v2 field selects `create_pool_v2`. */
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
