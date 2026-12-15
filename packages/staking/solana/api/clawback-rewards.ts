import { normalizeInvoker, pk } from "@streamflow/common";

import type { ClawbackRewardsParams, Env, InstructionGroupsResult, Invoker } from "./types.js";
import { createClientFromEnv } from "./types.js";

/**
 * Builds the clawback instructions for an expired fixed reward pool.
 * `tokenProgramId` defaults to the SPL Token program; pass the mint owner for Token-2022 mints.
 */
export async function clawbackRewards(
  params: ClawbackRewardsParams,
  invoker: Invoker,
  env: Env,
): Promise<InstructionGroupsResult> {
  const client = createClientFromEnv(env);

  const { ixs } = await client.prepareClawbackInstructions(params, { invoker: normalizeInvoker(invoker) });

  return { instructionGroups: [ixs], stakePool: pk(params.stakePool) };
}
