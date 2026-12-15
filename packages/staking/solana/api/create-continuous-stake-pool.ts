import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { type PublicKey, type TransactionInstruction } from "@solana/web3.js";
import { invariant, pk } from "@streamflow/common";

import type { ContinuousStakePoolResult, CreateContinuousStakePoolParams, Env, Invoker } from "./types.js";
import { createClientFromEnv, findFreeStakePoolNonce, isStakePoolRef } from "./types.js";

/**
 * Builds the instruction groups for creating a continuous stake pool with a dynamic reward pool and
 * its fund delegate, or for adding that reward pool and fund delegate to an existing stake pool.
 * Each group comes from one client `prepare*` call and must be sent as a separate transaction.
 *
 * Dynamic pools credit all funding received before any stake exists to the first depositor
 * (`reward_pool.rs:165` in the program); stake before `fundDelegate.startTs` if the creator should
 * hold the first periods' funding.
 *
 * All accounts are derived up front, so the instruction groups can be executed in order even though the stake
 * pool and reward pool do not exist on-chain yet. `tokenProgramId` (stake pool) and `rewardTokenProgramId`
 * default to the SPL Token program; pass the mint owner for Token-2022 mints.
 */
export async function createContinuousStakePool(
  params: CreateContinuousStakePoolParams,
  invoker: Invoker,
  env: Env,
): Promise<ContinuousStakePoolResult> {
  const client = createClientFromEnv(env);
  const extParams = { invoker };
  invariant(invoker.publicKey, "Invoker publicKey is not set");

  const instructionGroups: TransactionInstruction[][] = [];
  let stakePool: PublicKey;

  const rewardMint = pk(params.rewardMint);
  const rewardTokenProgramId = pk(params.rewardTokenProgramId ?? TOKEN_PROGRAM_ID);
  const rewardPoolNonce = params.rewardPoolNonce ?? 0;

  if (isStakePoolRef(params)) {
    stakePool = pk(params.stakePool);
  } else {
    const mint = pk(params.mint);
    const nonce = params.nonce ?? (await findFreeStakePoolNonce(client, mint));
    const stakeTokenProgramId = pk(params.tokenProgramId ?? TOKEN_PROGRAM_ID);
    const { ixs, publicKey } = await client.prepareCreateStakePoolInstructions(
      {
        mint,
        nonce,
        maxWeight: params.maxWeight,
        minDuration: params.minDuration,
        maxDuration: params.maxDuration,
        permissionless: params.permissionless,
        freezeStakeMint: params.freezeStakeMint,
        unstakePeriod: params.unstakePeriod,
        maxTotalStakeCumulative: params.maxTotalStakeCumulative,
        expiryTs: params.expiryTs,
        autoUnstake: params.autoUnstake,
        tokenProgramId: stakeTokenProgramId,
        authority: params.authority,
      },
      extParams,
    );
    instructionGroups.push(ixs);
    stakePool = publicKey;
  }

  const { publicKey: rewardPool, ixs: createRewardPoolIxs } = await client.prepareCreateDynamicRewardPoolInstructions(
    {
      stakePool,
      rewardMint,
      nonce: rewardPoolNonce,
      permissionless: params.rewardPoolPermissionless ?? false,
      claimPeriod: params.claimPeriod,
      claimStartTs: params.claimStartTs,
      governor: params.governor,
      tokenProgramId: rewardTokenProgramId,
    },
    extParams,
  );
  const rewardPoolPk = pk(rewardPool);

  const {
    ixs: createFundDelegateIxs,
    publicKey: fundDelegate,
    tokenAccount: fundDelegateTokenAccount,
  } = await client.prepareCreateFundDelegateInstructions(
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

  instructionGroups.push([...createRewardPoolIxs, ...createFundDelegateIxs]);

  return {
    instructionGroups,
    stakePool,
    rewardPool: rewardPoolPk,
    fundDelegate: pk(fundDelegate),
    fundDelegateTokenAccount: pk(fundDelegateTokenAccount),
  };
}
