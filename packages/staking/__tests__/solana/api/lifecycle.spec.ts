import { ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { type AccountInfo, Keypair, PublicKey, type TransactionInstruction } from "@solana/web3.js";
import BN from "bn.js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { claimRewards } from "../../../solana/api/claim-rewards.js";
import { requestUnstake } from "../../../solana/api/request-unstake.js";
import { stake } from "../../../solana/api/stake.js";
import { unstake } from "../../../solana/api/unstake.js";
import { SolanaStakingClient } from "../../../solana/client.js";

const STAKE_POOL = new PublicKey("AKnL4NNf3DGWZJS6cPknBuEGnVsV4A4m5tgebLHaRSZ9");
const STAKE_POOL_MINT = new PublicKey("9hSR6S7WPtxmTojgo6GG3k4yDPecgJY292j7xrsUGWBu");
const REWARD_MINT_FIXED = new PublicKey("GyGKxMyg1p9SsHfm15MkNUu1u9TN2JtTspcdmrtGUdse");
const REWARD_MINT_DYNAMIC = new PublicKey("EdmxWPmx2WH6WgFfTdu9xfkYf3k1g5wD1zccTVySEEh1");
const AUTHORITY = new PublicKey("GmaDrppBC7P5ARKV8g3djiwP89vz1jLK23V2GBjuAEGB");
// [stake-entry, STAKE_POOL, AUTHORITY, u32le(1)] under the stake pool program STAKEvGqQTtzJZH6BWDcbpzXXn2BBerPAgQ3EGLN2GH
const STAKE_ENTRY_NONCE_1 = new PublicKey("H9k1HM6XVrqGUnyp7CfYjpkaaqSThmmWNsGHDqCucxuJ");

const AMOUNT = 1_000_000;
const MIN_DURATION = 86_400;
const DEPOSIT_NONCE = 1;
const FIXED_REWARD_POOL_NONCE = 7;
const DYNAMIC_REWARD_POOL_NONCE = 2;

const invoker = Keypair.fromSeed(new Uint8Array(32).fill(7));

interface IdlSeed {
  kind: "const" | "arg" | "account";
  value?: number[];
  path?: string;
}

interface IdlInstructionShape {
  name: string;
  args: { name: string; type: string | { option: string } }[];
  accounts: { name: string; pda?: { seeds: IdlSeed[]; program?: IdlSeed } | null }[];
}

function idlInstructions(program: any): IdlInstructionShape[] {
  return (program.idl as { instructions: IdlInstructionShape[] }).instructions;
}

function idlPda(
  program: any,
  idlInstructionName: string,
  accountName: string,
  context: { accounts: Record<string, PublicKey>; args?: Record<string, number> },
): PublicKey {
  const instruction = idlInstructions(program).find((item) => item.name === idlInstructionName);
  const account = instruction?.accounts.find((item) => item.name === accountName);
  if (!instruction || !account?.pda) {
    throw new Error(`No PDA declared for ${idlInstructionName}.${accountName}`);
  }
  const seeds = account.pda.seeds.map((seed) => {
    if (seed.kind === "const") {
      return Buffer.from(seed.value!);
    }
    if (seed.kind === "account") {
      const key = context.accounts[seed.path!];
      if (!key) {
        throw new Error(`Missing seed account ${seed.path}`);
      }
      return key.toBuffer();
    }
    const value = context.args?.[seed.path!];
    if (value === undefined) {
      throw new Error(`Missing seed arg ${seed.path}`);
    }
    const argType = instruction.args.find((item) => item.name === seed.path)?.type;
    const argName = typeof argType === "string" ? argType : undefined;
    const size = argName === "u8" ? 1 : argName === "u64" ? 8 : 4;
    return new BN(value).toArrayLike(Buffer, "le", size);
  });
  const pdaProgram = account.pda.program;
  let programId: PublicKey = program.programId;
  if (pdaProgram?.kind === "const") {
    programId = new PublicKey(pdaProgram.value!);
  } else if (pdaProgram?.kind === "account") {
    const relatedProgram = context.accounts[pdaProgram.path!];
    if (!relatedProgram) {
      throw new Error(`Missing program account ${pdaProgram.path}`);
    }
    programId = relatedProgram;
  }
  return PublicKey.findProgramAddressSync(seeds, programId)[0]!;
}

async function accountFixture(program: any, name: string, data: Record<string, unknown>) {
  return {
    executable: false,
    lamports: 1_000_000_000,
    owner: program.programId as PublicKey,
    data: (await program.coder.accounts.encode(name, data)) as Buffer,
  };
}

function stakePoolData(vault: PublicKey, stakeMint: PublicKey): Record<string, unknown> {
  return {
    bump: 255,
    nonce: 0,
    mint: STAKE_POOL_MINT,
    creator: AUTHORITY,
    authority: AUTHORITY,
    minWeight: new BN(100_000_000),
    maxWeight: new BN(1_000_000_000),
    minDuration: new BN(MIN_DURATION),
    maxDuration: new BN(MIN_DURATION),
    permissionless: true,
    vault,
    stakeMint,
    totalStake: new BN(0),
    totalEffectiveStake: new BN(0),
    freezeStakeMint: false,
    unstakePeriod: new BN(0),
    isTotalStakeCapped: false,
    remainingTotalStake: new BN(0),
    expiryTs: new BN(0),
    autoUnstake: false,
    buffer: new Array<number>(37).fill(0),
  };
}

function stakeEntryData(nonce: number): Record<string, unknown> {
  return {
    nonce,
    stakePool: STAKE_POOL,
    payer: AUTHORITY,
    authority: AUTHORITY,
    amount: new BN(1_500_000),
    duration: new BN(MIN_DURATION),
    effectiveAmount: new BN(1_500_000),
    createdTs: new BN(1_700_000_000),
    closedTs: new BN(0),
    priorTotalEffectiveStake: new BN(0),
    unstakeTs: new BN(0),
    isSponsored: false,
    autoUnstake: false,
    buffer: new Array<number>(38).fill(0),
  };
}

function fixedRewardPoolData(vault: PublicKey): Record<string, unknown> {
  return {
    bump: 254,
    nonce: FIXED_REWARD_POOL_NONCE,
    stakePool: STAKE_POOL,
    mint: REWARD_MINT_FIXED,
    creator: AUTHORITY,
    authority: AUTHORITY,
    rewardAmount: new BN(1_000),
    rewardPeriod: new BN(MIN_DURATION),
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
    buffer: new Array<number>(40).fill(0),
  };
}

function dynamicRewardPoolData(vault: PublicKey): Record<string, unknown> {
  return {
    bump: 253,
    nonce: DYNAMIC_REWARD_POOL_NONCE,
    stakePool: STAKE_POOL,
    governor: AUTHORITY,
    mint: REWARD_MINT_DYNAMIC,
    creator: AUTHORITY,
    authority: AUTHORITY,
    permissionless: true,
    claimPeriod: new BN(0),
    claimStartTs: new BN(0),
    vault,
    fundedAmount: new BN(0),
    claimedAmount: new BN(0),
    rewardsState: new BN(0),
    lastAmount: new BN(0),
    createdTs: new BN(0),
    rewardsStatePrecision: 0,
    buffer: new Array<number>(127).fill(0),
  };
}

function anchorProgramFor(client: SolanaStakingClient, programId: PublicKey) {
  return [
    client.programs.stakePoolProgram,
    client.programs.rewardPoolProgram,
    client.programs.rewardPoolDynamicProgram,
  ].find((program) => program.programId.equals(programId));
}

function decodeInstruction(program: any, instruction: TransactionInstruction) {
  const decoded = program.coder.instruction.decode(instruction.data);
  if (!decoded) {
    throw new Error(`Instruction does not decode for ${program.programId.toBase58()}`);
  }
  const idlInstruction = idlInstructions(program).find((item) => item.name === decoded.name);
  if (!idlInstruction) {
    throw new Error(`IDL instruction ${decoded.name} not found`);
  }
  const accounts: Record<string, PublicKey> = {};
  idlInstruction.accounts.forEach((account, index) => {
    const key = instruction.keys[index];
    if (!key) {
      throw new Error(`Missing account key for ${account.name}`);
    }
    accounts[account.name] = key.pubkey;
  });
  return { name: decoded.name as string, args: decoded.data as Record<string, unknown>, accounts };
}

function instructionName(client: SolanaStakingClient, instruction: TransactionInstruction): string {
  const program = anchorProgramFor(client, instruction.programId);
  if (program) {
    return decodeInstruction(program, instruction).name;
  }
  if (instruction.programId.equals(ASSOCIATED_TOKEN_PROGRAM_ID) && instruction.data.length === 0) {
    return "createAssociatedTokenAccount";
  }
  throw new Error(`Unrecognized instruction program ${instruction.programId.toBase58()}`);
}

function tokenAccountAddress(mint: PublicKey): PublicKey {
  return getAssociatedTokenAddressSync(mint, AUTHORITY, true, TOKEN_PROGRAM_ID);
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("lifecycle flow", () => {
  it.each([false, true])(
    "stakes with a free nonce, claims fixed and dynamic pools, requests unstake and unstakes (shouldClose=%s)",
    async (shouldClose) => {
      const client = new SolanaStakingClient({ clusterUrl: "https://api.mainnet-beta.solana.com" });
      const { stakePoolProgram, rewardPoolProgram, rewardPoolDynamicProgram } = client.programs;

      const stakeVault = idlPda(stakePoolProgram, "createPool", "vault", { accounts: { stakePool: STAKE_POOL } });
      const stakeMint = idlPda(stakePoolProgram, "createPool", "stakeMint", { accounts: { stakePool: STAKE_POOL } });
      const fixedRewardPool = idlPda(rewardPoolProgram, "createPool", "rewardPool", {
        accounts: { stakePool: STAKE_POOL, mint: REWARD_MINT_FIXED },
        args: { nonce: FIXED_REWARD_POOL_NONCE },
      });
      const fixedRewardVault = idlPda(rewardPoolProgram, "createPool", "vault", {
        accounts: { rewardPool: fixedRewardPool },
      });
      const fixedRewardEntry = idlPda(rewardPoolProgram, "createEntry", "rewardEntry", {
        accounts: { rewardPool: fixedRewardPool, stakeEntry: STAKE_ENTRY_NONCE_1 },
      });
      const dynamicRewardPool = idlPda(rewardPoolDynamicProgram, "createPool", "rewardPool", {
        accounts: { stakePool: STAKE_POOL, mint: REWARD_MINT_DYNAMIC },
        args: { nonce: DYNAMIC_REWARD_POOL_NONCE },
      });
      const dynamicRewardVault = idlPda(rewardPoolDynamicProgram, "createPool", "vault", {
        accounts: { rewardPool: dynamicRewardPool },
      });
      const dynamicRewardEntry = idlPda(rewardPoolDynamicProgram, "createEntry", "rewardEntry", {
        accounts: { rewardPool: dynamicRewardPool, stakeEntry: STAKE_ENTRY_NONCE_1 },
      });

      const stakeEntryAccount = (nonce: number) =>
        accountFixture(stakePoolProgram, "stakeEntry", stakeEntryData(nonce));
      const stakeEntryRows = await Promise.all(
        [0, 2].map(async (nonce) => ({
          pubkey: idlPda(stakePoolProgram, "stake", "stakeEntry", {
            accounts: { stakePool: STAKE_POOL, authority: AUTHORITY },
            args: { nonce },
          }),
          account: await stakeEntryAccount(nonce),
        })),
      );
      const accountsByKey = new Map<string, AccountInfo<Buffer>>([
        [
          STAKE_POOL.toBase58(),
          await accountFixture(stakePoolProgram, "stakePool", stakePoolData(stakeVault, stakeMint)),
        ],
        [STAKE_ENTRY_NONCE_1.toBase58(), await stakeEntryAccount(DEPOSIT_NONCE)],
        [
          fixedRewardPool.toBase58(),
          await accountFixture(rewardPoolProgram, "rewardPool", fixedRewardPoolData(fixedRewardVault)),
        ],
        [
          dynamicRewardPool.toBase58(),
          await accountFixture(rewardPoolDynamicProgram, "rewardPool", dynamicRewardPoolData(dynamicRewardVault)),
        ],
      ]);

      vi.spyOn(client.connection, "getMultipleAccountsInfo").mockImplementation(async (keys) => keys.map(() => null));
      vi.spyOn(client.connection, "getAccountInfo").mockImplementation(
        async (address) => accountsByKey.get(address.toBase58()) ?? null,
      );
      vi.spyOn(client.connection, "getProgramAccounts").mockImplementation(async (programId) =>
        programId.equals(stakePoolProgram.programId) ? stakeEntryRows : [],
      );

      const env = { client };

      const stakeResult = await stake(
        {
          stakePool: STAKE_POOL,
          stakePoolMint: STAKE_POOL_MINT,
          amount: new BN(AMOUNT),
          duration: new BN(MIN_DURATION),
          rewardPools: [
            {
              mint: REWARD_MINT_DYNAMIC,
              nonce: DYNAMIC_REWARD_POOL_NONCE,
              rewardPoolType: "dynamic",
            },
          ],
        },
        invoker,
        env,
      );

      expect(stakeResult.instructions.map((instruction) => instructionName(client, instruction))).toEqual([
        "createAssociatedTokenAccount",
        "createAssociatedTokenAccount",
        "stake",
        "createEntry",
      ]);
      const stakeTokenAccounts = stakeResult.instructions.filter((instruction) =>
        instruction.programId.equals(ASSOCIATED_TOKEN_PROGRAM_ID),
      );
      expect(stakeTokenAccounts[0]!.keys[1]!.pubkey.equals(tokenAccountAddress(STAKE_POOL_MINT))).toBe(true);
      expect(stakeTokenAccounts[1]!.keys[1]!.pubkey.equals(tokenAccountAddress(stakeMint))).toBe(true);

      const stakeInstruction = decodeInstruction(
        stakePoolProgram,
        stakeResult.instructions.find((instruction) => instruction.programId.equals(stakePoolProgram.programId))!,
      );
      const stakeArgs = stakeInstruction.args as { nonce: number; amount: BN; duration: BN };
      expect(stakeInstruction.name).toBe("stake");
      expect(stakeArgs.nonce).toBe(DEPOSIT_NONCE);
      expect(stakeArgs.amount.eq(new BN(AMOUNT))).toBe(true);
      expect(stakeArgs.duration.eq(new BN(MIN_DURATION))).toBe(true);
      expect(stakeInstruction.accounts.stakePool!.equals(STAKE_POOL)).toBe(true);
      expect(stakeInstruction.accounts.stakeEntry!.equals(STAKE_ENTRY_NONCE_1)).toBe(true);
      expect(stakeInstruction.accounts.authority!.equals(AUTHORITY)).toBe(true);
      expect(stakeInstruction.accounts.payer!.equals(AUTHORITY)).toBe(true);
      expect(stakeInstruction.accounts.from!.equals(tokenAccountAddress(STAKE_POOL_MINT))).toBe(true);
      expect(stakeInstruction.accounts.vault!.equals(stakeVault)).toBe(true);
      expect(stakeInstruction.accounts.mint!.equals(STAKE_POOL_MINT)).toBe(true);
      expect(stakeInstruction.accounts.stakeMint!.equals(stakeMint)).toBe(true);
      expect(stakeInstruction.accounts.to!.equals(tokenAccountAddress(stakeMint))).toBe(true);
      expect(stakeInstruction.accounts.tokenProgram!.equals(TOKEN_PROGRAM_ID)).toBe(true);

      const dynamicCreateEntry = decodeInstruction(
        rewardPoolDynamicProgram,
        stakeResult.instructions.find((instruction) =>
          instruction.programId.equals(rewardPoolDynamicProgram.programId),
        )!,
      );
      expect(dynamicCreateEntry.name).toBe("createEntry");
      expect(dynamicCreateEntry.accounts.stakePool!.equals(STAKE_POOL)).toBe(true);
      expect(dynamicCreateEntry.accounts.stakeEntry!.equals(STAKE_ENTRY_NONCE_1)).toBe(true);
      expect(dynamicCreateEntry.accounts.rewardPool!.equals(dynamicRewardPool)).toBe(true);
      expect(dynamicCreateEntry.accounts.rewardEntry!.equals(dynamicRewardEntry)).toBe(true);
      expect(dynamicCreateEntry.accounts.payer!.equals(AUTHORITY)).toBe(true);
      expect(dynamicCreateEntry.accounts.authority!.equals(AUTHORITY)).toBe(true);

      const fixedClaimResult = await claimRewards(
        {
          stakePool: STAKE_POOL,
          stakePoolMint: STAKE_POOL_MINT,
          depositNonce: DEPOSIT_NONCE,
          rewardPools: [
            {
              rewardMint: REWARD_MINT_FIXED,
              rewardPoolNonce: FIXED_REWARD_POOL_NONCE,
              tokenProgramId: TOKEN_PROGRAM_ID,
            },
          ],
        },
        invoker,
        env,
      );

      expect(fixedClaimResult.instructions.map((instruction) => instructionName(client, instruction))).toEqual([
        "createAssociatedTokenAccount",
        "createEntry",
        "claimRewards",
      ]);
      expect(
        fixedClaimResult.instructions.some((instruction) =>
          instruction.programId.equals(rewardPoolDynamicProgram.programId),
        ),
      ).toBe(false);
      expect(fixedClaimResult.instructions[0]!.keys[1]!.pubkey.equals(tokenAccountAddress(REWARD_MINT_FIXED))).toBe(
        true,
      );
      const fixedCreateEntry = decodeInstruction(rewardPoolProgram, fixedClaimResult.instructions[1]!);
      expect(fixedCreateEntry.name).toBe("createEntry");
      expect(fixedCreateEntry.accounts.stakePool!.equals(STAKE_POOL)).toBe(true);
      expect(fixedCreateEntry.accounts.stakeEntry!.equals(STAKE_ENTRY_NONCE_1)).toBe(true);
      expect(fixedCreateEntry.accounts.rewardPool!.equals(fixedRewardPool)).toBe(true);
      expect(fixedCreateEntry.accounts.rewardEntry!.equals(fixedRewardEntry)).toBe(true);
      expect(fixedCreateEntry.accounts.payer!.equals(AUTHORITY)).toBe(true);
      expect(fixedCreateEntry.accounts.authority!.equals(AUTHORITY)).toBe(true);
      const fixedClaim = decodeInstruction(rewardPoolProgram, fixedClaimResult.instructions[2]!);
      expect(fixedClaim.name).toBe("claimRewards");
      expect(fixedClaim.accounts.rewardPool!.equals(fixedRewardPool)).toBe(true);
      expect(fixedClaim.accounts.stakeEntry!.equals(STAKE_ENTRY_NONCE_1)).toBe(true);
      expect(fixedClaim.accounts.rewardEntry!.equals(fixedRewardEntry)).toBe(true);
      expect(fixedClaim.accounts.claimant!.equals(AUTHORITY)).toBe(true);
      expect(fixedClaim.accounts.mint!.equals(REWARD_MINT_FIXED)).toBe(true);
      expect(fixedClaim.accounts.vault!.equals(fixedRewardVault)).toBe(true);
      expect(fixedClaim.accounts.to!.equals(tokenAccountAddress(REWARD_MINT_FIXED))).toBe(true);
      expect(fixedClaim.accounts.tokenProgram!.equals(TOKEN_PROGRAM_ID)).toBe(true);

      const dynamicClaimResult = await claimRewards(
        {
          stakePool: STAKE_POOL,
          stakePoolMint: STAKE_POOL_MINT,
          depositNonce: DEPOSIT_NONCE,
          rewardPools: [
            {
              rewardMint: REWARD_MINT_DYNAMIC,
              rewardPoolNonce: DYNAMIC_REWARD_POOL_NONCE,
              rewardPoolType: "dynamic",
            },
          ],
        },
        invoker,
        env,
      );

      expect(dynamicClaimResult.instructions.map((instruction) => instructionName(client, instruction))).toEqual([
        "createAssociatedTokenAccount",
        "claimRewards",
      ]);
      expect(
        dynamicClaimResult.instructions.some((instruction) =>
          instruction.programId.equals(rewardPoolProgram.programId),
        ),
      ).toBe(false);
      expect(dynamicClaimResult.instructions[0]!.keys[1]!.pubkey.equals(tokenAccountAddress(REWARD_MINT_DYNAMIC))).toBe(
        true,
      );
      const dynamicClaim = decodeInstruction(rewardPoolDynamicProgram, dynamicClaimResult.instructions[1]!);
      expect(dynamicClaim.name).toBe("claimRewards");
      expect(dynamicClaim.accounts.rewardPool!.equals(dynamicRewardPool)).toBe(true);
      expect(dynamicClaim.accounts.stakeEntry!.equals(STAKE_ENTRY_NONCE_1)).toBe(true);
      expect(dynamicClaim.accounts.rewardEntry!.equals(dynamicRewardEntry)).toBe(true);
      expect(dynamicClaim.accounts.stakePool!.equals(STAKE_POOL)).toBe(true);
      expect(dynamicClaim.accounts.claimant!.equals(AUTHORITY)).toBe(true);
      expect(dynamicClaim.accounts.mint!.equals(REWARD_MINT_DYNAMIC)).toBe(true);
      expect(dynamicClaim.accounts.vault!.equals(dynamicRewardVault)).toBe(true);
      expect(dynamicClaim.accounts.to!.equals(tokenAccountAddress(REWARD_MINT_DYNAMIC))).toBe(true);
      expect(dynamicClaim.accounts.tokenProgram!.equals(TOKEN_PROGRAM_ID)).toBe(true);

      const requestUnstakeResult = await requestUnstake({ stakeEntry: STAKE_ENTRY_NONCE_1 }, invoker, env);

      expect(requestUnstakeResult.instructions.map((instruction) => instructionName(client, instruction))).toEqual([
        "requestUnstake",
      ]);
      const requestUnstakeInstruction = decodeInstruction(stakePoolProgram, requestUnstakeResult.instructions[0]!);
      expect(requestUnstakeInstruction.name).toBe("requestUnstake");
      expect(requestUnstakeInstruction.accounts.stakeEntry!.equals(STAKE_ENTRY_NONCE_1)).toBe(true);
      expect(requestUnstakeInstruction.accounts.authority!.equals(AUTHORITY)).toBe(true);
      expect(requestUnstakeInstruction.accounts.stakePool!.equals(STAKE_POOL)).toBe(true);

      const unstakeResult = await unstake(
        {
          stakePool: STAKE_POOL,
          stakePoolMint: STAKE_POOL_MINT,
          nonce: DEPOSIT_NONCE,
          tokenProgramId: TOKEN_PROGRAM_ID,
          shouldClose,
        },
        invoker,
        env,
      );

      expect(unstakeResult.instructions.map((instruction) => instructionName(client, instruction))).toEqual([
        "unstake",
      ]);
      const unstakeInstruction = decodeInstruction(stakePoolProgram, unstakeResult.instructions[0]!);
      const unstakeArgs = unstakeInstruction.args as { shouldClose: boolean };
      expect(unstakeInstruction.name).toBe("unstake");
      expect(unstakeArgs.shouldClose).toBe(shouldClose);
      expect(unstakeInstruction.accounts.stakePool!.equals(STAKE_POOL)).toBe(true);
      expect(unstakeInstruction.accounts.stakeEntry!.equals(STAKE_ENTRY_NONCE_1)).toBe(true);
      expect(unstakeInstruction.accounts.authority!.equals(AUTHORITY)).toBe(true);
      expect(unstakeInstruction.accounts.to!.equals(tokenAccountAddress(STAKE_POOL_MINT))).toBe(true);
      expect(unstakeInstruction.accounts.from!.equals(tokenAccountAddress(stakeMint))).toBe(true);
      expect(unstakeInstruction.accounts.vault!.equals(stakeVault)).toBe(true);
      expect(unstakeInstruction.accounts.mint!.equals(STAKE_POOL_MINT)).toBe(true);
      expect(unstakeInstruction.accounts.stakeMint!.equals(stakeMint)).toBe(true);
      expect(unstakeInstruction.accounts.tokenProgram!.equals(TOKEN_PROGRAM_ID)).toBe(true);
    },
  );
});
