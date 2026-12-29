import { TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { Keypair, PublicKey } from "@solana/web3.js";
import BN from "bn.js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createContinuousStakePool } from "../../../solana/api/create-continuous-stake-pool.js";
import type { ContinuousRewards, CreateContinuousStakePoolParams, NewStakePool } from "../../../solana/api/types.js";
import { decodeInstruction, findInstruction, makeClient, pdaFromIdl } from "./helpers.js";

const USDC_MINT = new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
const BONK_MINT = new PublicKey("DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263");
const GOVERNOR = new PublicKey("9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin");

const STAKE_POOL_NONCE = 3;
const REWARD_POOL_NONCE = 1;
const MIN_DURATION = new BN(30 * 24 * 60 * 60);
const CLAIM_PERIOD = new BN(3_600);
const CLAIM_START_TS = new BN(1_700_000_000);
const INVOKER = Keypair.fromSeed(new Uint8Array(32).fill(7));
// PDA of stakePoolProgram STAKEvGqQTtzJZH6BWDcbpzXXn2BBerPAgQ3EGLN2GH with seeds
// [b"stake-pool", USDC_MINT, INVOKER.publicKey, nonce=3].
const STAKE_POOL_PDA = new PublicKey("BoWYAq7qkrQHCYrgrhmVLj1JVPJGVshaqdL3oKc5c2M4");
const EXISTING_STAKE_POOL = new PublicKey("2KW2XRd9kwqet15Aha2oK3tYvd3nWbTFH1MBiRAv1BE1");

const REWARDS: ContinuousRewards = {
  rewardMint: BONK_MINT.toBase58(),
  rewardPoolNonce: REWARD_POOL_NONCE,
  claimPeriod: CLAIM_PERIOD,
  claimStartTs: CLAIM_START_TS,
  fundDelegate: {
    startTs: new BN(1_735_689_600),
    period: new BN(86_400),
    expiryTs: new BN(1_767_225_600),
  },
};

type NewPoolParams = NewStakePool & ContinuousRewards;

function makeParams(overrides: Partial<NewPoolParams> = {}): NewPoolParams {
  return {
    mint: USDC_MINT.toBase58(),
    nonce: STAKE_POOL_NONCE,
    maxWeight: new BN(1_000_000_000),
    minDuration: MIN_DURATION,
    maxDuration: MIN_DURATION,
    permissionless: true,
    rewardMint: BONK_MINT.toBase58(),
    rewardPoolNonce: REWARD_POOL_NONCE,
    claimPeriod: CLAIM_PERIOD,
    claimStartTs: CLAIM_START_TS,
    fundDelegate: REWARDS.fundDelegate,
    ...overrides,
  };
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("createContinuousStakePool()", () => {
  it("decodes two groups for a new stake pool with the dynamic reward pool and fund delegate", async () => {
    const client = makeClient();
    const result = await createContinuousStakePool(makeParams(), INVOKER, { client });

    const stakePoolPda = pdaFromIdl(client.programs.stakePoolProgram, "stakePool", {
      mint: USDC_MINT,
      creator: INVOKER.publicKey,
      nonce: STAKE_POOL_NONCE,
    });
    expect(stakePoolPda.equals(STAKE_POOL_PDA)).toBe(true);
    const rewardPoolPda = pdaFromIdl(client.programs.rewardPoolDynamicProgram, "rewardPool", {
      stakePool: STAKE_POOL_PDA,
      mint: BONK_MINT,
      nonce: REWARD_POOL_NONCE,
    });
    const fundDelegatePda = pdaFromIdl(client.programs.rewardPoolDynamicProgram, "fundDelegate", {
      rewardPool: rewardPoolPda,
    });
    const fundDelegateTokenAccount = getAssociatedTokenAddressSync(BONK_MINT, fundDelegatePda, true, TOKEN_PROGRAM_ID);

    expect(result.instructionGroups).toHaveLength(2);
    expect(result.stakePool.equals(STAKE_POOL_PDA)).toBe(true);
    expect(result.rewardPool.equals(rewardPoolPda)).toBe(true);
    expect(result.fundDelegate.equals(fundDelegatePda)).toBe(true);
    expect(result.fundDelegateTokenAccount.equals(fundDelegateTokenAccount)).toBe(true);

    const stakePoolGroup = result.instructionGroups[0]!;
    const stakePoolIxs = stakePoolGroup.map((ix) => decodeInstruction(client, "stakePoolProgram", ix));
    expect(stakePoolIxs.map((ix) => ix.name)).toEqual(["createPool"]);
    const createStakePoolIx = stakePoolIxs[0]!;
    expect(createStakePoolIx.args.nonce).toBe(STAKE_POOL_NONCE);
    expect(createStakePoolIx.accounts.mint!.equals(USDC_MINT)).toBe(true);
    expect(createStakePoolIx.accounts.stakePool!.equals(STAKE_POOL_PDA)).toBe(true);

    const rewardGroup = result.instructionGroups[1]!;
    expect(rewardGroup).toHaveLength(2);
    const dynamicIxs = rewardGroup.map((ix) => decodeInstruction(client, "rewardPoolDynamicProgram", ix));
    expect(dynamicIxs.map((ix) => ix.name)).toEqual(["createPool", "createFundDelegate"]);

    const createRewardPoolIx = dynamicIxs[0]!;
    expect(createRewardPoolIx.args.nonce).toBe(REWARD_POOL_NONCE);
    expect(createRewardPoolIx.args.permissionless).toBe(false);
    expect((createRewardPoolIx.args.claimPeriod as BN).eq(CLAIM_PERIOD)).toBe(true);
    expect((createRewardPoolIx.args.claimStartTs as BN).eq(CLAIM_START_TS)).toBe(true);
    expect(createRewardPoolIx.accounts.stakePool!.equals(STAKE_POOL_PDA)).toBe(true);
    expect(createRewardPoolIx.accounts.mint!.equals(BONK_MINT)).toBe(true);
    expect(createRewardPoolIx.accounts.rewardPool!.equals(rewardPoolPda)).toBe(true);

    const createFundDelegateIx = dynamicIxs[1]!;
    expect((createFundDelegateIx.args.startTs as BN).eq(REWARDS.fundDelegate.startTs)).toBe(true);
    expect((createFundDelegateIx.args.period as BN).eq(REWARDS.fundDelegate.period)).toBe(true);
    expect((createFundDelegateIx.args.expiryTs as BN).eq(REWARDS.fundDelegate.expiryTs)).toBe(true);
    expect(createFundDelegateIx.accounts.rewardPool!.equals(rewardPoolPda)).toBe(true);
    expect(createFundDelegateIx.accounts.tokenAccount!.equals(fundDelegateTokenAccount)).toBe(true);
  });

  it("decodes one group without a stake pool instruction for an existing stake pool", async () => {
    const client = makeClient();
    const result = await createContinuousStakePool({ stakePool: EXISTING_STAKE_POOL.toBase58(), ...REWARDS }, INVOKER, {
      client,
    });

    const rewardPoolPda = pdaFromIdl(client.programs.rewardPoolDynamicProgram, "rewardPool", {
      stakePool: EXISTING_STAKE_POOL,
      mint: BONK_MINT,
      nonce: REWARD_POOL_NONCE,
    });
    const fundDelegatePda = pdaFromIdl(client.programs.rewardPoolDynamicProgram, "fundDelegate", {
      rewardPool: rewardPoolPda,
    });

    expect(result.instructionGroups).toHaveLength(1);
    const rewardGroup = result.instructionGroups[0]!;
    expect(rewardGroup).toHaveLength(2);
    const dynamicIxs = rewardGroup.map((ix) => decodeInstruction(client, "rewardPoolDynamicProgram", ix));
    expect(dynamicIxs.map((ix) => ix.name)).toEqual(["createPool", "createFundDelegate"]);
    expect(dynamicIxs[0]!.accounts.stakePool!.equals(EXISTING_STAKE_POOL)).toBe(true);
    expect(dynamicIxs[0]!.accounts.rewardPool!.equals(rewardPoolPda)).toBe(true);

    expect(result.stakePool.equals(EXISTING_STAKE_POOL)).toBe(true);
    expect(result.rewardPool.equals(rewardPoolPda)).toBe(true);
    expect(result.fundDelegate.equals(fundDelegatePda)).toBe(true);
  });

  it("sets the dynamic reward pool governor to the supplied governor", async () => {
    const client = makeClient();
    const result = await createContinuousStakePool(makeParams({ governor: GOVERNOR.toBase58() }), INVOKER, { client });

    const rewardGroup = result.instructionGroups[1]!;
    const createRewardPoolIx = findInstruction(rewardGroup, client, "rewardPoolDynamicProgram", "createPool");
    expect(createRewardPoolIx).toBeDefined();
    const decodedCreatePool = decodeInstruction(client, "rewardPoolDynamicProgram", createRewardPoolIx!);
    expect(decodedCreatePool.accounts.governor).toBeDefined();
    expect(decodedCreatePool.accounts.governor!.equals(GOVERNOR)).toBe(true);
  });

  it("honours distinct stake and reward token programs", async () => {
    const client = makeClient();
    const rewardTokenProgramId = new PublicKey("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");
    const result = await createContinuousStakePool(
      makeParams({ rewardTokenProgramId, tokenProgramId: TOKEN_PROGRAM_ID }),
      INVOKER,
      { client },
    );

    expect(
      result.fundDelegateTokenAccount.equals(
        getAssociatedTokenAddressSync(BONK_MINT, result.fundDelegate, true, rewardTokenProgramId),
      ),
    ).toBe(true);

    const rewardGroup = result.instructionGroups[1]!;
    const createRewardPoolIx = findInstruction(rewardGroup, client, "rewardPoolDynamicProgram", "createPool");
    const decodedCreatePool = decodeInstruction(client, "rewardPoolDynamicProgram", createRewardPoolIx!);
    expect(decodedCreatePool.accounts.tokenProgram!.equals(rewardTokenProgramId)).toBe(true);

    const createStakePoolIx = decodeInstruction(client, "stakePoolProgram", result.instructionGroups[0]![0]!);
    expect(createStakePoolIx.accounts.tokenProgram!.equals(TOKEN_PROGRAM_ID)).toBe(true);
  });
});

// Compile-time exclusivity proofs; never called.
function assertExclusiveInput() {
  // @ts-expect-error — address and creation params are exclusive
  const literal: CreateContinuousStakePoolParams = {
    stakePool: EXISTING_STAKE_POOL.toBase58(),
    mint: USDC_MINT.toBase58(),
    maxWeight: new BN(1_000_000_000),
    minDuration: MIN_DURATION,
    maxDuration: MIN_DURATION,
    rewardMint: BONK_MINT.toBase58(),
    fundDelegate: REWARDS.fundDelegate,
  };
  const nonLiteral = {
    stakePool: EXISTING_STAKE_POOL.toBase58(),
    mint: USDC_MINT.toBase58(),
    maxWeight: new BN(1_000_000_000),
    minDuration: MIN_DURATION,
    maxDuration: MIN_DURATION,
    rewardMint: BONK_MINT.toBase58(),
    fundDelegate: REWARDS.fundDelegate,
  };
  // @ts-expect-error — address and creation params are exclusive
  const nonLiteralAssignment: CreateContinuousStakePoolParams = nonLiteral;
  void literal;
  void nonLiteralAssignment;
}
void assertExclusiveInput;
