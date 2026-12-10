import BN from "bn.js";
import { Keypair, PublicKey } from "@solana/web3.js";
import { beforeEach, describe, expect, it, vi } from "vitest";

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

describe("buildPriceLockParams()", () => {
  async function importBuildPriceLockParams() {
    const { buildPriceLockParams } = await import("../../../solana/api/create-price-lock.js");
    return buildPriceLockParams;
  }

  const baseParams = () => ({
    recipient: Keypair.generate().publicKey.toBase58(),
    tokenId: Keypair.generate().publicKey.toBase58(),
    amount: new BN(1_000_000_000),
    unlockDate: 1700000000,
    name: "Price Lock",
    oracleType: "pyth" as const,
    priceOracle: Keypair.generate().publicKey.toBase58(),
    maxPrice: new BN(150_000_000_000),
  });

  it("sets lock defaults and aligned price fields", async () => {
    const buildPriceLockParams = await importBuildPriceLockParams();
    const params = baseParams();
    const result = buildPriceLockParams(params);

    expect(result.start).toBe(params.unlockDate);
    expect(result.cliff).toBe(params.unlockDate);
    expect(result.period).toBe(1);
    expect(result.cliffAmount.eq(params.amount)).toBe(true);
    expect(result.amountPerPeriod.eq(new BN(1))).toBe(true);
    expect(result.canTopup).toBe(false);
    expect(result.cancelableBySender).toBe(false);
    expect(result.cancelableByRecipient).toBe(false);
    expect(result.transferableBySender).toBe(false);
    expect(result.transferableByRecipient).toBe(false);
    expect(result.automaticWithdrawal).toBe(false);
    expect(result.withdrawalFrequency).toBe(0);
    expectBN(result.minPrice, params.maxPrice.subn(1));
    expectBN(result.maxPrice, params.maxPrice);
    expect(result.minPercentage).toBe(0);
    expect(result.maxPercentage).toBe(100);
    expect(result.floorPrice).toBe(0);
    expect(result.oracleType).toBe(params.oracleType);
    expect(result.priceOracle).toBe(params.priceOracle);
  });

  it("omits expiry fields when expiryTime is not provided", async () => {
    const buildPriceLockParams = await importBuildPriceLockParams();
    const result = buildPriceLockParams(baseParams());

    expect("expiryTime" in result).toBe(false);
    expect("expiryPercentage" in result).toBe(false);
  });

  it("sets expiryPercentage to 100 when expiryTime is provided", async () => {
    const buildPriceLockParams = await importBuildPriceLockParams();
    const expiryTime = 1_800_000_000;
    const result = buildPriceLockParams({ ...baseParams(), expiryTime });

    expect(result.expiryTime).toBe(expiryTime);
    expect(result.expiryPercentage).toBe(100);
  });

  it("includes optional floorPrice when provided", async () => {
    const buildPriceLockParams = await importBuildPriceLockParams();
    const result = buildPriceLockParams({ ...baseParams(), floorPrice: 75 });

    expect(result.floorPrice).toBe(75);
  });

  it("propagates optional partner and tokenProgramId", async () => {
    const buildPriceLockParams = await importBuildPriceLockParams();
    const partner = Keypair.generate().publicKey.toBase58();
    const tokenProgramId = PublicKey.unique().toBase58();
    const result = buildPriceLockParams({ ...baseParams(), partner, tokenProgramId });

    expect(result.partner).toBe(partner);
    expect(result.tokenProgramId).toBe(tokenProgramId);
  });

  it("omits optional partner and tokenProgramId when not provided", async () => {
    const buildPriceLockParams = await importBuildPriceLockParams();
    const result = buildPriceLockParams(baseParams());

    expect("partner" in result).toBe(false);
    expect("tokenProgramId" in result).toBe(false);
  });

  it("throws for amount = 0", async () => {
    const buildPriceLockParams = await importBuildPriceLockParams();
    const params = { ...baseParams(), amount: new BN(0) };

    expect(() => buildPriceLockParams(params)).toThrow("Lock amount must be greater than or equal to 1");
  });
});

describe("createPriceLock()", () => {
  async function importCreatePriceLock() {
    const { createPriceLock } = await import("../../../solana/api/create-price-lock.js");
    return createPriceLock;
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

  it("delegates to create() with aligned price lock params and returns its result", async () => {
    const createPriceLock = await importCreatePriceLock();
    const expected = createResult();
    mockCreate.mockResolvedValue(expected);

    const params = {
      recipient: Keypair.generate().publicKey.toBase58(),
      tokenId: Keypair.generate().publicKey.toBase58(),
      amount: new BN(2_500_000_000),
      unlockDate: 1_800_000_000,
      name: "Price Lock",
      oracleType: "switchboard" as const,
      priceOracle: Keypair.generate().publicKey.toBase58(),
      maxPrice: new BN(125_000_000_000),
      floorPrice: 40,
      expiryTime: 1_900_000_000,
    };
    const invoker = { publicKey: Keypair.generate().publicKey };
    const env = makeEnv();

    const result = await createPriceLock(params, invoker, env);

    expect(mockCreate).toHaveBeenCalledOnce();
    const [actualParams, actualInvoker, actualEnv] = mockCreate.mock.calls[0];

    expect(actualParams.recipient).toBe(params.recipient);
    expect(actualParams.tokenId).toBe(params.tokenId);
    expect(actualParams.amount.eq(params.amount)).toBe(true);
    expect(actualParams.start).toBe(params.unlockDate);
    expect(actualParams.cliff).toBe(params.unlockDate);
    expect(actualParams.period).toBe(1);
    expect(actualParams.cliffAmount.eq(params.amount)).toBe(true);
    expect(actualParams.amountPerPeriod.eq(new BN(1))).toBe(true);
    expect(actualParams.minPrice.eq(params.maxPrice.subn(1))).toBe(true);
    expect(actualParams.maxPrice.eq(params.maxPrice)).toBe(true);
    expect(actualParams.minPercentage).toBe(0);
    expect(actualParams.maxPercentage).toBe(100);
    expect(actualParams.floorPrice).toBe(40);
    expect(actualParams.expiryTime).toBe(params.expiryTime);
    expect(actualParams.expiryPercentage).toBe(100);
    expect(actualParams.oracleType).toBe(params.oracleType);
    expect(actualParams.priceOracle).toBe(params.priceOracle);
    expect(actualParams.automaticWithdrawal).toBe(false);
    expect(actualParams.transferableBySender).toBe(false);
    expect(actualInvoker).toBe(invoker);
    expect(actualEnv).toBe(env);
    expect(result).toBe(expected);
  });

  it("rejects when amount is 0", async () => {
    const createPriceLock = await importCreatePriceLock();

    const params = {
      recipient: Keypair.generate().publicKey.toBase58(),
      tokenId: Keypair.generate().publicKey.toBase58(),
      amount: new BN(0),
      unlockDate: 1_800_000_000,
      name: "Price Lock",
      oracleType: "pyth" as const,
      priceOracle: Keypair.generate().publicKey.toBase58(),
      maxPrice: new BN(125_000_000_000),
    };

    await expect(createPriceLock(params, { publicKey: Keypair.generate().publicKey }, makeEnv())).rejects.toThrow(
      "Lock amount must be greater than or equal to 1",
    );
    expect(mockCreate).not.toHaveBeenCalled();
  });
});
