import { type PublicKey } from "@solana/web3.js";
import { normalizeInvoker, pk } from "@streamflow/common";

import { createClientFromEnv, type Env, type InstructionResult, type Invoker } from "./types.js";

/** Inputs for requesting an unstake; `stakeEntry` is the stake entry PDA. */
export interface IRequestUnstakeParams {
  stakeEntry: string | PublicKey;
}

/**
 * Builds the request unstake instruction for `stakeEntry`. It creates no token accounts and
 * closes no reward entries.
 */
export async function requestUnstake(
  params: IRequestUnstakeParams,
  invoker: Invoker,
  env: Env,
): Promise<InstructionResult> {
  const client = createClientFromEnv(env);
  const authority = normalizeInvoker(invoker).publicKey;
  if (!authority) {
    throw new Error("Invoker publicKey is not available");
  }

  const instruction = await client.programs.stakePoolProgram.methods
    .requestUnstake()
    .accounts({
      stakeEntry: pk(params.stakeEntry),
      authority,
    })
    .instruction();

  return { instructions: [instruction] };
}
