import { PublicKey } from "@solana/web3.js";
import { normalizeInvoker, type Invoker } from "@streamflow/common";

import type { ICreateStreamData } from "../types.js";
import type { CreateInstructionResult, Env, NativeOptions } from "./types.js";
import { createClientFromEnv } from "./types.js";

/** Builds create instructions, including ATA setup, for one stream. Data with the price fields goes to the aligned program. */
export async function create(
  params: ICreateStreamData,
  invoker: Invoker,
  env: Env & NativeOptions,
): Promise<CreateInstructionResult> {
  const client = createClientFromEnv(env);

  const { ixs, metadataId, metadata } = await client.buildCreateTransactionInstructions(params, {
    sender: normalizeInvoker(invoker),
    isNative: env.isNative ?? false,
  });

  return {
    instructions: ixs,
    signers: metadata ? [metadata] : undefined,
    metadata,
    metadataPubKey: new PublicKey(metadataId),
  };
}
