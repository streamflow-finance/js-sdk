import { type IInteractExt } from "../types.js";
import type { Env, InstructionResult, Invoker } from "./types.js";
import { createClientFromEnv, normalizeInvoker } from "./types.js";

export interface IClawbackAirdropParams {
  distributorAddress: string;
}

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
