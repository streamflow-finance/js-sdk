// Shared test helpers for the staking api specs.
import { type AccountInfo, PublicKey, type TransactionInstruction } from "@solana/web3.js";
import BN from "bn.js";
import { vi } from "vitest";

import { SolanaStakingClient } from "../../../solana/client.js";

export type ProgramKey = "stakePoolProgram" | "rewardPoolProgram" | "rewardPoolDynamicProgram";

type IdlSeed = { kind: "const"; value: number[] } | { kind: "account"; path: string } | { kind: "arg"; path: string };

type IdlAccountMeta = { name: string; pda?: { seeds: IdlSeed[] } };

type IdlInstruction = {
  name: string;
  accounts: IdlAccountMeta[];
  args: Array<{ name: string; type: unknown }>;
};

export function makeClient(): SolanaStakingClient {
  const client = new SolanaStakingClient({ clusterUrl: "https://api.mainnet-beta.solana.com" });
  vi.spyOn(client.connection, "getMultipleAccountsInfo").mockResolvedValue([null]);
  vi.spyOn(client.connection, "getAccountInfo").mockResolvedValue(null);
  vi.spyOn(client.connection, "getAccountInfoAndContext").mockResolvedValue({
    context: { slot: 0 },
    value: null,
  });
  return client;
}

export function stubAccountInfo(client: SolanaStakingClient, accountInfo: AccountInfo<Buffer>): void {
  vi.mocked(client.connection.getAccountInfo).mockResolvedValue(accountInfo);
}

export function pdaFromIdl(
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

export function decodeRaw(
  program: SolanaStakingClient["programs"][ProgramKey],
  ix: TransactionInstruction,
): { name: string; data: object } | null {
  const coder = program.coder.instruction as unknown as {
    decode: (data: Buffer) => { name: string; data: object } | null;
  };
  return coder.decode(ix.data);
}

export function decodeInstruction(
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

export function findInstruction(
  instructions: TransactionInstruction[],
  client: SolanaStakingClient,
  programKey: ProgramKey,
  name: string,
): TransactionInstruction | undefined {
  const program = client.programs[programKey];
  return instructions.find((ix) => decodeRaw(program, ix)?.name === name);
}
