import { normalizeInvoker, pk, type Invoker } from "@streamflow/common";

import type { ClawbackRewardsParams, Env, InstructionGroupsResult } from "./types.js";
import { createClientFromEnv } from "./types.js";

/** Only a fixed reward pool that has expired can be clawed back. */
export async function clawbackRewards(
  params: ClawbackRewardsParams,
  invoker: Invoker,
  env: Env,
): Promise<InstructionGroupsResult> {
  const client = createClientFromEnv(env);

  const { ixs } = await client.prepareClawbackInstructions(params, { invoker: normalizeInvoker(invoker) });

  return { instructionGroups: [ixs], stakePool: pk(params.stakePool) };
}
