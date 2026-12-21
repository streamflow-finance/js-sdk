import { describe, expect, test } from "vitest";
import {
  AccountRole,
  address,
  blockhash,
  compileTransaction,
  decompileTransactionMessage,
  getCompiledTransactionMessageDecoder,
} from "@solana/kit";
import { ComputeBudgetProgram, Connection, PublicKey, TransactionInstruction } from "@solana/web3.js";

import { prepareBaseInstructions } from "../../solana/utils.js";
import { createV1TransactionMessage } from "../../solana/kit/index.js";

const publicKey = (seed: number) => new PublicKey(new Uint8Array(32).fill(seed));
const payer = publicKey(1);
const program = publicKey(2);
const recipient = publicKey(3);
const signer = publicKey(5);
const lifetimeBlockhash = publicKey(4).toBase58();

const options = {
  feePayer: address(payer.toBase58()),
  lifetime: { blockhash: blockhash(lifetimeBlockhash), lastValidBlockHeight: 42n },
  loadedAccountsDataSizeLimit: 4_000_000,
};

const instruction = () =>
  new TransactionInstruction({
    programId: program,
    keys: [
      { pubkey: payer, isSigner: true, isWritable: true },
      { pubkey: recipient, isSigner: false, isWritable: false },
      { pubkey: payer, isSigner: false, isWritable: true },
    ],
    data: Buffer.from([9, 8, 7]),
  });

const decode = (message: ReturnType<typeof createV1TransactionMessage>) => {
  const decoded = decompileTransactionMessage(
    getCompiledTransactionMessageDecoder().decode(compileTransaction(message).messageBytes),
  );
  if (decoded.version !== 1) throw new Error("Expected a V1 transaction message");
  return decoded;
};

describe("createV1TransactionMessage", () => {
  test("moves Streamflow's prepared compute budget into a V1 header and rounds fees up", () => {
    const prepared = prepareBaseInstructions(new Connection("http://127.0.0.1:8899"), {
      computePrice: 50_000,
      computeLimit: 100_001,
    });
    const message = createV1TransactionMessage([...prepared, instruction()], options);
    const decoded = decode(message);

    expect(decoded.version).toBe(1);
    expect(decoded.config).toEqual({
      computeUnitLimit: 100_001,
      loadedAccountsDataSizeLimit: 4_000_000,
      priorityFeeLamports: 5_001n,
    });
    expect(decoded.instructions).toHaveLength(1);
  });

  test("preserves instruction order, data, duplicate accounts, and signer roles", () => {
    const first = instruction();
    const second = new TransactionInstruction({
      programId: recipient,
      keys: [{ pubkey: signer, isSigner: true, isWritable: false }],
      data: Buffer.from([1, 2, 3, 4]),
    });
    const message = createV1TransactionMessage([first, second], { ...options, computeUnitLimit: 200_000 });
    const decoded = decode(message);

    expect(decoded.instructions.map((ix) => ix.programAddress)).toEqual([program.toBase58(), recipient.toBase58()]);
    expect(decoded.instructions[0]!.data).toEqual(new Uint8Array([9, 8, 7]));
    expect(decoded.instructions[0]!.accounts?.map((account) => account.address)).toEqual([
      payer.toBase58(),
      recipient.toBase58(),
      payer.toBase58(),
    ]);
    expect(message.instructions[0]!.accounts?.map((account) => account.role)).toEqual([
      AccountRole.WRITABLE_SIGNER,
      AccountRole.READONLY,
      AccountRole.WRITABLE,
    ]);
    expect(decoded.instructions[1]!.accounts?.[0]?.role).toBe(AccountRole.READONLY_SIGNER);
  });

  test("accepts an explicit zero or positive total priority fee", () => {
    expect(
      decode(createV1TransactionMessage([instruction()], { ...options, computeUnitLimit: 1, priorityFeeLamports: 0n }))
        .config?.priorityFeeLamports,
    ).toBe(0n);
    expect(
      decode(
        createV1TransactionMessage([instruction()], {
          ...options,
          computeUnitLimit: 100_000,
          priorityFeeLamports: 123n,
        }),
      ).config?.priorityFeeLamports,
    ).toBe(123n);
  });

  test("requires a limit and validates the V1 resource limits", () => {
    expect(() => createV1TransactionMessage([instruction()], options)).toThrow();
    for (const computeUnitLimit of [0, -1, 1.5, 1_400_001]) {
      expect(() => createV1TransactionMessage([instruction()], { ...options, computeUnitLimit })).toThrow();
    }
    for (const loadedAccountsDataSizeLimit of [0, -1, 1.5, 0x1_0000_0000]) {
      expect(() =>
        createV1TransactionMessage([instruction()], {
          ...options,
          computeUnitLimit: 100_000,
          loadedAccountsDataSizeLimit,
        }),
      ).toThrow();
    }
  });

  test("rejects conflicting, unsupported, or malformed compute budget instructions", () => {
    const limit = ComputeBudgetProgram.setComputeUnitLimit({ units: 100_000 });
    const price = ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1_000 });
    expect(() =>
      createV1TransactionMessage([limit, instruction()], { ...options, computeUnitLimit: 100_000 }),
    ).toThrow();
    expect(() =>
      createV1TransactionMessage([price, instruction()], {
        ...options,
        computeUnitLimit: 100_000,
        priorityFeeLamports: 1n,
      }),
    ).toThrow();
    expect(() =>
      createV1TransactionMessage([ComputeBudgetProgram.requestHeapFrame({ bytes: 32_768 }), instruction()], {
        ...options,
        computeUnitLimit: 100_000,
      }),
    ).toThrow();
    expect(() =>
      createV1TransactionMessage(
        [{ ...limit, data: Buffer.concat([limit.data, Buffer.from([0])]) }, instruction()],
        options,
      ),
    ).toThrow();
    expect(() =>
      createV1TransactionMessage(
        [{ ...limit, keys: [{ pubkey: payer, isSigner: false, isWritable: false }] }, instruction()],
        options,
      ),
    ).toThrow();
  });

  test("rejects priority fees outside the u64 range", () => {
    expect(() =>
      createV1TransactionMessage([instruction()], {
        ...options,
        computeUnitLimit: 100_000,
        priorityFeeLamports: -1n,
      }),
    ).toThrow();
    expect(() =>
      createV1TransactionMessage([instruction()], {
        ...options,
        computeUnitLimit: 100_000,
        priorityFeeLamports: 0x1_0000_0000_0000_0000n,
      }),
    ).toThrow();
  });

  test("enforces the compiled V1 message size limit", () => {
    const accounts = Array.from({ length: 140 }, (_, index) => ({
      pubkey: publicKey(index + 10),
      isSigner: false,
      isWritable: false,
    }));
    const large = new TransactionInstruction({ programId: program, keys: accounts, data: Buffer.alloc(500) });
    expect(() => createV1TransactionMessage([large], { ...options, computeUnitLimit: 100_000 })).toThrow();
  });
});
