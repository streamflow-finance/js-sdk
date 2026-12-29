import { normalizeInvoker, pk, type Invoker } from "@streamflow/common";

import type { Env, FundRewardPoolParams, InstructionGroupsResult } from "./types.js";
import { createClientFromEnv } from "./types.js";

export async function fundRewardPool(
  params: FundRewardPoolParams,
  invoker: Invoker,
  env: Env,
): Promise<InstructionGroupsResult> {
  const client = createClientFromEnv(env);

  const { ixs } = await client.prepareFundPoolInstructions(
    {
      stakePool: params.stakePool,
      rewardMint: params.rewardMint,
      nonce: params.nonce,
      amount: params.amount,
      feeValue: params.feeValue ?? null,
      rewardPoolType: params.rewardPoolType ?? "fixed",
      tokenProgramId: params.tokenProgramId,
    },
    { invoker: normalizeInvoker(invoker) },
  );

  return { instructionGroups: [ixs], stakePool: pk(params.stakePool) };
}
