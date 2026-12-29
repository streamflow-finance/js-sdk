import { type PublicKey } from "@solana/web3.js";
import { normalizeInvoker, pk, type Invoker } from "@streamflow/common";

import { createClientFromEnv, type Env, type InstructionResult } from "./types.js";

/** `shouldClose` also closes the entry and returns the rent. */
export interface IUnstakeParams {
  stakePool: string | PublicKey;
  stakePoolMint: string | PublicKey;
  nonce: number;
  tokenProgramId?: string | PublicKey;
  shouldClose?: boolean;
}

/** The stake pool mint ATA must exist. */
export async function unstake(params: IUnstakeParams, invoker: Invoker, env: Env): Promise<InstructionResult> {
  const client = createClientFromEnv(env);

  const { ixs } = await client.prepareUnstakeInstructions(
    {
      stakePool: pk(params.stakePool),
      stakePoolMint: pk(params.stakePoolMint),
      nonce: params.nonce,
      tokenProgramId: params.tokenProgramId && pk(params.tokenProgramId),
      shouldClose: params.shouldClose ?? false,
    },
    { invoker: normalizeInvoker(invoker) },
  );

  return { instructions: ixs };
}
