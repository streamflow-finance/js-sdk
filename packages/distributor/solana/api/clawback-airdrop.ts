import { type IInteractExt } from "../types.js";
import type { Env, InstructionResult, Invoker } from "./types.js";
import { createClientFromEnv, normalizeInvoker } from "./types.js";

/** Clawback input: the distributor address. */
export interface IClawbackAirdropParams {
  distributorAddress: string;
}

/**
 * Returns the v1 `clawback` instruction from the vault to `clawbackReceiver`. Auto-claim distributors need
 * `clawback_v2`. The invoker must be the admin, or the program clawback authority after a request and delay.
 * Does not send.
 */
export async function clawbackAirdrop(
  params: IClawbackAirdropParams,
  invoker: Invoker,
  env: Env,
): Promise<InstructionResult> {
  const client = createClientFromEnv(env);

  const ixs = await client.prepareClawbackInstructions(
    { id: params.distributorAddress },
    { invoker: normalizeInvoker(invoker) as IInteractExt["invoker"] },
  );

  return { instructions: ixs };
}
