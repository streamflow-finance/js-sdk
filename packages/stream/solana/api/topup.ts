import { normalizeInvoker } from "@streamflow/common";

import type { ITopUpData } from "../types.js";
import type { Env, InstructionResult, Invoker, NativeOptions } from "./types.js";
import { createClientFromEnv } from "./types.js";

/** Builds topup instructions for one stream. */
export async function topup(
  params: ITopUpData,
  invoker: Invoker,
  env: Env & NativeOptions,
): Promise<InstructionResult> {
  const client = createClientFromEnv(env);

  const ixs = await client.prepareTopupInstructions(params, {
    invoker: normalizeInvoker(invoker),
    isNative: env.isNative ?? false,
  });

  return { instructions: ixs };
}
