import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { Keypair, PublicKey, TransactionInstruction } from "@solana/web3.js";
import { checkOrCreateAtaBatch, getBN } from "@streamflow/common";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { claimRewards } from "../../../solana/api/claim-rewards.js";
import { requestUnstake } from "../../../solana/api/request-unstake.js";
import { stake } from "../../../solana/api/stake.js";
import { type Env } from "../../../solana/api/types.js";
import { unstake } from "../../../solana/api/unstake.js";
import { type SolanaStakingClient } from "../../../solana/client.js";

vi.mock("../../../solana/client.js", () => {
  return {
    SolanaStakingClient: vi.fn(),
  };
});

vi.mock("@streamflow/common", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    checkOrCreateAtaBatch: vi.fn().mockResolvedValue([]),
  };
});

const checkOrCreateAtaBatchMock = vi.mocked(checkOrCreateAtaBatch);

function makeInstruction(): TransactionInstruction {
  return new TransactionInstruction({
    programId: PublicKey.unique(),
    keys: [],
    data: Buffer.alloc(0),
  });
}

function makeClient(overrides: Record<string, unknown> = {}): SolanaStakingClient {
  return {
    connection: { rpcEndpoint: "https://api.mainnet-beta.solana.com" },
    getCurrentProgramId: vi.fn().mockReturnValue(PublicKey.unique()),
    ...overrides,
  } as unknown as SolanaStakingClient;
}

function makeEnv(client: SolanaStakingClient): Env {
  return {
    client,
    rpcUrl: "https://api.mainnet-beta.solana.com",
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  checkOrCreateAtaBatchMock.mockResolvedValue([]);
});

describe("stake()", () => {
  it("creates an entry for every reward pool and stakes the requested amount", async () => {
    const stakeInstruction = makeInstruction();
    const rewardEntryInstructionA = makeInstruction();
    const rewardEntryInstructionB = makeInstruction();
    const stakePool = PublicKey.unique();
    const stakePoolMint = PublicKey.unique();
    const rewardMintA = PublicKey.unique();
    const rewardMintB = PublicKey.unique();
    const invoker = Keypair.generate();
    const authority = invoker.publicKey;
    const amount = getBN(250.5, 9);
    const duration = getBN(30, 0);
    const nonce = 4;

    const prepareStakeInstructions = vi.fn().mockResolvedValue({ ixs: [stakeInstruction] });
    const prepareCreateRewardEntryInstructions = vi
      .fn()
      .mockResolvedValueOnce({ ixs: [rewardEntryInstructionA] })
      .mockResolvedValueOnce({ ixs: [rewardEntryInstructionB] });
    const client = makeClient({ prepareStakeInstructions, prepareCreateRewardEntryInstructions });

    const result = await stake(
      {
        stakePool,
        stakePoolMint,
        amount,
        duration,
        nonce,
        rewardPools: [
          { mint: rewardMintA, nonce: 1 },
          { mint: rewardMintB, nonce: 2, rewardPoolType: "dynamic" },
        ],
      },
      invoker,
      makeEnv(client),
    );

    expect(prepareStakeInstructions).toHaveBeenCalledWith(
      {
        stakePool,
        stakePoolMint,
        nonce,
        amount,
        duration,
        tokenProgramId: TOKEN_PROGRAM_ID,
      },
      expect.objectContaining({ invoker: expect.objectContaining({ publicKey: authority }) }),
    );
    expect(prepareCreateRewardEntryInstructions).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        stakePool,
        stakePoolMint,
        rewardMint: rewardMintA,
        depositNonce: nonce,
        rewardPoolNonce: 1,
      }),
      expect.anything(),
    );
    expect(prepareCreateRewardEntryInstructions).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        rewardMint: rewardMintB,
        depositNonce: nonce,
        rewardPoolNonce: 2,
        rewardPoolType: "dynamic",
      }),
      expect.anything(),
    );
    expect(result.instructions).toEqual(
      expect.arrayContaining([stakeInstruction, rewardEntryInstructionA, rewardEntryInstructionB]),
    );
  });
});

