import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { type PublicKey } from "@solana/web3.js";
import { checkOrCreateAtaBatch, normalizeInvoker, pk } from "@streamflow/common";
import type BN from "bn.js";

import { type SolanaStakingClient } from "../client.js";
import { deriveStakeMintPDA } from "../lib/derive-accounts.js";
import { createClientFromEnv, type Env, type InstructionResult, type Invoker } from "./types.js";

/** Reward pool to create a stake entry for; its keys are `mint` and `nonce`, unlike `claimRewards`. */
export interface StakeRewardPool {
  mint: string | PublicKey;
  nonce: number;
  tokenProgramId?: string | PublicKey;
  rewardPoolType?: "fixed" | "dynamic";
}

/**
 * Inputs for staking into a pool and creating reward entries.
 * `rewardPools` items use `mint` and `nonce`; `claimRewards` expects `rewardMint` and `rewardPoolNonce`.
 */
export interface IStakeParams {
  stakePool: string | PublicKey;
  stakePoolMint: string | PublicKey;
  amount: BN;
  duration: BN;
  nonce?: number;
  tokenProgramId?: string | PublicKey;
  rewardPools?: StakeRewardPool[];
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
 * Builds the stake pool mint and stake mint ATA instructions, the stake instruction, and reward entries.
 * `rewardPoolType` defaults to `"fixed"` and `tokenProgramId` to the SPL Token program.
 * Pass the mint owner for Token-2022 mints.
 */
export async function stake(params: IStakeParams, invoker: Invoker, env: Env): Promise<InstructionResult> {
  const client = createClientFromEnv(env);
  const normalizedInvoker = normalizeInvoker(invoker);
  const authority = normalizedInvoker.publicKey;
  if (!authority) {
    throw new Error("Invoker publicKey is not available");
  }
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
