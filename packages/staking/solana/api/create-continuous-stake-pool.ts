import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { type PublicKey, type TransactionInstruction } from "@solana/web3.js";
import { getBN, normalizeInvoker, pk } from "@streamflow/common";
import type BN from "bn.js";

import { type SolanaStakingClient } from "../client.js";
import { SCALE_PRECISION_FACTOR_BN } from "../constants.js";
import { deriveFundDelegatePDA, deriveStakeEntryPDA } from "../lib/derive-accounts.js";
import { type Invoker } from "./types.js";

/** Timestamp, period and expiry of a fund delegate schedule. */
export interface IFundDelegateSchedule {
  startTs: BN;
  period: BN;
  expiryTs: BN;
}

/** Inputs for creating a stake pool, its dynamic reward pool and fund delegate. */
export interface ICreateContinuousStakePoolParams {
  /** Mint of the staked token. */
  mint: string | PublicKey;
  /** Mint of the reward token. May differ from the staked token mint. */
  rewardMint: string | PublicKey;
  stakePoolNonce: number;
  /** Reward pool nonce, defaults to 0. */
  rewardPoolNonce?: number;
  /** Nonce of the seed stake entry, defaults to 0. */
  stakeEntryNonce?: number;
  minDuration: BN;
  /** Defaults to `minDuration`. */
  maxDuration?: BN;
  /** Defaults to `SCALE_PRECISION_FACTOR`, i.e. no duration-based weight scaling. */
  maxWeight?: BN;
  permissionless?: boolean;
  freezeStakeMint?: boolean;
  stakeTokenProgramId?: string | PublicKey;
  rewardTokenProgramId?: string | PublicKey;
  fundDelegate: IFundDelegateSchedule;
  /** Set when the staked token is the native mint, so the seed stake amount is wrapped first. */
  isNative?: boolean;
}

/** Instruction groups and derived account addresses returned by `createContinuousStakePool`. */
export interface IContinuousStakePoolInstructionGroups {
  /**
   * Instructions split by transaction:
   * 1. stake pool creation;
   * 2. dynamic reward pool creation and fund delegate;
   * 3. seed stake with the associated token accounts;
   * 4. reward entry for the seed stake.
   */
  instructionGroups: TransactionInstruction[][];
  stakePool: PublicKey;
  rewardPool: PublicKey;
  stakeEntry: PublicKey;
  fundDelegate: PublicKey;
  /** Token account the fund delegate is topped up with, returned for later funding. */
  fundDelegateTokenAccount: PublicKey;
}

/**
 * Builds the instructions that create a continuous staking pool together with a dynamic reward pool.
 *
 * A seed stake of 1 raw token unit is included because `fund_pool` divides by `total_effective_stake`:
 * without it the rewards accumulator cannot update and early funding would be unclaimable.
 *
 * All accounts are derived up front, so the instruction groups can be executed in order even though the stake
 * pool and reward pool do not exist on-chain yet.
 *
 * `stakeTokenProgramId` and `rewardTokenProgramId` default to the SPL Token program.
 * Pass the mint owner for Token-2022 mints.
 */
export async function createContinuousStakePool(
  params: ICreateContinuousStakePoolParams,
  invoker: Invoker,
  client: SolanaStakingClient,
): Promise<IContinuousStakePoolInstructionGroups> {
  const normalizedInvoker = normalizeInvoker(invoker);
  const authority = normalizedInvoker.publicKey;
  if (!authority) {
    throw new Error("Invoker publicKey is not set");
  }

  const extParams = { invoker: normalizedInvoker };
  const mint = pk(params.mint);
  const rewardMint = pk(params.rewardMint);
  const stakeTokenProgramId = pk(params.stakeTokenProgramId ?? TOKEN_PROGRAM_ID);
  const rewardTokenProgramId = pk(params.rewardTokenProgramId ?? TOKEN_PROGRAM_ID);
  const stakeEntryNonce = params.stakeEntryNonce ?? 0;
  const rewardPoolNonce = params.rewardPoolNonce ?? 0;
  const minDuration = params.minDuration;
  const maxDuration = params.maxDuration ?? minDuration;

  const { publicKey: stakePool, ixs: createStakePoolIxs } = await client.prepareCreateStakePoolInstructions(
    {
      maxWeight: params.maxWeight ?? SCALE_PRECISION_FACTOR_BN,
      minDuration,
      maxDuration,
      nonce: params.stakePoolNonce,
      mint,
      permissionless: params.permissionless ?? false,
      tokenProgramId: stakeTokenProgramId,
      freezeStakeMint: params.freezeStakeMint ?? null,
    },
    extParams,
  );
  const stakePoolPk = pk(stakePool);

  const { publicKey: rewardPool, ixs: createRewardPoolIxs } = await client.prepareCreateDynamicRewardPoolInstructions(
    {
      stakePool: stakePoolPk,
      rewardMint,
      nonce: rewardPoolNonce,
      tokenProgramId: rewardTokenProgramId,
    },
    extParams,
  );
  const rewardPoolPk = pk(rewardPool);

  const { ixs: createFundDelegateIxs, tokenAccount: fundDelegateTokenAccount } =
    await client.prepareCreateFundDelegateInstructions(
      {
        rewardPool: rewardPoolPk,
        mint: rewardMint,
        startTs: params.fundDelegate.startTs,
        period: params.fundDelegate.period,
        expiryTs: params.fundDelegate.expiryTs,
        tokenProgramId: rewardTokenProgramId,
      },
      extParams,
    );

  const { ixs: seedStakeIxs } = await client.prepareSeedStakeInstructions(
    {
      stakePool: stakePoolPk,
      stakePoolMint: mint,
      nonce: stakeEntryNonce,
      amount: getBN(1, 0),
      duration: minDuration,
      tokenProgramId: stakeTokenProgramId,
      isNative: params.isNative ?? false,
    },
    extParams,
  );

  const { ixs: createRewardEntryIxs } = await client.prepareCreateRewardEntryInstructions(
    {
      stakePool: stakePoolPk,
      stakePoolMint: mint,
      depositNonce: stakeEntryNonce,
      rewardPoolNonce,
      rewardMint,
      rewardPoolType: "dynamic",
      tokenProgramId: rewardTokenProgramId,
    },
    extParams,
  );

  const stakePoolProgramId = client.getCurrentProgramId("stakePoolProgram");
  const dynamicProgramId = client.getCurrentProgramId("rewardPoolDynamicProgram");

  return {
    instructionGroups: [
      createStakePoolIxs,
      [...createRewardPoolIxs, ...createFundDelegateIxs],
      seedStakeIxs,
      createRewardEntryIxs,
    ],
    stakePool: stakePoolPk,
    rewardPool: rewardPoolPk,
    stakeEntry: deriveStakeEntryPDA(stakePoolProgramId, stakePoolPk, pk(authority), stakeEntryNonce),
    fundDelegate: deriveFundDelegatePDA(dynamicProgramId, rewardPoolPk),
    fundDelegateTokenAccount: pk(fundDelegateTokenAccount),
  };
}
