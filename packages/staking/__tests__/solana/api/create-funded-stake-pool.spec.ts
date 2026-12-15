import { Keypair, PublicKey, TransactionInstruction } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import BN from "bn.js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SolanaStakingClient } from "../../../solana/client.js";
import type { CreateFundedStakePoolParams } from "../../../solana/api/types.js";
import { createFundedStakePool } from "../../../solana/api/create-funded-stake-pool.js";

vi.mock("../../../solana/client.js", () => ({
  SolanaStakingClient: vi.fn(),
}));

const MINT = PublicKey.unique();
const REWARD_MINT = PublicKey.unique();
const DERIVED_STAKE_POOL = PublicKey.unique();
const DERIVED_REWARD_POOL = PublicKey.unique();

function makeIx(label: string): TransactionInstruction {
  return new TransactionInstruction({
    programId: PublicKey.unique(),
    keys: [],
    data: Buffer.from(label),
  });
}

const stakePoolIx = makeIx("stake-pool");
const rewardPoolIx = makeIx("reward-pool");
const fundIx = makeIx("fund");

const mockPrepareCreateStakePool = vi.fn();
const mockPrepareCreateRewardPool = vi.fn();
const mockPrepareFundPool = vi.fn();
const mockSearchStakePools = vi.fn();

const client = {
  prepareCreateStakePoolInstructions: mockPrepareCreateStakePool,
  prepareCreateRewardPoolInstructions: mockPrepareCreateRewardPool,
  prepareFundPoolInstructions: mockPrepareFundPool,
  searchStakePools: mockSearchStakePools,
} as unknown as SolanaStakingClient;

function makeEnv() {
  return { client };
}

function makeParams(overrides: Partial<CreateFundedStakePoolParams> = {}): CreateFundedStakePoolParams {
  return {
    mint: MINT.toBase58(),
    nonce: 3,
    maxWeight: new BN(1_000_000_000),
    minDuration: new BN(2_592_000),
    maxDuration: new BN(2_592_000),
    maxTotalStakeCumulative: new BN(1_000_000_000_000),
    expiryTs: new BN(1_800_000_000),
    autoUnstake: true,
    permissionless: true,
    freezeStakeMint: false,
    tokenProgramId: TOKEN_PROGRAM_ID,
    rewardMint: REWARD_MINT.toBase58(),
    rewardAmount: new BN(1_500_000),
    rewardPeriod: new BN(86_400),
    amount: new BN(750_000_000),
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockPrepareCreateStakePool.mockResolvedValue({ ixs: [stakePoolIx], publicKey: DERIVED_STAKE_POOL });
  mockPrepareCreateRewardPool.mockResolvedValue({ ixs: [rewardPoolIx], publicKey: DERIVED_REWARD_POOL });
  mockPrepareFundPool.mockResolvedValue({ ixs: [fundIx] });
  mockSearchStakePools.mockResolvedValue([]);
});

