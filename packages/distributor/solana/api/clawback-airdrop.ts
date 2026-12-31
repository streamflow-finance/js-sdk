import { type Invoker } from "@streamflow/common";

import { createClientFromEnv } from "./types.js";
import type { Env, InstructionResult } from "./types.js";

export interface IClawbackAirdropParams {
  distributorAddress: string;
}

/**
 * Returns the v1 `clawback` instruction from the vault to `clawbackReceiver`. Auto-claim distributors need
 * `clawback_v2`. The invoker must be the admin, or the program clawback authority after a request and delay.
 */
export async function clawbackAirdrop(
  params: IClawbackAirdropParams,
  invoker: Invoker,
  env: Env,
): Promise<InstructionResult> {
  const client = createClientFromEnv(env);

  const ixs = await client.prepareClawbackInstructions({ id: params.distributorAddress }, { invoker });

  return { instructions: ixs };
}
