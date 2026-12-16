import { Keypair, PublicKey, TransactionInstruction } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import BN from "bn.js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SolanaStakingClient } from "../../../solana/client.js";
import { clawbackRewards } from "../../../solana/api/clawback-rewards.js";
import { fundRewardPool } from "../../../solana/api/fund-reward-pool.js";

vi.mock("../../../solana/client.js", () => ({
  SolanaStakingClient: vi.fn(),
}));

const STAKE_POOL = PublicKey.unique();
const MINT = PublicKey.unique();
const REWARD_MINT = PublicKey.unique();

function makeIx(label: string): TransactionInstruction {
  return new TransactionInstruction({
    programId: PublicKey.unique(),
    keys: [],
    data: Buffer.from(label),
  });
}

const fundIx = makeIx("fund");
const clawbackIx = makeIx("clawback");

const mockPrepareFundPool = vi.fn();
const mockPrepareClawback = vi.fn();

const client = {
  prepareFundPoolInstructions: mockPrepareFundPool,
  prepareClawbackInstructions: mockPrepareClawback,
} as unknown as SolanaStakingClient;

function makeEnv() {
  return { client };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockPrepareFundPool.mockResolvedValue({ ixs: [fundIx] });
  mockPrepareClawback.mockResolvedValue({ ixs: [clawbackIx] });
});

describe("fundRewardPool()", () => {
  it("delegates to prepareFundPoolInstructions with the caller's pool id, nonce and amount", async () => {
    const amount = new BN(500_000_000);

    const result = await fundRewardPool(
      {
        stakePool: STAKE_POOL.toBase58(),
        stakePoolMint: MINT.toBase58(),
        rewardMint: REWARD_MINT.toBase58(),
        nonce: 0,
        amount,
        tokenProgramId: TOKEN_PROGRAM_ID,
      },
      Keypair.generate(),
      makeEnv(),
    );

    expect(mockPrepareFundPool).toHaveBeenCalledTimes(1);
    const fundArgs = mockPrepareFundPool.mock.calls[0]?.[0];
    expect(fundArgs.stakePool).toBe(STAKE_POOL.toBase58());
    expect(fundArgs.stakePoolMint).toBe(MINT.toBase58());
    expect(fundArgs.rewardMint).toBe(REWARD_MINT.toBase58());
    expect(fundArgs.nonce).toBe(0);
    expect(fundArgs.amount).toBe(amount);
    expect(fundArgs.rewardPoolType).toBe("fixed");
    expect(fundArgs.feeValue).toBeNull();
    expect(fundArgs.tokenProgramId).toBe(TOKEN_PROGRAM_ID);

    expect(result.instructionGroups).toEqual([[fundIx]]);
    expect(result.stakePool.equals(STAKE_POOL)).toBe(true);
  });
});

describe("clawbackRewards()", () => {
  it("delegates to prepareClawbackInstructions with the caller's pool id and nonce", async () => {
    const invoker = Keypair.generate();

    const result = await clawbackRewards(
      {
        stakePool: STAKE_POOL.toBase58(),
        stakePoolMint: MINT.toBase58(),
        rewardMint: REWARD_MINT.toBase58(),
        nonce: 0,
        tokenProgramId: TOKEN_PROGRAM_ID,
      },
      invoker,
      makeEnv(),
    );

    expect(mockPrepareClawback).toHaveBeenCalledTimes(1);
    const clawbackArgs = mockPrepareClawback.mock.calls[0]?.[0];
    expect(clawbackArgs.stakePool).toBe(STAKE_POOL.toBase58());
    expect(clawbackArgs.rewardMint).toBe(REWARD_MINT.toBase58());
    expect(clawbackArgs.nonce).toBe(0);
    expect(clawbackArgs.tokenProgramId).toBe(TOKEN_PROGRAM_ID);
    expect(mockPrepareClawback.mock.calls[0]?.[1]).toEqual({ invoker: { publicKey: invoker.publicKey } });

    expect(result.instructionGroups).toEqual([[clawbackIx]]);
    expect(result.stakePool.equals(STAKE_POOL)).toBe(true);
  });
});
