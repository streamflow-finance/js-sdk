import { pk } from "@streamflow/common";

import type { Env, FundRewardPoolParams, InstructionGroupsResult, Invoker } from "./types.js";
import { createClientFromEnv } from "./types.js";

/** Builds the later top-up instructions for an existing fixed reward pool. */
export async function fundRewardPool(
  params: FundRewardPoolParams,
  invoker: Invoker,
  env: Env,
): Promise<InstructionGroupsResult> {
  const client = createClientFromEnv(env);

  const { ixs } = await client.prepareFundPoolInstructions(
    {
      stakePool: params.stakePool,
      stakePoolMint: params.stakePoolMint,
      rewardMint: params.rewardMint,
      nonce: params.nonce,
      amount: params.amount,
      feeValue: params.feeValue ?? null,
      rewardPoolType: "fixed",
      tokenProgramId: params.tokenProgramId,
    },
    { invoker },
  );

  return { instructionGroups: [ixs], stakePool: pk(params.stakePool) };
}
