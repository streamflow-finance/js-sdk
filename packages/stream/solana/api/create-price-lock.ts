import { type Address } from "@coral-xyz/anchor";
import { type PublicKey } from "@solana/web3.js";
import type BN from "bn.js";

import type { ICreateAlignedStreamData, OracleTypeName } from "../types.js";
import type { CreateInstructionResult, Env, Invoker, NativeOptions } from "./types.js";
import { buildLockParams } from "./create-lock.js";
import { create } from "./create.js";

export interface ICreatePriceLockParams {
  recipient: string;
  tokenId: string;
  amount: BN;
  unlockDate: number;
  name: string;
  oracleType: OracleTypeName;
  priceOracle: Address;
  maxPrice: BN;
  floorPrice?: number;
  expiryTime?: number;
  transferableByRecipient?: boolean;
  partner?: string;
  tokenProgramId?: string | PublicKey;
}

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

export async function createPriceLock(
  params: ICreatePriceLockParams,
  invoker: Invoker,
  env: Env & NativeOptions,
): Promise<CreateInstructionResult> {
  return create(buildPriceLockParams(params), invoker, env);
}
