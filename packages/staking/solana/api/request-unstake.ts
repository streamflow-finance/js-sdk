import { type PublicKey } from "@solana/web3.js";
import { pk } from "@streamflow/common";

import { createClientFromEnv, type Env, type InstructionResult, type Invoker } from "./types.js";

export interface IRequestUnstakeParams {
  stakeEntry: string | PublicKey;
}

export async function requestUnstake(
  params: IRequestUnstakeParams,
  invoker: Invoker,
  env: Env,
): Promise<InstructionResult> {
  const client = createClientFromEnv(env);
  const authority = invoker.publicKey;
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