describe("claimRewards()", () => {
  it("claims a fixed pool through prepareClaimRewardsInstructions and creates a missing reward entry", async () => {
    const claimInstruction = makeInstruction();
    const rewardEntryInstruction = makeInstruction();
    const stakePool = PublicKey.unique();
    const stakePoolMint = PublicKey.unique();
    const rewardMint = PublicKey.unique();
    const invoker = Keypair.generate();
    const depositNonce = 3;
    const rewardPoolNonce = 7;

    const prepareClaimRewardsInstructions = vi.fn().mockResolvedValue({ ixs: [claimInstruction] });
    const prepareCreateRewardEntryInstructions = vi.fn().mockResolvedValue({ ixs: [rewardEntryInstruction] });
    const searchRewardEntries = vi.fn().mockResolvedValue([]);
    const dynamicClaimRewards = vi.fn();
    const client = makeClient({
      prepareClaimRewardsInstructions,
      prepareCreateRewardEntryInstructions,
      searchRewardEntries,
      programs: {
        rewardPoolProgram: { programId: PublicKey.unique() },
        rewardPoolDynamicProgram: { methods: { claimRewards: dynamicClaimRewards } },
      },
    });

    const result = await claimRewards(
      {
        stakePool,
        stakePoolMint,
        depositNonce,
        rewardPools: [{ rewardMint, rewardPoolNonce, tokenProgramId: TOKEN_PROGRAM_ID }],
      },
      invoker,
      makeEnv(client),
    );

    expect(prepareCreateRewardEntryInstructions).toHaveBeenCalledWith(
      expect.objectContaining({ rewardMint, depositNonce, rewardPoolNonce, rewardPoolType: "fixed" }),
      expect.anything(),
    );
    expect(prepareClaimRewardsInstructions).toHaveBeenCalledWith(
      expect.objectContaining({ stakePool, rewardMint, depositNonce, rewardPoolNonce, rewardPoolType: "fixed" }),
      expect.anything(),
    );
    expect(dynamicClaimRewards).not.toHaveBeenCalled();
    expect(result.instructions).toEqual(expect.arrayContaining([rewardEntryInstruction, claimInstruction]));
  });

  it("claims a dynamic pool through the dynamic program and not through prepareClaimRewardsInstructions", async () => {
    const claimInstruction = makeInstruction();
    const stakePool = PublicKey.unique();
    const stakePoolMint = PublicKey.unique();
    const rewardMint = PublicKey.unique();
    const invoker = Keypair.generate();
    const authority = invoker.publicKey;
    const depositNonce = 3;
    const rewardPoolNonce = 7;

    const instruction = vi.fn().mockResolvedValue(claimInstruction);
    const accounts = vi.fn().mockReturnValue({ instruction });
    const dynamicClaimRewards = vi.fn().mockReturnValue({ accounts });
    const prepareClaimRewardsInstructions = vi.fn();
    const client = makeClient({
      prepareClaimRewardsInstructions,
      programs: {
        rewardPoolDynamicProgram: {
          programId: PublicKey.unique(),
          methods: { claimRewards: dynamicClaimRewards },
        },
      },
    });

    const result = await claimRewards(
      {
        stakePool,
        stakePoolMint,
        depositNonce,
        rewardPools: [{ rewardMint, rewardPoolNonce, rewardPoolType: "dynamic" }],
      },
      invoker,
      makeEnv(client),
    );

    expect(prepareClaimRewardsInstructions).not.toHaveBeenCalled();
    expect(dynamicClaimRewards).toHaveBeenCalledTimes(1);
    expect(accounts).toHaveBeenCalledWith(
      expect.objectContaining({
        claimant: authority,
        tokenProgram: TOKEN_PROGRAM_ID,
      }),
    );
    expect(result.instructions).toEqual([claimInstruction]);
  });
});

describe("requestUnstake()", () => {
  it("returns the request instruction without unstaking", async () => {
    const requestInstruction = makeInstruction();
    const stakeEntry = PublicKey.unique();
    const invoker = Keypair.generate();
    const authority = invoker.publicKey;

    const instruction = vi.fn().mockResolvedValue(requestInstruction);
    const accounts = vi.fn().mockReturnValue({ instruction });
    const requestUnstakeMethod = vi.fn().mockReturnValue({ accounts });
    const prepareUnstakeInstructions = vi.fn();
    const client = makeClient({
      prepareUnstakeInstructions,
      programs: {
        stakePoolProgram: { methods: { requestUnstake: requestUnstakeMethod } },
      },
    });

    const result = await requestUnstake({ stakeEntry }, invoker, makeEnv(client));

    expect(accounts).toHaveBeenCalledWith({ stakeEntry, authority });
    expect(prepareUnstakeInstructions).not.toHaveBeenCalled();
    expect(result.instructions).toEqual([requestInstruction]);
  });
});

describe("unstake()", () => {
  it("calls prepareUnstakeInstructions with the stake entry nonce", async () => {
    const unstakeInstruction = makeInstruction();
    const stakePool = PublicKey.unique();
    const stakePoolMint = PublicKey.unique();
    const invoker = Keypair.generate();
    const authority = invoker.publicKey;
    const nonce = 9;

    const prepareUnstakeInstructions = vi.fn().mockResolvedValue({ ixs: [unstakeInstruction] });
    const client = makeClient({ prepareUnstakeInstructions });

    const result = await unstake(
      { stakePool, stakePoolMint, nonce, tokenProgramId: TOKEN_PROGRAM_ID },
      invoker,
      makeEnv(client),
    );

    expect(prepareUnstakeInstructions).toHaveBeenCalledWith(
      expect.objectContaining({ stakePool, stakePoolMint, nonce }),
      expect.objectContaining({ invoker: expect.objectContaining({ publicKey: authority }) }),
    );
    expect(result.instructions).toEqual([unstakeInstruction]);
  });
});
