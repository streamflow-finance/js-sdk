import { normalizeInvoker, type Invoker } from "@streamflow/common";

import type { IUpdateData } from "../types.js";
import type { Env, InstructionResult } from "./types.js";
import { createClientFromEnv } from "./types.js";

/**
 * Builds update instructions; aligned streams reject amountPerPeriod and automatic withdrawal. The SDK has no wrapper
 * for change_oracle, update_amount, or the test-oracle instructions.
 */
export async function update(params: IUpdateData, invoker: Invoker, env: Env): Promise<InstructionResult> {
  const client = createClientFromEnv(env);

  const ixs = await client.prepareUpdateInstructions(params, {
    invoker: normalizeInvoker(invoker),
  });

  return { instructions: ixs };
}
