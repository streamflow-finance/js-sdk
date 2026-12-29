import { type PublicKey } from "@solana/web3.js";

import { type ICreateDistributorData, type IInteractExt } from "../types.js";
import type { ICreateAirdropTreeResult } from "./create-airdrop-tree.js";
import type { Env, InstructionResult, Invoker } from "./types.js";
import { createClientFromEnv, normalizeInvoker } from "./types.js";

/**
 * Vesting schedule: `instant` releases everything at the start, `vested` unlocks linearly between the two timestamps.
 */
export type AirdropSchedule =
  | { kind: "instant"; startVestingTs: number }
  | { kind: "vested"; unlockPeriod: number; startVestingTs: number; endVestingTs: number };

export interface ICreateAirdropParams {
  tree: ICreateAirdropTreeResult;
  unlockPeriod: number;
  startVestingTs: number;
  endVestingTs: number;
  clawbackStartTs: number;
  claimsClosableByAdmin: boolean;
  claimsClosableByClaimant?: boolean;
  claimsLimit?: number;
}

export interface CreateAirdropInstructionResult extends InstructionResult {
  distributorPublicKey: PublicKey;
}

export function buildAirdropSchedule({
  unlockPeriod,
  startVestingTs,
  endVestingTs,
}: Pick<ICreateAirdropParams, "unlockPeriod" | "startVestingTs" | "endVestingTs">): AirdropSchedule {
  if (endVestingTs === startVestingTs) {
    return { kind: "instant", startVestingTs };
  }

  return { kind: "vested", unlockPeriod, startVestingTs, endVestingTs };
}

function resolveVestingParams(schedule: AirdropSchedule): {
  unlockPeriod: number;
  startVestingTs: number;
  endVestingTs: number;
} {
  switch (schedule.kind) {
    case "instant":
      return { unlockPeriod: 1, startVestingTs: schedule.startVestingTs, endVestingTs: schedule.startVestingTs };
    case "vested":
      return {
        unlockPeriod: schedule.unlockPeriod,
        startVestingTs: schedule.startVestingTs,
        endVestingTs: schedule.endVestingTs,
      };
    default: {
      const exhaustive: never = schedule;
      throw new Error(`Unsupported airdrop schedule: ${JSON.stringify(exhaustive)}`);
    }
  }
}

export function buildCreateDistributorData(params: ICreateAirdropParams): ICreateDistributorData {
  return {
    mint: params.tree.mint,
    version: params.tree.version,
    root: params.tree.merkleRoot,
    maxNumNodes: params.tree.maxNumNodes,
    maxTotalClaim: params.tree.maxTotalClaim,
    ...resolveVestingParams(buildAirdropSchedule(params)),
    clawbackStartTs: params.clawbackStartTs,
    claimsClosableByAdmin: params.claimsClosableByAdmin,
    claimsClosableByClaimant: params.claimsClosableByClaimant,
    claimsLimit: params.claimsLimit,
  };
}

/**
 * Returns the instructions that create the distributor and fund its vault, plus `distributorPublicKey`.
 * There is no `isNative` option, so the function does not create the wrapped SOL account.
 */
export async function createAirdrop(
  params: ICreateAirdropParams,
  invoker: Invoker,
  env: Env,
): Promise<CreateAirdropInstructionResult> {
  const client = createClientFromEnv(env);

  const { distributorPublicKey, ixs } = await client.prepareCreateInstructions(buildCreateDistributorData(params), {
    invoker: normalizeInvoker(invoker) as IInteractExt["invoker"],
  });

  return { instructions: ixs, distributorPublicKey };
}