describe("createFundedStakePool()", () => {
  it("returns stake pool, fixed reward pool and fund groups in order for a new pool", async () => {
    const params = makeParams();

    const result = await createFundedStakePool(params, Keypair.generate(), makeEnv());

    expect(result.instructionGroups).toEqual([[stakePoolIx], [rewardPoolIx], [fundIx]]);
    expect(result.stakePool.equals(DERIVED_STAKE_POOL)).toBe(true);
    expect(result.rewardPool?.equals(DERIVED_REWARD_POOL)).toBe(true);

    const stakePoolArgs = mockPrepareCreateStakePool.mock.calls[0]?.[0];
    expect(stakePoolArgs.mint.equals(MINT)).toBe(true);
    expect(stakePoolArgs.nonce).toBe(3);
    expect(stakePoolArgs.maxWeight).toBe(params.maxWeight);
    expect(stakePoolArgs.minDuration).toBe(params.minDuration);
    expect(stakePoolArgs.maxDuration).toBe(params.maxDuration);
    expect(stakePoolArgs.maxTotalStakeCumulative).toBe(params.maxTotalStakeCumulative);
    expect(stakePoolArgs.expiryTs).toBe(params.expiryTs);
    expect(stakePoolArgs.autoUnstake).toBe(true);
    expect(stakePoolArgs.freezeStakeMint).toBe(false);
    expect(stakePoolArgs.permissionless).toBe(true);
    expect(stakePoolArgs.tokenProgramId).toBe(TOKEN_PROGRAM_ID);
    expect(mockSearchStakePools).not.toHaveBeenCalled();

    const rewardPoolArgs = mockPrepareCreateRewardPool.mock.calls[0]?.[0];
    expect(rewardPoolArgs.stakePool.equals(DERIVED_STAKE_POOL)).toBe(true);
    expect(rewardPoolArgs.stakePoolMint.equals(MINT)).toBe(true);
    expect(rewardPoolArgs.stakePoolNonce).toBe(3);
    expect(rewardPoolArgs.rewardMint.equals(REWARD_MINT)).toBe(true);
    expect(rewardPoolArgs.nonce).toBe(0);
    expect(rewardPoolArgs.rewardAmount).toBe(params.rewardAmount);
    expect(rewardPoolArgs.rewardPeriod).toBe(params.rewardPeriod);
    expect(rewardPoolArgs.permissionless).toBe(true);
    expect(rewardPoolArgs.lastClaimPeriodOpt).toBeNull();

    const fundArgs = mockPrepareFundPool.mock.calls[0]?.[0];
    expect(fundArgs.stakePool.equals(DERIVED_STAKE_POOL)).toBe(true);
    expect(fundArgs.stakePoolMint.equals(MINT)).toBe(true);
    expect(fundArgs.rewardMint.equals(REWARD_MINT)).toBe(true);
    expect(fundArgs.nonce).toBe(0);
    expect(fundArgs.amount).toBe(params.amount);
    expect(fundArgs.rewardPoolType).toBe("fixed");
    expect(fundArgs.feeValue).toBeNull();
  });

  it("omits the stake pool group when the caller reports the stake pool exists", async () => {
    const existingStakePool = PublicKey.unique();

    const result = await createFundedStakePool(
      makeParams({ stakePoolExists: true, stakePool: existingStakePool.toBase58() }),
      Keypair.generate(),
      makeEnv(),
    );

    expect(mockPrepareCreateStakePool).not.toHaveBeenCalled();
    expect(result.instructionGroups).toEqual([[rewardPoolIx], [fundIx]]);
    expect(result.stakePool.equals(existingStakePool)).toBe(true);
    expect(mockPrepareCreateRewardPool.mock.calls[0]?.[0].stakePool.equals(existingStakePool)).toBe(true);
    expect(mockPrepareFundPool.mock.calls[0]?.[0].stakePool.equals(existingStakePool)).toBe(true);
  });

  it("omits only the create reward pool group when the caller reports the reward pool exists", async () => {
    const result = await createFundedStakePool(makeParams({ rewardPoolExists: true }), Keypair.generate(), makeEnv());

    expect(mockPrepareCreateRewardPool).not.toHaveBeenCalled();
    expect(result.instructionGroups).toEqual([[stakePoolIx], [fundIx]]);
  });

  it("picks the smallest unused stake pool nonce for the mint when the caller omits it", async () => {
    mockSearchStakePools.mockResolvedValue([
      { publicKey: PublicKey.unique(), account: { nonce: 0 } },
      { publicKey: PublicKey.unique(), account: { nonce: 2 } },
    ]);

    await createFundedStakePool(makeParams({ nonce: undefined }), Keypair.generate(), makeEnv());

    expect(mockSearchStakePools).toHaveBeenCalledWith({ mint: MINT });
    expect(mockPrepareCreateStakePool.mock.calls[0]?.[0].nonce).toBe(1);
  });

  it("forwards the caller's invoker to every client call", async () => {
    const invoker = Keypair.generate();

    await createFundedStakePool(makeParams(), invoker, makeEnv());

    expect(mockPrepareCreateStakePool.mock.calls[0]?.[1]).toEqual({ invoker: { publicKey: invoker.publicKey } });
    expect(mockPrepareCreateRewardPool.mock.calls[0]?.[1]).toEqual({ invoker: { publicKey: invoker.publicKey } });
    expect(mockPrepareFundPool.mock.calls[0]?.[1]).toEqual({ invoker: { publicKey: invoker.publicKey } });
  });
});
