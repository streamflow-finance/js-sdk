import { normalizeInvoker, type Invoker } from "@streamflow/common";

import type { ICancelData } from "../types.js";
import type { Env, InstructionResult } from "./types.js";
import { createClientFromEnv } from "./types.js";

/** Builds cancel instructions for one stream. Price streams use the aligned v1 cancel; cancel_v2 is not exposed. */
export async function cancel(params: ICancelData, invoker: Invoker, env: Env): Promise<InstructionResult> {
  const client = createClientFromEnv(env);

  const ixs = await client.prepareCancelInstructions(params, {
    invoker: normalizeInvoker(invoker),
  });

  return { instructions: ixs };
}
