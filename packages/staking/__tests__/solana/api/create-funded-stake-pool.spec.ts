import { ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { Keypair, PublicKey } from "@solana/web3.js";
import BN from "bn.js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createFundedStakePool } from "../../../solana/api/create-funded-stake-pool.js";
import type { CreateFundedStakePoolParams } from "../../../solana/api/types.js";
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

type Row = {
  label: string;
  overrides: Partial<CreateFundedStakePoolParams>;
};

const ROWS: Row[] = [
  { label: "fresh pool", overrides: {} },
  {
    label: "existing stake pool",
    overrides: { stakePoolExists: true, stakePool: EXISTING_STAKE_POOL.toBase58() },
  },
  {
    label: "existing stake pool and reward pool",
    overrides: {
      stakePoolExists: true,
      rewardPoolExists: true,
      stakePool: EXISTING_STAKE_POOL.toBase58(),
    },
  },
];

function makeParams(overrides: Partial<CreateFundedStakePoolParams> = {}): CreateFundedStakePoolParams {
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
    rewardMint: REWARD_MINT.toBase58(),
    rewardAmount: new BN(1_500_000),
    rewardPeriod: new BN(86_400),
    amount: new BN(750_000_000),
    ...overrides,
  };
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("createFundedStakePool()", () => {
  it.each(ROWS)("decodes the $label instruction groups from IDL-encoded instructions", async ({ overrides }) => {
    const client = makeClient();
    const params = makeParams(overrides);
    const result = await createFundedStakePool(params, INVOKER, { client });

    const stakePoolProgram = client.programs.stakePoolProgram;
    const rewardPoolProgram = client.programs.rewardPoolProgram;
    const expectedStakePool = params.stakePoolExists ? EXISTING_STAKE_POOL : STAKE_POOL_PDA;
    const stakePoolPda = pdaFromIdl(stakePoolProgram, "stakePool", {
      mint: MINT,
      creator: INVOKER.publicKey,
      nonce: STAKE_POOL_NONCE,
    });
    expect(stakePoolPda.equals(STAKE_POOL_PDA)).toBe(true);
    const rewardPoolPda = pdaFromIdl(rewardPoolProgram, "rewardPool", {
      stakePool: expectedStakePool,
      mint: REWARD_MINT,
      nonce: REWARD_POOL_NONCE,
    });

    let groupIndex = 0;
    if (!params.stakePoolExists) {
      const group = result.instructionGroups[groupIndex]!;
      groupIndex += 1;
      const createPoolV2Ixs = group.map((ix) => decodeInstruction(client, "stakePoolProgram", ix));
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
      expect(createPoolV2Ix.accounts.stakePool!.equals(stakePoolPda)).toBe(true);
      expect(createPoolV2Ix.accounts.mint!.equals(MINT)).toBe(true);
      expect(createPoolV2Ix.accounts.creator!.equals(INVOKER.publicKey)).toBe(true);
      expect(createPoolV2Ix.accounts.tokenProgram!.equals(TOKEN_PROGRAM_ID)).toBe(true);
    }

    if (!params.rewardPoolExists) {
      const group = result.instructionGroups[groupIndex]!;
      groupIndex += 1;
      const createRewardPoolIxs = group.map((ix) => decodeInstruction(client, "rewardPoolProgram", ix));
      expect(createRewardPoolIxs.map((ix) => ix.name)).toEqual(["createPool"]);
      const createRewardPoolIx = createRewardPoolIxs[0]!;

      expect(createRewardPoolIx.args.nonce).toBe(REWARD_POOL_NONCE);
      expect((createRewardPoolIx.args.rewardAmount as BN).eq(new BN(1_500_000))).toBe(true);
      expect((createRewardPoolIx.args.rewardPeriod as BN).eq(new BN(86_400))).toBe(true);
      expect(createRewardPoolIx.args.permissionless).toBe(true);
      expect(createRewardPoolIx.args.lastClaimPeriodOpt).toBeNull();
      expect(createRewardPoolIx.accounts.stakePool!.equals(expectedStakePool)).toBe(true);
      expect(createRewardPoolIx.accounts.rewardPool!.equals(rewardPoolPda)).toBe(true);
      expect(createRewardPoolIx.accounts.mint!.equals(REWARD_MINT)).toBe(true);
      expect(createRewardPoolIx.accounts.creator!.equals(INVOKER.publicKey)).toBe(true);
    }

    const fundGroup = result.instructionGroups[groupIndex]!;
    groupIndex += 1;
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
    expect(groupIndex).toBe(result.instructionGroups.length);

    expect(result.stakePool.equals(expectedStakePool)).toBe(true);
    if (params.rewardPoolExists) {
      expect(result.rewardPool).toBeUndefined();
    } else {
      expect(result.rewardPool?.equals(rewardPoolPda)).toBe(true);
    }
  });
});
