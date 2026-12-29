import { normalizeInvoker, type Invoker } from "@streamflow/common";

import type { IWithdrawData } from "../types.js";
import type { Env, InstructionResult } from "./types.js";
import { createClientFromEnv } from "./types.js";

/** Builds withdraw instructions for one stream. */
export async function withdraw(params: IWithdrawData, invoker: Invoker, env: Env): Promise<InstructionResult> {
  const client = createClientFromEnv(env);

  const ixs = await client.prepareWithdrawInstructions(params, {
    invoker: normalizeInvoker(invoker),
  });

  return { instructions: ixs };
}
