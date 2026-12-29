import { type PublicKey } from "@solana/web3.js";
import { normalizeInvoker, pk } from "@streamflow/common";

import { createClientFromEnv, type Env, type InstructionResult, type Invoker } from "./types.js";

/** `stakeEntry` is the stake entry PDA. */
export interface IRequestUnstakeParams {
  stakeEntry: string | PublicKey;
}

/** Creates no token accounts and closes no reward entries. */
export async function requestUnstake(
  params: IRequestUnstakeParams,
  invoker: Invoker,
  env: Env,
): Promise<InstructionResult> {
  const client = createClientFromEnv(env);
  const authority = normalizeInvoker(invoker).publicKey;

  const instruction = await client.programs.stakePoolProgram.methods
    .requestUnstake()
    .accounts({
      stakeEntry: pk(params.stakeEntry),
      authority,
    })
    .instruction();

  return { instructions: [instruction] };
}
