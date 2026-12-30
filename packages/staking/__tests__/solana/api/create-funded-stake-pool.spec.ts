import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { Keypair, PublicKey } from "@solana/web3.js";
import BN from "bn.js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createFundedStakePool } from "../../../solana/api/create-funded-stake-pool.js";
import type { CreateFundedStakePoolParams, FundedRewards, NewStakePool } from "../../../solana/api/types.js";
import { decodeInstruction, makeClient, pdaFromIdl } from "./helpers.js";

const MINT = new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
const REWARD_MINT = new PublicKey("DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263");
const INVOKER = Keypair.fromSeed(new Uint8Array(32).fill(7));
const STAKE_POOL_NONCE = 3;
const REWARD_POOL_NONCE = 0;
// PDA of stakePoolProgram STAKEvGqQTtzJZH6BWDcbpzXXn2BBerPAgQ3EGLN2GH with seeds
// [b"stake-pool", MINT, INVOKER.publicKey, nonce=3].
const STAKE_POOL_PDA = new PublicKey("BoWYAq7qkrQHCYrgrhmVLj1JVPJGVshaqdL3oKc5c2M4");
const EXISTING_STAKE_POOL = new PublicKey("2KW2XRd9kwqet15Aha2oK3tYvd3nWbTFH1MBiRAv1BE1");

const REWARDS: FundedRewards = {
  rewardMint: REWARD_MINT.toBase58(),
  rewardAmount: new BN(1_500_000),
  rewardPeriod: new BN(86_400),
  amount: new BN(750_000_000),
};

