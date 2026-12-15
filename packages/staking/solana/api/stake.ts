import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { type PublicKey } from "@solana/web3.js";
import { checkOrCreateAtaBatch, invariant, normalizeInvoker, pk } from "@streamflow/common";
import type BN from "bn.js";

import { type SolanaStakingClient } from "../client.js";
import { deriveStakeMintPDA } from "../lib/derive-accounts.js";
import { createClientFromEnv, type Env, type InstructionResult, type Invoker, type RewardPoolRef } from "./types.js";

export interface IStakeParams {
  stakePool: string | PublicKey;
  stakePoolMint: string | PublicKey;
  amount: BN;
  duration: BN;
  nonce?: number;
  tokenProgramId?: string | PublicKey;
  rewardPools?: RewardPoolRef[];
}

async function findNextFreeNonce(
  client: SolanaStakingClient,
  stakePool: PublicKey,
  authority: PublicKey,
): Promise<number> {
  const entries = await client.searchStakeEntries({ stakePool, authority });
  const usedNonces = new Set(entries.map(({ account }) => account.nonce));

  let nonce = 0;
  while (usedNonces.has(nonce)) {
    nonce += 1;
  }

  return nonce;
}

/**
 * Reads the chain to create only the missing stake-pool and stake-mint ATAs. `rewardPoolType` defaults
 * to `"fixed"`.
 */
export async function stake(params: IStakeParams, invoker: Invoker, env: Env): Promise<InstructionResult> {
  const client = createClientFromEnv(env);
  const normalizedInvoker = normalizeInvoker(invoker);
  const authority = normalizedInvoker.publicKey;
  invariant(authority, "Invoker publicKey is not available");
  const stakePool = pk(params.stakePool);
  const stakePoolMint = pk(params.stakePoolMint);
  const tokenProgramId = pk(params.tokenProgramId ?? TOKEN_PROGRAM_ID);
  const nonce = params.nonce ?? (await findNextFreeNonce(client, stakePool, authority));
  const stakeMint = deriveStakeMintPDA(client.getCurrentProgramId("stakePoolProgram"), stakePool);

  const tokenAccountInstructions = (
    await Promise.all([
      checkOrCreateAtaBatch(client.connection, [authority], stakePoolMint, normalizedInvoker, tokenProgramId),
      checkOrCreateAtaBatch(client.connection, [authority], stakeMint, normalizedInvoker, tokenProgramId),
    ])
  ).flat();

  const extParams = { invoker: normalizedInvoker };

  const { ixs: stakeInstructions } = await client.prepareStakeInstructions(
    {
      stakePool,
      stakePoolMint,
      nonce,
      amount: params.amount,
      duration: params.duration,
      tokenProgramId,
    },
    extParams,
  );

  const rewardEntryInstructions = (
    await Promise.all(
      (params.rewardPools ?? []).map((rewardPool) =>
        client.prepareCreateRewardEntryInstructions(
          {
            stakePool,
            stakePoolMint,
            rewardMint: pk(rewardPool.mint),
            depositNonce: nonce,
            rewardPoolNonce: rewardPool.nonce,
            tokenProgramId: pk(rewardPool.tokenProgramId ?? tokenProgramId),
            rewardPoolType: rewardPool.rewardPoolType ?? "fixed",
          },
          extParams,
        ),
      ),
    )
  ).flatMap(({ ixs }) => ixs);

  return { instructions: [...tokenAccountInstructions, ...stakeInstructions, ...rewardEntryInstructions] };
}
