import { type Address } from "@coral-xyz/anchor";
import { type PublicKey } from "@solana/web3.js";
import type BN from "bn.js";
import { getBN } from "@streamflow/common";

import { ALIGNED_PRECISION_FACTOR_POW } from "../constants.js";
import type { ICreateAlignedStreamData, OracleTypeName } from "../types.js";
import type { CreateInstructionResult, Env, Invoker, NativeOptions } from "./types.js";
import { buildVestingParams } from "./create-vesting.js";
import { create } from "./create.js";

export interface ICreatePriceVestingParams {
  recipient: string;
  tokenId: string;
  amount: BN;
  start: number;
  period: number;
  name: string;
  endDate?: number;
  duration?: number;
  cliffAmount?: BN;
  amountPerPeriod?: BN;
  cancelableBySender?: boolean;
  canTopup?: boolean;
  automaticWithdrawal?: boolean;
  withdrawalFrequency?: number;
  transferableBySender?: boolean;
  transferableByRecipient?: boolean;
  targetDuration: number;
  maxDuration: number;
  oracleType: OracleTypeName;
  priceOracle: Address;
  maxPrice: BN;
  partner?: string;
  tokenProgramId?: string | PublicKey;
}

function computeMinPercentage(targetDuration: number, maxDuration: number, period: number): BN {
  if (period <= 0) {
    throw new Error("Price ratio period must be greater than 0");
  }
  if (maxDuration < targetDuration) {
    throw new Error("maxDuration must be greater than or equal to targetDuration");
  }

  const releasesAtMax = Math.floor(maxDuration / period);
  if (releasesAtMax <= 0) {
    throw new Error("Release count at maxDuration must be greater than 0");
  }

  const releases = Math.floor(targetDuration / period);
  return getBN((releases / releasesAtMax) * 100, ALIGNED_PRECISION_FACTOR_POW);
}

export function buildPriceVestingParams(params: ICreatePriceVestingParams): ICreateAlignedStreamData {
  const minPercentage = computeMinPercentage(params.targetDuration, params.maxDuration, params.period);

  return {
    ...buildVestingParams(params),
    minPrice: 0,
    maxPrice: params.maxPrice,
    minPercentage,
    maxPercentage: 100,
    oracleType: params.oracleType,
    priceOracle: params.priceOracle,
  };
}

export async function createPriceVesting(
  params: ICreatePriceVestingParams,
  invoker: Invoker,
  env: Env & NativeOptions,
): Promise<CreateInstructionResult> {
  return create(buildPriceVestingParams(params), invoker, env);
}
