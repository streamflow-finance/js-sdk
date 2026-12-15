import { type PublicKey, type TransactionInstruction } from "@solana/web3.js";
import { invariant, normalizeInvoker, pk } from "@streamflow/common";

import type { SolanaStakingClient } from "../client.js";
import type { CreateFundedStakePoolParams, Env, InstructionGroupsResult, Invoker } from "./types.js";
import { createClientFromEnv } from "./types.js";

/** The fixed reward pool is always created at index 0 for a fund-once stake pool. */
const REWARD_POOL_NONCE = 0;

async function findFreeStakePoolNonce(client: SolanaStakingClient, mint: PublicKey): Promise<number> {
  const stakePools = await client.searchStakePools({ mint });
  const usedNonces = new Set(stakePools.map(({ account }) => account.nonce));

  let nonce = 0;
  while (usedNonces.has(nonce)) {
    nonce += 1;
  }

  return nonce;
}

/**
 * Builds the instruction groups for creating a fund-once stake pool with one fixed reward pool and
 * funding that reward pool. Each group comes from one client `prepare*` call and must be sent as a
 * separate transaction: stake pool, fixed reward pool, fund. `tokenProgramId` defaults to the SPL
 * Token program; pass the mint owner for Token-2022 mints.
 */
export async function createFundedStakePool(
  params: CreateFundedStakePoolParams,
  invoker: Invoker,
  env: Env,
): Promise<InstructionGroupsResult> {
  const client = createClientFromEnv(env);
  const normalizedInvoker = normalizeInvoker(invoker);
  const extParams = { invoker: normalizedInvoker };

  const stakePoolMint = pk(params.mint);
  const rewardMint = pk(params.rewardMint);
  const stakePoolNonce = params.nonce ?? (await findFreeStakePoolNonce(client, stakePoolMint));

  const instructionGroups: TransactionInstruction[][] = [];

  let stakePool: PublicKey;
  if (params.stakePoolExists) {
    invariant(params.stakePool, "stakePool is required when stakePoolExists is true");
    stakePool = pk(params.stakePool);
  } else {
    const { ixs, publicKey } = await client.prepareCreateStakePoolInstructions(
      {
        mint: stakePoolMint,
        nonce: stakePoolNonce,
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

  let rewardPool: PublicKey | undefined;
  if (!params.rewardPoolExists) {
    const { ixs, publicKey } = await client.prepareCreateRewardPoolInstructions(
      {
        stakePool,
        stakePoolMint,
        stakePoolNonce,
        rewardMint,
        nonce: REWARD_POOL_NONCE,
        rewardAmount: params.rewardAmount,
        rewardPeriod: params.rewardPeriod,
        permissionless: params.rewardPoolPermissionless ?? true,
        lastClaimPeriodOpt: params.lastClaimPeriodOpt ?? null,
        tokenProgramId: params.tokenProgramId,
      },
      extParams,
    );
    instructionGroups.push(ixs);
    rewardPool = publicKey;
  }

  const { ixs: fundIxs } = await client.prepareFundPoolInstructions(
    {
      stakePool,
      stakePoolMint,
      rewardMint,
      nonce: REWARD_POOL_NONCE,
      amount: params.amount,
      feeValue: params.feeValue ?? null,
      rewardPoolType: "fixed",
      tokenProgramId: params.tokenProgramId,
    },
    extParams,
  );
  instructionGroups.push(fundIxs);

  return { instructionGroups, stakePool, rewardPool };
}
