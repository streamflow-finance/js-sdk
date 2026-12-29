import { ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { Keypair, PublicKey } from "@solana/web3.js";
import BN from "bn.js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { clawbackRewards } from "../../../solana/api/clawback-rewards.js";
import { fundRewardPool } from "../../../solana/api/fund-reward-pool.js";
import { decodeInstruction, makeClient, pdaFromIdl, stubAccountInfo } from "./helpers.js";

const STAKE_POOL = new PublicKey("2KW2XRd9kwqet15Aha2oK3tYvd3nWbTFH1MBiRAv1BE1");
const MINT = new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
const REWARD_MINT = new PublicKey("DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263");
const INVOKER = Keypair.fromSeed(new Uint8Array(32).fill(7));
const REWARD_POOL_NONCE = 0;

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("fundRewardPool()", () => {
  it("decodes the fixed fundPool instruction for the derived reward pool", async () => {
    const client = makeClient();
    const rewardPoolProgram = client.programs.rewardPoolProgram;
    const rewardPoolPda = pdaFromIdl(rewardPoolProgram, "rewardPool", {
      stakePool: STAKE_POOL,
      mint: REWARD_MINT,
      nonce: REWARD_POOL_NONCE,
    });

    const result = await fundRewardPool(
      {
        stakePool: STAKE_POOL.toBase58(),
        rewardMint: REWARD_MINT.toBase58(),
        nonce: REWARD_POOL_NONCE,
        amount: new BN(500_000_000),
        tokenProgramId: TOKEN_PROGRAM_ID,
      },
      INVOKER,
      { client },
    );

    const group = result.instructionGroups[0]!;
    expect(group.map((ix) => ix.programId.toBase58())).toEqual([
      ASSOCIATED_TOKEN_PROGRAM_ID.toBase58(),
      rewardPoolProgram.programId.toBase58(),
    ]);
    const fundPoolIx = decodeInstruction(client, "rewardPoolProgram", group[1]!);
    expect(fundPoolIx.name).toBe("fundPool");
    expect((fundPoolIx.args.amount as BN).eq(new BN(500_000_000))).toBe(true);
    expect(fundPoolIx.accounts.rewardPool!.equals(rewardPoolPda)).toBe(true);
    expect(fundPoolIx.accounts.mint!.equals(REWARD_MINT)).toBe(true);
    expect(fundPoolIx.accounts.funder!.equals(INVOKER.publicKey)).toBe(true);
    expect(
      fundPoolIx.accounts.from!.equals(
        getAssociatedTokenAddressSync(REWARD_MINT, INVOKER.publicKey, true, TOKEN_PROGRAM_ID),
      ),
    ).toBe(true);
    expect(fundPoolIx.accounts.tokenProgram!.equals(TOKEN_PROGRAM_ID)).toBe(true);
    expect(result.stakePool.equals(STAKE_POOL)).toBe(true);
  });

  it("decodes the dynamic fundPool instruction for the dynamic reward pool program", async () => {
    const client = makeClient();
    const rewardPoolDynamicProgram = client.programs.rewardPoolDynamicProgram;
    const rewardPoolPda = pdaFromIdl(rewardPoolDynamicProgram, "rewardPool", {
      stakePool: STAKE_POOL,
      mint: REWARD_MINT,
      nonce: REWARD_POOL_NONCE,
    });

    const result = await fundRewardPool(
      {
        stakePool: STAKE_POOL.toBase58(),
        rewardMint: REWARD_MINT.toBase58(),
        nonce: REWARD_POOL_NONCE,
        amount: new BN(500_000_000),
        tokenProgramId: TOKEN_PROGRAM_ID,
        rewardPoolType: "dynamic",
      },
      INVOKER,
      { client },
    );

    const group = result.instructionGroups[0]!;
    expect(group.map((ix) => ix.programId.toBase58())).toEqual([
      ASSOCIATED_TOKEN_PROGRAM_ID.toBase58(),
      rewardPoolDynamicProgram.programId.toBase58(),
    ]);
    expect(rewardPoolDynamicProgram.programId.toBase58()).not.toBe(
      client.programs.rewardPoolProgram.programId.toBase58(),
    );
    const fundPoolIx = decodeInstruction(client, "rewardPoolDynamicProgram", group[1]!);
    expect(fundPoolIx.name).toBe("fundPool");
    expect((fundPoolIx.args.amount as BN).eq(new BN(500_000_000))).toBe(true);
    expect(fundPoolIx.accounts.rewardPool!.equals(rewardPoolPda)).toBe(true);
    expect(fundPoolIx.accounts.mint!.equals(REWARD_MINT)).toBe(true);
    expect(result.stakePool.equals(STAKE_POOL)).toBe(true);
  });
});

describe("clawbackRewards()", () => {
  it("decodes the clawback instruction with the invoker ATA and authority", async () => {
    const client = makeClient();
    const rewardPoolProgram = client.programs.rewardPoolProgram;
    const rewardPoolPda = pdaFromIdl(rewardPoolProgram, "rewardPool", {
      stakePool: STAKE_POOL,
      mint: REWARD_MINT,
      nonce: REWARD_POOL_NONCE,
    });
    const vault = pdaFromIdl(rewardPoolProgram, "vault", { rewardPool: rewardPoolPda });
    const rewardPoolAccount = await rewardPoolProgram.coder.accounts.encode("rewardPool", {
      bump: 255,
      nonce: REWARD_POOL_NONCE,
      stakePool: STAKE_POOL,
      mint: REWARD_MINT,
      creator: INVOKER.publicKey,
      authority: INVOKER.publicKey,
      rewardAmount: new BN(0),
      rewardPeriod: new BN(0),
      permissionless: true,
      lastRewardAmount: new BN(0),
      lastRewardPeriod: new BN(0),
      lastAmountUpdateTs: new BN(0),
      lastPeriodUpdateTs: new BN(0),
      vault,
      fundedAmount: new BN(0),
      claimedAmount: new BN(0),
      createdTs: new BN(0),
      lastClaimPeriod: new BN(0),
      clawedBackTs: new BN(0),
      buffer: Array.from({ length: 40 }, () => 0),
    });
    stubAccountInfo(client, {
      executable: false,
      lamports: 1_000_000_000,
      owner: rewardPoolProgram.programId,
      data: rewardPoolAccount,
    });

    const result = await clawbackRewards(
      {
        stakePool: STAKE_POOL.toBase58(),
        stakePoolMint: MINT.toBase58(),
        rewardMint: REWARD_MINT.toBase58(),
        nonce: REWARD_POOL_NONCE,
        tokenProgramId: TOKEN_PROGRAM_ID,
      },
      INVOKER,
      { client },
    );

    const group = result.instructionGroups[0]!;
    expect(group.map((ix) => ix.programId.toBase58())).toEqual([rewardPoolProgram.programId.toBase58()]);
    const clawbackIx = decodeInstruction(client, "rewardPoolProgram", group[0]!);
    expect(clawbackIx.name).toBe("clawback");
    expect(clawbackIx.args).toEqual({});
    expect(clawbackIx.accounts.rewardPool!.equals(rewardPoolPda)).toBe(true);
    expect(clawbackIx.accounts.authority!.equals(INVOKER.publicKey)).toBe(true);
    expect(
      clawbackIx.accounts.to!.equals(
        getAssociatedTokenAddressSync(REWARD_MINT, INVOKER.publicKey, true, TOKEN_PROGRAM_ID),
      ),
    ).toBe(true);
    expect(clawbackIx.accounts.mint!.equals(REWARD_MINT)).toBe(true);
    expect(clawbackIx.accounts.stakePool!.equals(STAKE_POOL)).toBe(true);
    expect(clawbackIx.accounts.tokenProgram!.equals(TOKEN_PROGRAM_ID)).toBe(true);
    expect(result.stakePool.equals(STAKE_POOL)).toBe(true);
  });
});
