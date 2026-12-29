import { type PublicKey } from "@solana/web3.js";
import BN from "bn.js";
import { type Invoker } from "@streamflow/common";

import type { ICreateLinearStreamData } from "../types.js";
import type { CreateInstructionResult, Env, NativeOptions } from "./types.js";
import { create } from "./create.js";

/** Inputs for createLock: one recipient, amount, and unlock time. */
export interface ICreateLockParams {
  recipient: string;
  tokenId: string;
  amount: BN;
  unlockDate: number;
  name: string;
  transferableByRecipient?: boolean;
  partner?: string;
  tokenProgramId?: string | PublicKey;
}

/** Turns lock inputs into linear stream data with a cliff at unlockDate and a period of 1. */
export function buildLockParams(params: ICreateLockParams): ICreateLinearStreamData {
  if (params.amount.ltn(1)) {
    throw new Error("Lock amount must be greater than or equal to 1");
  }

  return {
    recipient: params.recipient,
    tokenId: params.tokenId,
    amount: params.amount,
    start: params.unlockDate,
    cliff: params.unlockDate,
    period: 1,
    cliffAmount: params.amount,
    amountPerPeriod: new BN(1),
    name: params.name,
    canTopup: false,
    cancelableBySender: false,
    cancelableByRecipient: false,
    transferableBySender: false,
    transferableByRecipient: params.transferableByRecipient ?? false,
    automaticWithdrawal: false,
    withdrawalFrequency: 0,
    ...(params.partner !== undefined && { partner: params.partner }),
    ...(params.tokenProgramId !== undefined && { tokenProgramId: params.tokenProgramId }),
  };
}

/** Creates a token lock: the full amount unlocks at unlockDate. */
export async function createLock(
  params: ICreateLockParams,
  invoker: Invoker,
  env: Env & NativeOptions,
): Promise<CreateInstructionResult> {
  return create(buildLockParams(params), invoker, env);
}