function makeNewPoolParams(): NewStakePool & FundedRewards {
  return {
    mint: MINT.toBase58(),
    nonce: STAKE_POOL_NONCE,
    maxWeight: new BN(1_000_000_000),
    minDuration: new BN(2_592_000),
    maxDuration: new BN(2_592_000),
    maxTotalStakeCumulative: new BN(1_000_000_000_000),
    expiryTs: new BN(1_800_000_000),
    autoUnstake: true,
    permissionless: true,
    freezeStakeMint: false,
    tokenProgramId: TOKEN_PROGRAM_ID,
    ...REWARDS,
  };
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("createFundedStakePool()", () => {
  it("decodes three groups for a new stake pool from IDL-encoded instructions", async () => {
    const client = makeClient();
    const result = await createFundedStakePool(makeNewPoolParams(), INVOKER, { client });

    const stakePoolProgram = client.programs.stakePoolProgram;
    const rewardPoolProgram = client.programs.rewardPoolProgram;
    const stakePoolPda = pdaFromIdl(stakePoolProgram, "stakePool", {
      mint: MINT,
      creator: INVOKER.publicKey,
      nonce: STAKE_POOL_NONCE,
    });
    expect(stakePoolPda.equals(STAKE_POOL_PDA)).toBe(true);
    const rewardPoolPda = pdaFromIdl(rewardPoolProgram, "rewardPool", {
      stakePool: STAKE_POOL_PDA,
      mint: REWARD_MINT,
      nonce: REWARD_POOL_NONCE,
    });

    expect(result.instructionGroups).toHaveLength(3);
    const createPoolV2Ixs = result.instructionGroups[0]!.map((ix) => decodeInstruction(client, "stakePoolProgram", ix));
    expect(createPoolV2Ixs.map((ix) => ix.name)).toEqual(["createPoolV2"]);
    const createPoolV2Ix = createPoolV2Ixs[0]!;
    expect(createPoolV2Ix.args.nonce).toBe(STAKE_POOL_NONCE);
    expect((createPoolV2Ix.args.maxWeight as BN).eq(new BN(1_000_000_000))).toBe(true);
    expect((createPoolV2Ix.args.minDuration as BN).eq(new BN(2_592_000))).toBe(true);
    expect((createPoolV2Ix.args.maxDuration as BN).eq(new BN(2_592_000))).toBe(true);
    expect(createPoolV2Ix.args.permissionless).toBe(true);
    expect(createPoolV2Ix.args.freezeStakeMint).toBe(false);
    expect((createPoolV2Ix.args.unstakePeriod as BN).eq(new BN(0))).toBe(true);
    expect((createPoolV2Ix.args.maxTotalStakeCumulative as BN).eq(new BN(1_000_000_000_000))).toBe(true);
    expect((createPoolV2Ix.args.expiryTs as BN).eq(new BN(1_800_000_000))).toBe(true);
    expect(createPoolV2Ix.args.autoUnstake).toBe(true);
    expect(createPoolV2Ix.accounts.stakePool!.equals(STAKE_POOL_PDA)).toBe(true);
    expect(createPoolV2Ix.accounts.mint!.equals(MINT)).toBe(true);
    expect(createPoolV2Ix.accounts.creator!.equals(INVOKER.publicKey)).toBe(true);
    expect(createPoolV2Ix.accounts.tokenProgram!.equals(TOKEN_PROGRAM_ID)).toBe(true);

    const createRewardPoolIxs = result.instructionGroups[1]!.map((ix) =>
      decodeInstruction(client, "rewardPoolProgram", ix),
    );
    expect(createRewardPoolIxs.map((ix) => ix.name)).toEqual(["createPool"]);
    const createRewardPoolIx = createRewardPoolIxs[0]!;
    expect(createRewardPoolIx.args.nonce).toBe(REWARD_POOL_NONCE);
    expect((createRewardPoolIx.args.rewardAmount as BN).eq(new BN(1_500_000))).toBe(true);
    expect((createRewardPoolIx.args.rewardPeriod as BN).eq(new BN(86_400))).toBe(true);
    expect(createRewardPoolIx.args.permissionless).toBe(false);
    expect(createRewardPoolIx.args.lastClaimPeriodOpt).toBeNull();
    expect(createRewardPoolIx.accounts.stakePool!.equals(STAKE_POOL_PDA)).toBe(true);
    expect(createRewardPoolIx.accounts.rewardPool!.equals(rewardPoolPda)).toBe(true);
    expect(createRewardPoolIx.accounts.mint!.equals(REWARD_MINT)).toBe(true);
    expect(createRewardPoolIx.accounts.creator!.equals(INVOKER.publicKey)).toBe(true);

    const fundGroup = result.instructionGroups[2]!;
    expect(fundGroup.map((ix) => ix.programId.toBase58())).toEqual([
      ASSOCIATED_TOKEN_PROGRAM_ID.toBase58(),
      rewardPoolProgram.programId.toBase58(),
    ]);
    const fundPoolIx = decodeInstruction(client, "rewardPoolProgram", fundGroup[1]!);
    expect(fundPoolIx.name).toBe("fundPool");
    expect((fundPoolIx.args.amount as BN).eq(new BN(750_000_000))).toBe(true);
    expect(fundPoolIx.accounts.rewardPool!.equals(rewardPoolPda)).toBe(true);
    expect(fundPoolIx.accounts.mint!.equals(REWARD_MINT)).toBe(true);
    expect(fundPoolIx.accounts.funder!.equals(INVOKER.publicKey)).toBe(true);
    expect(
      fundPoolIx.accounts.from!.equals(
        getAssociatedTokenAddressSync(REWARD_MINT, INVOKER.publicKey, true, TOKEN_PROGRAM_ID),
      ),
    ).toBe(true);
    expect(fundPoolIx.accounts.tokenProgram!.equals(TOKEN_PROGRAM_ID)).toBe(true);

    expect(result.stakePool.equals(STAKE_POOL_PDA)).toBe(true);
    expect(result.rewardPool?.equals(rewardPoolPda)).toBe(true);
  });

  it("decodes two reward groups without a stake pool instruction for an existing stake pool", async () => {
    const client = makeClient();
    const result = await createFundedStakePool({ stakePool: EXISTING_STAKE_POOL.toBase58(), ...REWARDS }, INVOKER, {
      client,
    });

    const rewardPoolProgram = client.programs.rewardPoolProgram;
    const rewardPoolPda = pdaFromIdl(rewardPoolProgram, "rewardPool", {
      stakePool: EXISTING_STAKE_POOL,
      mint: REWARD_MINT,
      nonce: REWARD_POOL_NONCE,
    });

    expect(result.instructionGroups).toHaveLength(2);
    const rewardPoolGroup = result.instructionGroups[0]!;
    expect(rewardPoolGroup.map((ix) => ix.programId.toBase58())).toEqual([rewardPoolProgram.programId.toBase58()]);
    const createRewardPoolIxs = rewardPoolGroup.map((ix) => decodeInstruction(client, "rewardPoolProgram", ix));
    expect(createRewardPoolIxs.map((ix) => ix.name)).toEqual(["createPool"]);
    const createRewardPoolIx = createRewardPoolIxs[0]!;
    expect((createRewardPoolIx.args.rewardAmount as BN).eq(new BN(1_500_000))).toBe(true);
    expect((createRewardPoolIx.args.rewardPeriod as BN).eq(new BN(86_400))).toBe(true);
    expect(createRewardPoolIx.accounts.stakePool!.equals(EXISTING_STAKE_POOL)).toBe(true);
    expect(createRewardPoolIx.accounts.rewardPool!.equals(rewardPoolPda)).toBe(true);

    const fundGroup = result.instructionGroups[1]!;
    expect(fundGroup.map((ix) => ix.programId.toBase58())).toEqual([
      ASSOCIATED_TOKEN_PROGRAM_ID.toBase58(),
      rewardPoolProgram.programId.toBase58(),
    ]);
    const fundPoolIx = decodeInstruction(client, "rewardPoolProgram", fundGroup[1]!);
    expect((fundPoolIx.args.amount as BN).eq(new BN(750_000_000))).toBe(true);
    expect(fundPoolIx.accounts.rewardPool!.equals(rewardPoolPda)).toBe(true);

    expect(result.stakePool.equals(EXISTING_STAKE_POOL)).toBe(true);
    expect(result.rewardPool?.equals(rewardPoolPda)).toBe(true);
  });

  it("routes a Token-2022 reward mint through both reward groups for an existing stake pool", async () => {
    const client = makeClient();
    const result = await createFundedStakePool(
      { stakePool: EXISTING_STAKE_POOL.toBase58(), ...REWARDS, rewardTokenProgramId: TOKEN_2022_PROGRAM_ID },
      INVOKER,
      { client },
    );

    const rewardPoolProgram = client.programs.rewardPoolProgram;
    const [createPoolIx, fundPoolIx] = result.instructionGroups
      .flat()
      .filter((ix) => ix.programId.equals(rewardPoolProgram.programId))
      .map((ix) => decodeInstruction(client, "rewardPoolProgram", ix));

    expect(createPoolIx!.name).toBe("createPool");
    expect(createPoolIx!.accounts.mint!.equals(REWARD_MINT)).toBe(true);
    expect(createPoolIx!.accounts.tokenProgram!.equals(TOKEN_2022_PROGRAM_ID)).toBe(true);
    expect(fundPoolIx!.name).toBe("fundPool");
    expect(fundPoolIx!.accounts.tokenProgram!.equals(TOKEN_2022_PROGRAM_ID)).toBe(true);
    expect(
      fundPoolIx!.accounts.from!.equals(
        getAssociatedTokenAddressSync(REWARD_MINT, INVOKER.publicKey, true, TOKEN_2022_PROGRAM_ID),
      ),
    ).toBe(true);
  });
});

// Compile-time exclusivity proofs; never called.
function assertExclusiveInput() {
  // @ts-expect-error — address and creation params are exclusive
  const literal: CreateFundedStakePoolParams = {
    stakePool: EXISTING_STAKE_POOL.toBase58(),
    mint: MINT.toBase58(),
    maxWeight: new BN(1_000_000_000),
    minDuration: new BN(2_592_000),
    maxDuration: new BN(2_592_000),
    rewardMint: REWARD_MINT.toBase58(),
    rewardAmount: new BN(1_500_000),
    rewardPeriod: new BN(86_400),
    amount: new BN(750_000_000),
  };
  const nonLiteral = {
    stakePool: EXISTING_STAKE_POOL.toBase58(),
    mint: MINT.toBase58(),
    maxWeight: new BN(1_000_000_000),
    minDuration: new BN(2_592_000),
    maxDuration: new BN(2_592_000),
    rewardMint: REWARD_MINT.toBase58(),
    rewardAmount: new BN(1_500_000),
    rewardPeriod: new BN(86_400),
    amount: new BN(750_000_000),
  };
  // @ts-expect-error — address and creation params are exclusive
  const nonLiteralAssignment: CreateFundedStakePoolParams = nonLiteral;
  void literal;
  void nonLiteralAssignment;
}
void assertExclusiveInput;
