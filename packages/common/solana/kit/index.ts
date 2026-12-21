import {
  AccountRole,
  address,
  appendTransactionMessageInstructions,
  assertIsTransactionMessageWithinSizeLimit,
  createTransactionMessage,
  pipe,
  setTransactionMessageConfig,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Address,
  type BlockhashLifetimeConstraint,
  type TransactionMessage,
  type TransactionMessageWithBlockhashLifetime,
  type TransactionMessageWithFeePayer,
  type TransactionMessageWithinSizeLimit,
  type V1TransactionConfig,
} from "@solana/kit";
import { ComputeBudgetInstruction, ComputeBudgetProgram, type TransactionInstruction } from "@solana/web3.js";

type TransactionConfig = Required<Pick<V1TransactionConfig, "computeUnitLimit" | "loadedAccountsDataSizeLimit">> &
  Pick<V1TransactionConfig, "priorityFeeLamports">;

type V1Message = Extract<TransactionMessage, { version: 1 }>;
type V1Instruction = V1Message["instructions"][number];

export interface V1MessageOptions {
  feePayer: Address;
  lifetime: BlockhashLifetimeConstraint;
  loadedAccountsDataSizeLimit: number;
  /** Required unless the prepared instructions already set a limit. */
  computeUnitLimit?: number;
  /** Total lamports. Omit when the instructions already contain a per-unit price. */
  priorityFeeLamports?: bigint;
}

function toKitInstruction(ix: TransactionInstruction): V1Instruction {
  return {
    programAddress: address(ix.programId.toBase58()),
    accounts: ix.keys.map(({ pubkey, isSigner, isWritable }) => ({
      address: address(pubkey.toBase58()),
      role: isSigner
        ? isWritable
          ? AccountRole.WRITABLE_SIGNER
          : AccountRole.READONLY_SIGNER
        : isWritable
          ? AccountRole.WRITABLE
          : AccountRole.READONLY,
    })),
    data: new Uint8Array(ix.data),
  };
}

/**
 * Build an unsigned Kit V1 message from Streamflow's prepared instructions.
 * Transfer can already include a compute limit. Move budget settings into
 * the header and reject conflicts instead of silently overriding a fee.
 */
export function createV1TransactionMessage(
  instructions: readonly TransactionInstruction[],
  options: V1MessageOptions,
): V1Message &
  TransactionMessageWithFeePayer &
  TransactionMessageWithBlockhashLifetime &
  TransactionMessageWithinSizeLimit {
  const { feePayer, lifetime, loadedAccountsDataSizeLimit } = options;
  let { computeUnitLimit, priorityFeeLamports } = options;
  let price: bigint | undefined;
  const programInstructions: V1Instruction[] = [];

  for (const ix of instructions) {
    if (!ix.programId.equals(ComputeBudgetProgram.programId)) {
      programInstructions.push(toKitInstruction(ix));
      continue;
    }
    if (ix.keys.length !== 0) throw new Error("Unexpected compute budget accounts");
    switch (ComputeBudgetInstruction.decodeInstructionType(ix)) {
      case "SetComputeUnitLimit":
        if (ix.data.length !== 5) throw new Error("Invalid compute unit limit instruction");
        if (computeUnitLimit !== undefined) throw new Error("Duplicate compute unit limit");
        computeUnitLimit = ComputeBudgetInstruction.decodeSetComputeUnitLimit(ix).units;
        break;
      case "SetComputeUnitPrice":
        if (ix.data.length !== 9) throw new Error("Invalid compute unit price instruction");
        if (priorityFeeLamports !== undefined || price !== undefined) throw new Error("Duplicate priority fee");
        price = BigInt(ComputeBudgetInstruction.decodeSetComputeUnitPrice(ix).microLamports);
        break;
      default:
        throw new Error("Unsupported compute budget instruction");
    }
  }

  if (
    !Number.isInteger(loadedAccountsDataSizeLimit) ||
    loadedAccountsDataSizeLimit <= 0 ||
    loadedAccountsDataSizeLimit > 0xffffffff
  ) {
    throw new RangeError("Expected a positive u32 loaded accounts data size limit");
  }
  if (
    computeUnitLimit === undefined ||
    !Number.isInteger(computeUnitLimit) ||
    computeUnitLimit <= 0 ||
    computeUnitLimit > 1_400_000
  ) {
    throw new RangeError("Expected a compute unit limit between 1 and 1400000");
  }
  const config: TransactionConfig = { computeUnitLimit, loadedAccountsDataSizeLimit };
  if (price !== undefined) {
    // Preserve the legacy fee, rounding fractional lamports up.
    priorityFeeLamports = (price * BigInt(computeUnitLimit) + 999_999n) / 1_000_000n;
  }
  if (priorityFeeLamports !== undefined) {
    if (
      typeof priorityFeeLamports !== "bigint" ||
      priorityFeeLamports < 0n ||
      priorityFeeLamports > 0xffffffffffffffffn
    ) {
      throw new RangeError("Expected a u64 priority fee in lamports");
    }
    config.priorityFeeLamports = priorityFeeLamports;
  }

  const message = pipe(
    createTransactionMessage({ version: 1 }),
    (m) => setTransactionMessageFeePayer(feePayer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(lifetime, m),
    (m) => appendTransactionMessageInstructions(programInstructions, m),
    (m) => setTransactionMessageConfig(config, m),
  );
  assertIsTransactionMessageWithinSizeLimit(message);
  return message;
}
