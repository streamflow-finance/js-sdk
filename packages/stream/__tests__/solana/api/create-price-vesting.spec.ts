import BN from "bn.js";
import { Keypair, PublicKey } from "@solana/web3.js";
import { getBN } from "@streamflow/common";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ALIGNED_PRECISION_FACTOR_POW } from "../../../solana/constants.js";
import type { SolanaStreamClient } from "../../../solana/StreamClient.js";

const mockCreate = vi.fn();
vi.mock("../../../solana/api/create.js", () => ({
  create: (...args: unknown[]) => mockCreate(...args),
}));

function makeEnv(overrides: Record<string, unknown> = {}) {
  return {
    client: {} as unknown as SolanaStreamClient,
    programId: PublicKey.unique(),
    rpcUrl: "https://api.mainnet-beta.solana.com",
    ...overrides,
  };
}

function expectBN(value: number | BN, expected: BN) {
  expect(value).toBeInstanceOf(BN);
  expect((value as BN).eq(expected)).toBe(true);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("buildPriceVestingParams()", () => {
  async function importBuildPriceVestingParams() {
    const { buildPriceVestingParams } = await import("../../../solana/api/create-price-vesting.js");
    return buildPriceVestingParams;
  }

  const baseParams = () => ({
    recipient: Keypair.generate().publicKey.toBase58(),
    tokenId: Keypair.generate().publicKey.toBase58(),
    amount: new BN(1_000_000_000_000),
    start: 1700000000,
    period: 10,
    name: "Price Vesting",
    duration: 100,
    targetDuration: 30,
    maxDuration: 90,
    oracleType: "switchboard" as const,
    priceOracle: Keypair.generate().publicKey.toBase58(),
    maxPrice: new BN(150_000_000_000),
  });

  it("computes minPercentage from the target/max release-count ratio", async () => {
    const buildPriceVestingParams = await importBuildPriceVestingParams();
    const params = baseParams();
    const result = buildPriceVestingParams(params);

    const expected = getBN((Math.floor(30 / 10) / Math.floor(90 / 10)) * 100, ALIGNED_PRECISION_FACTOR_POW);

    expectBN(result.minPercentage, expected);
    expect(result.minPrice).toBe(0);
    expectBN(result.maxPrice, params.maxPrice);
    expect(result.maxPercentage).toBe(100);
    expect(result.oracleType).toBe(params.oracleType);
    expect(result.priceOracle).toBe(params.priceOracle);
  });

  it("keeps the stream schedule from the vesting duration, not target/max duration", async () => {
    const buildPriceVestingParams = await importBuildPriceVestingParams();
    const params = baseParams();
    const result = buildPriceVestingParams(params);

    expect(result.start).toBe(params.start);
    expect(result.cliff).toBe(params.start);
    expect(result.period).toBe(10);
    expect(result.cliffAmount.eq(new BN(0))).toBe(true);
    // duration 100 / period 10 = 10 release periods (not target 30 or max 90)
    expect(result.amountPerPeriod.eq(params.amount.addn(9).divn(10))).toBe(true);
  });

  it("sets vesting defaults and propagates optional fields", async () => {
    const buildPriceVestingParams = await importBuildPriceVestingParams();
    const partner = Keypair.generate().publicKey.toBase58();
    const tokenProgramId = PublicKey.unique().toBase58();
    const result = buildPriceVestingParams({ ...baseParams(), partner, tokenProgramId });

    expect(result.canTopup).toBe(false);
    expect(result.cancelableByRecipient).toBe(false);
    expect(result.cancelableBySender).toBe(false);
    expect(result.transferableBySender).toBe(false);
    expect(result.transferableByRecipient).toBe(false);
    expect(result.automaticWithdrawal).toBe(false);
    expect(result.withdrawalFrequency).toBe(0);
    expect(result.partner).toBe(partner);
    expect(result.tokenProgramId).toBe(tokenProgramId);
  });

  it("omits optional partner and tokenProgramId when not provided", async () => {
    const buildPriceVestingParams = await importBuildPriceVestingParams();
    const result = buildPriceVestingParams(baseParams());

    expect("partner" in result).toBe(false);
    expect("tokenProgramId" in result).toBe(false);
  });

  it("throws when the ratio period is 0", async () => {
    const buildPriceVestingParams = await importBuildPriceVestingParams();
    const params = { ...baseParams(), period: 0 };

    expect(() => buildPriceVestingParams(params)).toThrow("Price ratio period must be greater than 0");
  });

  it("throws when maxDuration is less than targetDuration", async () => {
    const buildPriceVestingParams = await importBuildPriceVestingParams();
    const params = { ...baseParams(), targetDuration: 100, maxDuration: 90 };

    expect(() => buildPriceVestingParams(params)).toThrow(
      "maxDuration must be greater than or equal to targetDuration",
    );
  });

  it("throws when the release count at maxDuration is 0", async () => {
    const buildPriceVestingParams = await importBuildPriceVestingParams();
    const params = { ...baseParams(), targetDuration: 30, maxDuration: 90, period: 100 };

    expect(() => buildPriceVestingParams(params)).toThrow("Release count at maxDuration must be greater than 0");
  });
});

describe("createPriceVesting()", () => {
  async function importCreatePriceVesting() {
    const { createPriceVesting } = await import("../../../solana/api/create-price-vesting.js");
    return createPriceVesting;
  }

  const createResult = () => {
    const instruction = { programId: PublicKey.unique() };
    return {
      instructions: [instruction],
      signers: undefined,
      metadata: undefined,
      metadataPubKey: PublicKey.unique(),
    };
  };

  it("delegates to create() with aligned price vesting params and returns its result", async () => {
    const createPriceVesting = await importCreatePriceVesting();
    const expected = createResult();
    mockCreate.mockResolvedValue(expected);

    const params = {
      recipient: Keypair.generate().publicKey.toBase58(),
      tokenId: Keypair.generate().publicKey.toBase58(),
      amount: new BN(5_000_000_000_000),
      start: 1_700_000_000,
      period: 86400,
      name: "Price Vesting",
      duration: 2_592_000,
      targetDuration: 30 * 86400,
      maxDuration: 90 * 86400,
      oracleType: "pyth" as const,
      priceOracle: Keypair.generate().publicKey.toBase58(),
      maxPrice: new BN(250_000_000_000),
    };
    const invoker = { publicKey: Keypair.generate().publicKey };
    const env = makeEnv();

    const result = await createPriceVesting(params, invoker, env);

    expect(mockCreate).toHaveBeenCalledOnce();
    const [actualParams, actualInvoker, actualEnv] = mockCreate.mock.calls[0];

    const expectedMinPercentage = getBN(
      (Math.floor(params.targetDuration / params.period) / Math.floor(params.maxDuration / params.period)) * 100,
      ALIGNED_PRECISION_FACTOR_POW,
    );

    expect(actualParams.recipient).toBe(params.recipient);
    expect(actualParams.tokenId).toBe(params.tokenId);
    expect(actualParams.amount.eq(params.amount)).toBe(true);
    expect(actualParams.start).toBe(params.start);
    expect(actualParams.cliff).toBe(params.start);
    expect(actualParams.period).toBe(params.period);
    expect(actualParams.minPrice).toBe(0);
    expect(actualParams.maxPrice.eq(params.maxPrice)).toBe(true);
    expect(actualParams.minPercentage.eq(expectedMinPercentage)).toBe(true);
    expect(actualParams.maxPercentage).toBe(100);
    expect(actualParams.oracleType).toBe(params.oracleType);
    expect(actualParams.priceOracle).toBe(params.priceOracle);
    expect(actualInvoker).toBe(invoker);
    expect(actualEnv).toBe(env);
    expect(result).toBe(expected);
  });
});
