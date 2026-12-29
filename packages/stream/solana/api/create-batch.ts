import { PublicKey } from "@solana/web3.js";
import { normalizeInvoker, type Invoker } from "@streamflow/common";

import type { ICreateMultipleAlignedStreamData, ICreateMultipleLinearStreamData } from "../types.js";
import type { BatchInstructionResult, Env, NativeOptions } from "./types.js";
import { createClientFromEnv } from "./types.js";

/** Builds shared setup instructions and one creation batch per recipient. */
export async function createBatch(
  params: ICreateMultipleLinearStreamData | ICreateMultipleAlignedStreamData,
  invoker: Invoker,
  env: Env & NativeOptions,
): Promise<BatchInstructionResult> {
  const client = createClientFromEnv(env);

  const result = await client.buildCreateMultipleTransactionInstructions(params, {
    sender: normalizeInvoker(invoker),
    isNative: env.isNative ?? false,
  });

  return {
    setupInstructions: result.prepareInstructions,
    creationBatches: result.instructionsBatch.map((batch, i) => ({
      instructions: batch.ixs,
      signers: batch.metadata ? [batch.metadata] : undefined,
      recipient: batch.recipient,
      metadataPubKey: new PublicKey(result.metadatas[i]!),
    })),
  };
}
