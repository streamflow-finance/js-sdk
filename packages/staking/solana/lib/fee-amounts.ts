import type { TransferFeeConfig } from "@solana/spl-token";
import type { Connection } from "@solana/web3.js";
import type BN from "bn.js";
import { divCeilN } from "@streamflow/common";

import { DEFAULT_FEE_BN, FEE_PRECISION_FACTOR_BN, SCALE_PRECISION_FACTOR, U64_MAX } from "../constants.js";

export const calculateFeeAmount = (amount: BN, fee: BN = DEFAULT_FEE_BN) => {
  if (fee.eq(FEE_PRECISION_FACTOR_BN)) {
    return amount;
  }
  return amount.mul(fee).div(FEE_PRECISION_FACTOR_BN);
};

export const calculateDecimalsShift = (maxWeight: bigint, maxShift = 999) => {
  if (maxShift == 0) {
    return 0;
  }

  let decimalsShift = 0;
  while ((maxWeight * U64_MAX) / BigInt(SCALE_PRECISION_FACTOR) / BigInt(10 ** decimalsShift) > U64_MAX) {
    decimalsShift += 1;
    if (decimalsShift == maxShift) {
      return maxShift;
    }
  }
  return decimalsShift;
};

export async function calculateAmountWithTransferFees(
  connection: Connection,
  transferFeeConfig: TransferFeeConfig,
  transferAmount: bigint,
): Promise<{ transferAmount: bigint; feeCharged: bigint }> {
  const epoch = await connection.getEpochInfo();
  const transferFee =
    epoch.epoch >= transferFeeConfig.newerTransferFee.epoch
      ? transferFeeConfig.newerTransferFee
      : transferFeeConfig.olderTransferFee;
  const transferFeeBasisPoints = BigInt(transferFee.transferFeeBasisPoints);
  let feeCharged = BigInt(0);

  if (transferFeeBasisPoints !== BigInt(0) && transferAmount > BigInt(0)) {
    const denominator = 10_000n - transferFeeBasisPoints;
    // A 100% fee has no finite pre-fee amount, so only the maximum fee bounds it.
    const fee =
      denominator === BigInt(0)
        ? transferFee.maximumFee
        : divCeilN(transferAmount * 10_000n, denominator) - transferAmount;

    feeCharged = fee > transferFee.maximumFee ? transferFee.maximumFee : fee;
    // Add the capped fee, otherwise the recipient gets more than the requested amount.
    transferAmount += feeCharged;
  }

  return { transferAmount, feeCharged };
}
