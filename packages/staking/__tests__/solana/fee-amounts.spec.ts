import { calculateFee, type TransferFee, type TransferFeeConfig } from "@solana/spl-token";
import { type Connection, PublicKey } from "@solana/web3.js";
import { describe, expect, it } from "vitest";

import { calculateAmountWithTransferFees } from "../../solana/lib/fee-amounts.js";

const U64_MAX = 2n ** 64n - 1n;

const connectionAtEpoch = (epoch: number) => ({ getEpochInfo: async () => ({ epoch }) }) as unknown as Connection;

const transferFee = (transferFeeBasisPoints: number, maximumFee: bigint, epoch = 0n): TransferFee => ({
  epoch,
  maximumFee,
  transferFeeBasisPoints,
});

const feeConfig = (newerTransferFee: TransferFee, olderTransferFee = newerTransferFee): TransferFeeConfig => ({
  transferFeeConfigAuthority: PublicKey.default,
  withdrawWithheldAuthority: PublicKey.default,
  withheldAmount: 0n,
  olderTransferFee,
  newerTransferFee,
});

describe("calculateAmountWithTransferFees", () => {
  it("adds only the maximum fee when the fee is capped", async () => {
    const fee = transferFee(500, 5_000n);

    await expect(calculateAmountWithTransferFees(connectionAtEpoch(1), feeConfig(fee), 1_000_000n)).resolves.toEqual({
      transferAmount: 1_005_000n,
      feeCharged: 5_000n,
    });
  });

  it("adds the maximum fee when the fee is 100%", async () => {
    const fee = transferFee(10_000, 5_000n);

    await expect(calculateAmountWithTransferFees(connectionAtEpoch(1), feeConfig(fee), 1_000_000n)).resolves.toEqual({
      transferAmount: 1_005_000n,
      feeCharged: 5_000n,
    });
  });

  it("returns the amount unchanged when there is no fee", async () => {
    const fee = transferFee(0, 5_000n);

    await expect(calculateAmountWithTransferFees(connectionAtEpoch(1), feeConfig(fee), 1_000_000n)).resolves.toEqual({
      transferAmount: 1_000_000n,
      feeCharged: 0n,
    });
  });

  it("uses the older fee until the epoch of the newer one", async () => {
    const config = feeConfig(transferFee(500, U64_MAX, 10n), transferFee(100, U64_MAX));

    const before = await calculateAmountWithTransferFees(connectionAtEpoch(9), config, 990_000n);
    const after = await calculateAmountWithTransferFees(connectionAtEpoch(10), config, 950_000n);

    expect(before).toEqual({ transferAmount: 1_000_000n, feeCharged: 10_000n });
    expect(after).toEqual({ transferAmount: 1_000_000n, feeCharged: 50_000n });
  });

  // TransferCheckedWithFee fails unless the passed fee equals the one the token program computes.
  it("delivers exactly the requested amount and matches the token program's fee", async () => {
    for (const basisPoints of [1, 30, 100, 500, 3_333, 9_999, 10_000]) {
      for (const maximumFee of [0n, 1n, 7n, 5_000n, 10n ** 12n]) {
        for (const amount of [0n, 1n, 2n, 99n, 10_001n, 1_000_000n, 123_456_789_012n]) {
          const fee = transferFee(basisPoints, maximumFee);
          const result = await calculateAmountWithTransferFees(connectionAtEpoch(1), feeConfig(fee), amount);
          const label = `${basisPoints} bps, max ${maximumFee}, amount ${amount}`;

          expect(result.feeCharged, label).toBe(calculateFee(fee, result.transferAmount));
          expect(result.transferAmount - result.feeCharged, label).toBe(amount);
        }
      }
    }
  });
});
