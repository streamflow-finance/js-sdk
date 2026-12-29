import { type PublicKey } from "@solana/web3.js";
import type BN from "bn.js";
import { type Invoker } from "@streamflow/common";

import type { ICreateAlignedStreamData, OracleTypeName } from "../types.js";
import type { CreateInstructionResult, Env, NativeOptions } from "./types.js";
import { buildLockParams } from "./create-lock.js";
import { create } from "./create.js";

/** Inputs for createPriceLock: lock fields plus the oracle, maxPrice, and optional floor and expiry. */
export interface ICreatePriceLockParams {
  recipient: string;
  tokenId: string;
  amount: BN;
  unlockDate: number;
  name: string;
  oracleType: OracleTypeName;
  priceOracle: string | PublicKey;
  maxPrice: BN;
  floorPrice?: number;
  expiryTime?: number;
  transferableByRecipient?: boolean;
  partner?: string;
  tokenProgramId?: string | PublicKey;
}

/**
 * Turns price lock inputs into aligned data: minPrice is maxPrice - 1, minPercentage is 0, maxPercentage is 100.
 * expiryPercentage is 100 only when expiryTime is set; floorPrice defaults to 0. The aligned program requires
 * expiryTime greater than start and floorPrice below minPrice.
 */
export function buildPriceLockParams(params: ICreatePriceLockParams): ICreateAlignedStreamData {
  return {
    ...buildLockParams(params),
    minPrice: params.maxPrice.subn(1),
    maxPrice: params.maxPrice,
    minPercentage: 0,
    maxPercentage: 100,
    oracleType: params.oracleType,
    priceOracle: params.priceOracle,
    floorPrice: params.floorPrice ?? 0,
    ...(params.expiryTime !== undefined && { expiryTime: params.expiryTime, expiryPercentage: 100 }),
  };
}

/**
 * Builds create instructions for a price lock. The returned data sets cliff to unlockDate, cliffAmount to amount,
 * and period to 1, which the aligned program rejects with CliffNotSupported and PeriodTooShort. Pass
 * ICreateAlignedStreamData to create with cliff and cliffAmount 0 and period at least 30; tickSize and skipInitial
 * cannot be overridden.
 */
export async function createPriceLock(
  params: ICreatePriceLockParams,
  invoker: Invoker,
  env: Env & NativeOptions,
): Promise<CreateInstructionResult> {
  return create(buildPriceLockParams(params), invoker, env);
}
