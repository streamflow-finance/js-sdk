import { getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { type PublicKey } from "@solana/web3.js";
import { checkOrCreateAtaBatch, normalizeInvoker, pk } from "@streamflow/common";

import { deriveRewardPoolPDA, deriveStakeEntryPDA } from "../lib/derive-accounts.js";
import { createClientFromEnv, type Env, type InstructionResult, type Invoker } from "./types.js";

/** Reward pool claim target; its keys are `rewardMint` and `rewardPoolNonce`, unlike the `stake` shape. */
export interface ClaimRewardsRewardPool {
  rewardMint: string | PublicKey;
  rewardPoolNonce: number;
  tokenProgramId?: string | PublicKey;
  rewardPoolType?: "fixed" | "dynamic";
  rewardPool?: string | PublicKey;
  governor?: string | PublicKey;
  vote?: string | PublicKey;
}

/** Inputs for claiming rewards from fixed or dynamic reward pools. */
export interface IClaimRewardsParams {
  stakePool: string | PublicKey;
  stakePoolMint: string | PublicKey;
  depositNonce: number;
  rewardPools: ClaimRewardsRewardPool[];
  tokenProgramId?: string | PublicKey;
  allowOwnerOffCurve?: boolean;
}

function assertNever(value: never): never {
  throw new Error(`Unsupported reward pool type: ${String(value)}`);
}

/**
 * Builds the reward mint ATA and claim instructions for each reward pool. It creates a missing
 * reward entry only for a fixed pool; a dynamic claim needs an existing entry. `rewardPoolType`
 * defaults to `"fixed"` and `tokenProgramId` to the SPL Token program; pass the mint owner for Token-2022.
 */
export async function claimRewards(
  params: IClaimRewardsParams,
  invoker: Invoker,
  env: Env,
): Promise<InstructionResult> {
  const client = createClientFromEnv(env);
  const normalizedInvoker = normalizeInvoker(invoker);
  const authority = normalizedInvoker.publicKey;
  if (!authority) {
    throw new Error("Invoker publicKey is not available");
  }
  const stakePool = pk(params.stakePool);
  const stakePoolMint = pk(params.stakePoolMint);
  const stakeEntry = deriveStakeEntryPDA(
    client.getCurrentProgramId("stakePoolProgram"),
    stakePool,
    authority,
    params.depositNonce,
  );
  const extParams = { invoker: normalizedInvoker };

  const instructions = (
    await Promise.all(
      params.rewardPools.map(async (rewardPool) => {
        const rewardMint = pk(rewardPool.rewardMint);
        const tokenProgramId = pk(rewardPool.tokenProgramId ?? params.tokenProgramId ?? TOKEN_PROGRAM_ID);
        const rewardPoolType = rewardPool.rewardPoolType ?? "fixed";
        const ixs = await checkOrCreateAtaBatch(
          client.connection,
          [authority],
          rewardMint,
          normalizedInvoker,
          tokenProgramId,
        );

        switch (rewardPoolType) {
          case "fixed": {
            const rewardPoolProgram = client.programs.rewardPoolProgram;
            const rewardPoolKey = deriveRewardPoolPDA(
              rewardPoolProgram.programId,
              stakePool,
              rewardMint,
              rewardPool.rewardPoolNonce,
            );
            const rewardEntries = await client.searchRewardEntries({ rewardPool: rewardPoolKey, stakeEntry });

            if (rewardEntries.length === 0) {
              const { ixs: createRewardEntryInstructions } = await client.prepareCreateRewardEntryInstructions(
                {
                  stakePool,
                  stakePoolMint,
                  rewardMint,
                  depositNonce: params.depositNonce,
                  rewardPoolNonce: rewardPool.rewardPoolNonce,
                  tokenProgramId,
                  rewardPoolType,
                },
                extParams,
              );
              ixs.push(...createRewardEntryInstructions);
            }

            const { ixs: claimInstructions } = await client.prepareClaimRewardsInstructions(
              {
                stakePool,
                stakePoolMint,
                rewardMint,
                depositNonce: params.depositNonce,
                rewardPoolNonce: rewardPool.rewardPoolNonce,
                tokenProgramId,
                rewardPoolType,
                governor: rewardPool.governor && pk(rewardPool.governor),
                vote: rewardPool.vote && pk(rewardPool.vote),
              },
              extParams,
            );
            ixs.push(...claimInstructions);

            return ixs;
          }
          case "dynamic": {
            const dynamicProgram = client.programs.rewardPoolDynamicProgram;
            const rewardPoolKey = rewardPool.rewardPool
              ? pk(rewardPool.rewardPool)
              : deriveRewardPoolPDA(dynamicProgram.programId, stakePool, rewardMint, rewardPool.rewardPoolNonce);
            const claimInstruction = await dynamicProgram.methods
              .claimRewards()
              .accounts({
                rewardPool: rewardPoolKey,
                stakeEntry,
                to: getAssociatedTokenAddressSync(
                  rewardMint,
                  authority,
                  params.allowOwnerOffCurve ?? false,
                  tokenProgramId,
                ),
                claimant: authority,
                governor: rewardPool.governor ? pk(rewardPool.governor) : null,
                vote: rewardPool.vote ? pk(rewardPool.vote) : null,
                tokenProgram: tokenProgramId,
              })
              .instruction();
            ixs.push(claimInstruction);

            return ixs;
          }
          default:
            return assertNever(rewardPoolType);
        }
      }),
    )
  ).flat();

  return { instructions };
}
