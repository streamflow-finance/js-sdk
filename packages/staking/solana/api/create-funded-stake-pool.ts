import { type PublicKey, type TransactionInstruction } from "@solana/web3.js";
import { pk } from "@streamflow/common";

import type { SolanaStakingClient } from "../client.js";
import type {
  CreateFundedStakePoolParams,
  Env,
  FundedRewards,
  InstructionGroupsResult,
  Invoker,
  NewStakePool,
} from "./types.js";
import { createClientFromEnv, findFreeStakePoolNonce, isStakePoolRef } from "./types.js";

/** The fixed reward pool is always created at index 0 for a fund-once stake pool. */
const REWARD_POOL_NONCE = 0;

/**
 * Builds the fixed reward pool creation group and the fund group for a newly created or existing
 * stake pool.
 */
async function prepareFundedRewardPool(
  client: SolanaStakingClient,
  params: FundedRewards & Partial<Pick<NewStakePool, "tokenProgramId">>,
  stakePool: PublicKey,
  extParams: { invoker: Invoker },
): Promise<{ instructionGroups: TransactionInstruction[][]; rewardPool: PublicKey }> {
  const rewardMint = pk(params.rewardMint);

  const { ixs: createIxs, publicKey: rewardPool } = await client.prepareCreateRewardPoolInstructions(
    {
      stakePool,
      rewardMint,
      nonce: REWARD_POOL_NONCE,
      rewardAmount: params.rewardAmount,
      rewardPeriod: params.rewardPeriod,
      permissionless: params.rewardPoolPermissionless ?? false,
      lastClaimPeriodOpt: params.lastClaimPeriod ?? null,
      tokenProgramId: params.tokenProgramId,
    },
    extParams,
  );

  const { ixs: fundIxs } = await client.prepareFundPoolInstructions(
    {
      stakePool,
      rewardMint,
      nonce: REWARD_POOL_NONCE,
      amount: params.amount,
      feeValue: params.feeValue ?? null,
      rewardPoolType: "fixed",
      tokenProgramId: params.tokenProgramId,
    },
    extParams,
  );

  return { instructionGroups: [createIxs, fundIxs], rewardPool };
}

/**
 * Builds the instruction groups for creating a fund-once stake pool with one fixed reward pool and
 * funding that reward pool, or for adding that reward pool to an existing stake pool. Each group
 * comes from one client `prepare*` call and must be sent as a separate transaction. `tokenProgramId`
 * defaults to the SPL Token program; pass the mint owner for Token-2022 mints.
 */
export async function createFundedStakePool(
  params: CreateFundedStakePoolParams,
  invoker: Invoker,
  env: Env,
): Promise<InstructionGroupsResult> {
  const client = createClientFromEnv(env);
  const extParams = { invoker };
  const instructionGroups: TransactionInstruction[][] = [];
  let stakePool: PublicKey;

  if (isStakePoolRef(params)) {
    stakePool = pk(params.stakePool);
  } else {
    const mint = pk(params.mint);
    const nonce = params.nonce ?? (await findFreeStakePoolNonce(client, mint));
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
        tokenProgramId: params.tokenProgramId,
        authority: params.authority,
      },
      extParams,
    );
    instructionGroups.push(ixs);
    stakePool = publicKey;
  }

  const { instructionGroups: rewardGroups, rewardPool } = await prepareFundedRewardPool(
    client,
    params,
    stakePool,
    extParams,
  );
  instructionGroups.push(...rewardGroups);

  return { instructionGroups, stakePool, rewardPool };
}
