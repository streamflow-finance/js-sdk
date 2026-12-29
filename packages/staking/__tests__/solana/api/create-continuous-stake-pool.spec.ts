import { TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { Keypair, PublicKey, type TransactionInstruction } from "@solana/web3.js";
import { pk } from "@streamflow/common";
import BN from "bn.js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  createContinuousStakePool,
  type ICreateContinuousStakePoolParams,
} from "../../../solana/api/create-continuous-stake-pool.js";
import { SolanaStakingClient } from "../../../solana/client.js";

const USDC_MINT = new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
const BONK_MINT = new PublicKey("DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263");

const STAKE_POOL_NONCE = 3;
const REWARD_POOL_NONCE = 1;
const SEED_STAKE_NONCE = 0;
const MIN_DURATION = new BN(30 * 24 * 60 * 60);
const INVOKER = Keypair.fromSeed(new Uint8Array(32).fill(7));

function makeClient(): SolanaStakingClient {
  const client = new SolanaStakingClient({ clusterUrl: "https://api.mainnet-beta.solana.com" });
  vi.spyOn(client.connection, "getMultipleAccountsInfo").mockResolvedValue([null]);
  return client;
}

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

type ProgramKey = "stakePoolProgram" | "rewardPoolDynamicProgram";

type IdlSeed = { kind: "const"; value: number[] } | { kind: "account"; path: string } | { kind: "arg"; path: string };

type IdlAccountMeta = { name: string; pda?: { seeds: IdlSeed[] } };

type IdlInstruction = {
  name: string;
  accounts: IdlAccountMeta[];
  args: Array<{ name: string; type: unknown }>;
};

function pdaFromIdl(
  program: SolanaStakingClient["programs"][ProgramKey],
  accountName: string,
  values: Record<string, PublicKey | number>,
): PublicKey {
  const idl = program.idl as unknown as { instructions: IdlInstruction[] };
  const instruction = idl.instructions.find((item) =>
    item.accounts.some((account) => account.name === accountName && account.pda !== undefined),
  );
  const seeds = instruction?.accounts.find((account) => account.name === accountName && account.pda)?.pda?.seeds;
  if (!instruction || !seeds) {
    throw new Error(`No PDA seeds for account ${accountName}`);
  }
  const seedBuffers = seeds.map((seed) => {
    if (seed.kind === "const") {
      return Buffer.from(seed.value);
    }
    const value = values[seed.path];
    if (seed.kind === "account") {
      if (!(value instanceof PublicKey)) {
        throw new Error(`Missing account value for PDA seed ${seed.path}`);
      }
      return value.toBuffer();
    }
    if (typeof value !== "number") {
      throw new Error(`Missing arg value for PDA seed ${seed.path}`);
    }
    const arg = instruction.args.find((item) => item.name === seed.path);
    const byteLength = arg?.type === "u8" ? 1 : arg?.type === "u32" ? 4 : 8;
    return new BN(value).toArrayLike(Buffer, "le", byteLength);
  });
  return PublicKey.findProgramAddressSync(seedBuffers, program.programId)[0];
}

function decodeRaw(
  program: SolanaStakingClient["programs"][ProgramKey],
  ix: TransactionInstruction,
): { name: string; data: object } | null {
  const coder = program.coder.instruction as unknown as {
    decode: (data: Buffer) => { name: string; data: object } | null;
  };
  return coder.decode(ix.data);
}

function decodeInstruction(
  client: SolanaStakingClient,
  programKey: ProgramKey,
  ix: TransactionInstruction,
): { name: string; args: Record<string, BN | boolean | number>; accounts: Record<string, PublicKey> } {
  const program = client.programs[programKey];
  const decoded = decodeRaw(program, ix);
  if (!decoded) {
    throw new Error(`Instruction data does not match ${programKey}`);
  }
  const idlInstruction = program.idl.instructions.find((item) => item.name === decoded.name);
  if (!idlInstruction) {
    throw new Error(`Instruction ${decoded.name} not found in ${programKey}`);
  }
  const accounts: Record<string, PublicKey> = {};
  idlInstruction.accounts.forEach((account, index) => {
    const meta = ix.keys[index];
    if (meta) {
      accounts[account.name] = meta.pubkey;
    }
  });
  return {
    name: decoded.name,
    args: decoded.data as unknown as Record<string, BN | boolean | number>,
    accounts,
  };
}

function findInstruction(
  instructions: TransactionInstruction[],
  client: SolanaStakingClient,
  programKey: ProgramKey,
  name: string,
): TransactionInstruction | undefined {
  const program = client.programs[programKey];
  return instructions.find((ix) => decodeRaw(program, ix)?.name === name);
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
