import { TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { Keypair, PublicKey } from "@solana/web3.js";
import { pk } from "@streamflow/common";
import BN from "bn.js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  createContinuousStakePool,
  type ICreateContinuousStakePoolParams,
} from "../../../solana/api/create-continuous-stake-pool.js";
import { decodeInstruction, findInstruction, makeClient, pdaFromIdl } from "./helpers.js";

const USDC_MINT = new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
const BONK_MINT = new PublicKey("DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263");

const STAKE_POOL_NONCE = 3;
const REWARD_POOL_NONCE = 1;
const SEED_STAKE_NONCE = 0;
const MIN_DURATION = new BN(30 * 24 * 60 * 60);
const INVOKER = Keypair.fromSeed(new Uint8Array(32).fill(7));

function makeParams(overrides: Partial<ICreateContinuousStakePoolParams> = {}): ICreateContinuousStakePoolParams {
  return {
    mint: USDC_MINT,
    rewardMint: BONK_MINT,
    stakePoolNonce: STAKE_POOL_NONCE,
    rewardPoolNonce: REWARD_POOL_NONCE,
    minDuration: MIN_DURATION,
    permissionless: true,
    fundDelegate: {
      startTs: new BN(1_735_689_600),
      period: new BN(86_400),
      expiryTs: new BN(1_767_225_600),
    },
    ...overrides,
  };
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("createContinuousStakePool()", () => {
  it("builds the creation groups from derived accounts and a seed stake of 1 raw unit", async () => {
    const client = makeClient();
    const invoker = INVOKER;
    const params = makeParams();

    const stakePoolSpy = vi.spyOn(client, "prepareCreateStakePoolInstructions");
    const rewardPoolSpy = vi.spyOn(client, "prepareCreateDynamicRewardPoolInstructions");
    const fundDelegateSpy = vi.spyOn(client, "prepareCreateFundDelegateInstructions");
    const seedStakeSpy = vi.spyOn(client, "prepareSeedStakeInstructions");
    const rewardEntrySpy = vi.spyOn(client, "prepareCreateRewardEntryInstructions");

    const result = await createContinuousStakePool(params, invoker, client);

    // stake_pool PDA: seeds ["stake-pool", USDC_MINT, invoker.publicKey (Keypair seed 7), nonce 3 as le u8],
    // program STAKEvGqQTtzJZH6BWDcbpzXXn2BBerPAgQ3EGLN2GH.
    const stakePool = new PublicKey("BoWYAq7qkrQHCYrgrhmVLj1JVPJGVshaqdL3oKc5c2M4");
    const rewardPool = pdaFromIdl(client.programs.rewardPoolDynamicProgram, "rewardPool", {
      stakePool,
      mint: BONK_MINT,
      nonce: REWARD_POOL_NONCE,
    });
    const stakeEntry = pdaFromIdl(client.programs.stakePoolProgram, "stakeEntry", {
      stakePool,
      authority: invoker.publicKey,
      nonce: SEED_STAKE_NONCE,
    });
    const fundDelegate = pdaFromIdl(client.programs.rewardPoolDynamicProgram, "fundDelegate", { rewardPool });
    const fundDelegateTokenAccount = getAssociatedTokenAddressSync(BONK_MINT, fundDelegate, true, TOKEN_PROGRAM_ID);

    expect(result.stakePool.equals(stakePool)).toBe(true);
    expect(result.rewardPool.equals(rewardPool)).toBe(true);
    expect(result.stakeEntry.equals(stakeEntry)).toBe(true);
    expect(result.fundDelegate.equals(fundDelegate)).toBe(true);
    expect(result.fundDelegateTokenAccount.equals(fundDelegateTokenAccount)).toBe(true);

    expect(result.instructionGroups).toHaveLength(4);

    const stakePoolGroup = result.instructionGroups[0]!;
    const rewardPoolGroup = result.instructionGroups[1]!;
    const seedStakeGroup = result.instructionGroups[2]!;
    const rewardEntryGroup = result.instructionGroups[3]!;
    expect(findInstruction(stakePoolGroup, client, "stakePoolProgram", "createPool")).toBeDefined();

    const createRewardPoolIx = findInstruction(rewardPoolGroup, client, "rewardPoolDynamicProgram", "createPool");
    const createFundDelegateIx = findInstruction(
      rewardPoolGroup,
      client,
      "rewardPoolDynamicProgram",
      "createFundDelegate",
    );
    expect(createRewardPoolIx).toBeDefined();
    expect(createFundDelegateIx).toBeDefined();

    const stakeIx = findInstruction(seedStakeGroup, client, "stakePoolProgram", "stake");
    expect(stakeIx).toBeDefined();
    const decodedStake = decodeInstruction(client, "stakePoolProgram", stakeIx!);
    expect(decodedStake.name).toBe("stake");
    expect(decodedStake.args.nonce).toBe(SEED_STAKE_NONCE);
    expect((decodedStake.args.amount as BN).eq(new BN(1))).toBe(true);
    expect((decodedStake.args.duration as BN).eq(MIN_DURATION)).toBe(true);
    expect(decodedStake.accounts.stakePool!.equals(stakePool)).toBe(true);
    expect(decodedStake.accounts.stakeEntry!.equals(stakeEntry)).toBe(true);

    const createEntryIx = findInstruction(rewardEntryGroup, client, "rewardPoolDynamicProgram", "createEntry");
    expect(createEntryIx).toBeDefined();

    expect(stakePoolSpy).toHaveBeenCalledWith(
      {
        maxWeight: new BN(1_000_000_000),
        minDuration: MIN_DURATION,
        maxDuration: MIN_DURATION,
        nonce: STAKE_POOL_NONCE,
        mint: USDC_MINT,
        permissionless: true,
        tokenProgramId: TOKEN_PROGRAM_ID,
        freezeStakeMint: null,
      },
      { invoker },
    );
    expect(rewardPoolSpy).toHaveBeenCalledWith(
      {
        stakePool,
        rewardMint: BONK_MINT,
        nonce: REWARD_POOL_NONCE,
        tokenProgramId: TOKEN_PROGRAM_ID,
      },
      { invoker },
    );
    expect(fundDelegateSpy).toHaveBeenCalledWith(
      {
        rewardPool,
        mint: BONK_MINT,
        startTs: params.fundDelegate.startTs,
        period: params.fundDelegate.period,
        expiryTs: params.fundDelegate.expiryTs,
        tokenProgramId: TOKEN_PROGRAM_ID,
      },
      { invoker },
    );

    const [seedStakeArgs] = seedStakeSpy.mock.calls[0]!;
    expect(pk(seedStakeArgs.stakePool).equals(stakePool)).toBe(true);
    expect(pk(seedStakeArgs.stakePoolMint).equals(USDC_MINT)).toBe(true);
    expect(seedStakeArgs.nonce).toBe(SEED_STAKE_NONCE);
    expect(seedStakeArgs.amount.eq(new BN(1))).toBe(true);
    expect(seedStakeArgs.duration.eq(MIN_DURATION)).toBe(true);
    expect(pk(seedStakeArgs.tokenProgramId!).equals(TOKEN_PROGRAM_ID)).toBe(true);
    expect(seedStakeArgs.isNative).toBe(false);

    expect(rewardEntrySpy).toHaveBeenCalledWith(
      {
        stakePool,
        stakePoolMint: USDC_MINT,
        depositNonce: SEED_STAKE_NONCE,
        rewardPoolNonce: REWARD_POOL_NONCE,
        rewardMint: BONK_MINT,
        rewardPoolType: "dynamic",
        tokenProgramId: TOKEN_PROGRAM_ID,
      },
      { invoker },
    );
  });

  it("uses the caller-supplied reward mint on the dynamic reward pool instruction", async () => {
    const client = makeClient();
    const invoker = INVOKER;

    const result = await createContinuousStakePool(makeParams(), invoker, client);

    const stakePool = pdaFromIdl(client.programs.stakePoolProgram, "stakePool", {
      mint: USDC_MINT,
      creator: invoker.publicKey,
      nonce: STAKE_POOL_NONCE,
    });
    const rewardPoolGroup = result.instructionGroups[1]!;
    const createRewardPoolIx = findInstruction(rewardPoolGroup, client, "rewardPoolDynamicProgram", "createPool");

    expect(createRewardPoolIx).toBeDefined();
    const decodedCreatePool = decodeInstruction(client, "rewardPoolDynamicProgram", createRewardPoolIx!);
    expect(decodedCreatePool.name).toBe("createPool");
    expect(decodedCreatePool.accounts.mint!.equals(BONK_MINT)).toBe(true);
    expect(Object.values(decodedCreatePool.accounts).some((key) => key.equals(USDC_MINT))).toBe(false);

    expect(decodedCreatePool.args.nonce).toBe(REWARD_POOL_NONCE);
    expect(decodedCreatePool.args.permissionless).toBe(false);

    expect(
      result.rewardPool.equals(
        pdaFromIdl(client.programs.rewardPoolDynamicProgram, "rewardPool", {
          stakePool,
          mint: BONK_MINT,
          nonce: REWARD_POOL_NONCE,
        }),
      ),
    ).toBe(true);
    expect(
      result.rewardPool.equals(
        pdaFromIdl(client.programs.rewardPoolDynamicProgram, "rewardPool", {
          stakePool,
          mint: USDC_MINT,
          nonce: REWARD_POOL_NONCE,
        }),
      ),
    ).toBe(false);
  });

  it("honours distinct stake and reward token programs", async () => {
    const client = makeClient();
    const invoker = INVOKER;
    const rewardTokenProgramId = new PublicKey("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");

    const fundDelegateSpy = vi.spyOn(client, "prepareCreateFundDelegateInstructions");
    const seedStakeSpy = vi.spyOn(client, "prepareSeedStakeInstructions");

    const result = await createContinuousStakePool(
      makeParams({ rewardTokenProgramId, stakeTokenProgramId: TOKEN_PROGRAM_ID }),
      invoker,
      client,
    );

    const fundDelegate = result.fundDelegate;
    expect(
      result.fundDelegateTokenAccount.equals(
        getAssociatedTokenAddressSync(BONK_MINT, fundDelegate, true, rewardTokenProgramId),
      ),
    ).toBe(true);

    const [fundDelegateArgs] = fundDelegateSpy.mock.calls[0]!;
    expect(pk(fundDelegateArgs.tokenProgramId!).equals(rewardTokenProgramId)).toBe(true);

    const [seedStakeArgs] = seedStakeSpy.mock.calls[0]!;
    expect(pk(seedStakeArgs.tokenProgramId!).equals(TOKEN_PROGRAM_ID)).toBe(true);
  });
});
