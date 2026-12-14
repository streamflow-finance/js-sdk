import {
  type BlockhashWithExpiryBlockHeight,
  type Commitment,
  Connection,
  type Context,
  type Keypair,
  type PublicKey,
  type TransactionInstruction,
  type TransactionSignature,
  type VersionedTransaction,
} from "@solana/web3.js";
import type { SignerWalletAdapter } from "@solana/wallet-adapter-base";
import { type ComputeLimitEstimate, type ComputePriceEstimate, ICluster, pk } from "@streamflow/common";
import type PQueue from "p-queue";

import { SolanaStreamClient } from "../StreamClient.js";
import type {
  ICreateMultipleAlignedStreamData,
  ICreateMultipleLinearStreamData,
  ICreateStreamData,
  ITopUpData,
  ITransferData,
  IUpdateData,
  IWithdrawData,
} from "../types.js";

type EnvBase = {
  programId: PublicKey;
  commitment?: Commitment;
  client?: SolanaStreamClient;
};

type EnvWithConnection = EnvBase & { connection: Connection; cluster: ICluster };

type EnvWithRpcUrl = EnvBase & { rpcUrl: string; cluster?: ICluster };

/** Solana program, commitment, and either a connection with cluster or an RPC URL. */
export type Env = EnvWithConnection | EnvWithRpcUrl;

/** Environment for execute calls, with optional rate limiting, throttling, and preflight skipping. */
export type ExecutionEnv = Env & {
  queue?: PQueue;
  sendRate?: number;
  throttler?: PQueue;
  skipPreflight?: boolean;
};

/** Instructions for one operation, plus any signers and metadata address the caller must use. */
export interface InstructionResult {
  instructions: TransactionInstruction[];
  signers?: Keypair[];
  metadataPubKey?: PublicKey;
}

/** Create result that also returns the metadata keypair when the caller did not supply one. */
export interface CreateInstructionResult extends InstructionResult {
  metadata?: Keypair;
}

/** One recipient's create instructions with the metadata keypair and address they use. */
export interface BatchCreationItem {
  instructions: TransactionInstruction[];
  signers?: Keypair[];
  recipient: string;
  metadataPubKey: PublicKey;
}

/** Shared setup instructions plus one creation item per recipient. */
export interface BatchInstructionResult {
  setupInstructions: TransactionInstruction[];
  creationBatches: BatchCreationItem[];
}

/** Fee payer plus optional compute limit and price; the limit accepts "autoSimulate". */
export interface BuildTransactionOptions {
  feePayer?: PublicKey;
  computeLimit?: number | ComputeLimitEstimate | "autoSimulate";
  computePrice?: number | ComputePriceEstimate;
}

/** Set isNative to create or fund the stream with wrapped SOL. */
export interface NativeOptions {
  isNative?: boolean;
}

/** Unsigned transaction with the blockhash and context needed to sign and send it. */
export interface BuiltTransaction {
  transaction: VersionedTransaction;
  blockhashWithExpiryBlockHeight: BlockhashWithExpiryBlockHeight;
  context: Context;
}

/** Signatures of sent transactions and the errors of those that failed. */
export interface BatchExecuteResult {
  signatures: TransactionSignature[];
  errors: Error[];
}

/** Any signer the API accepts: a Keypair, a wallet adapter, or an object with a publicKey. */
export type Invoker = Keypair | SignerWalletAdapter | { publicKey: PublicKey };

/** Creates one stream and returns its instructions. */
export type CreateFn = (
  params: ICreateStreamData,
  invoker: Invoker,
  env: Env & NativeOptions,
) => Promise<CreateInstructionResult>;

/** Withdraws from a stream and returns its instructions. */
export type WithdrawFn = (params: IWithdrawData, invoker: Invoker, env: Env) => Promise<InstructionResult>;

/** Adds funds to a stream and returns its instructions. */
export type TopupFn = (params: ITopUpData, invoker: Invoker, env: Env & NativeOptions) => Promise<InstructionResult>;

/** Cancels a stream and returns its instructions. */
export type CancelFn = (params: { id: string }, invoker: Invoker, env: Env) => Promise<InstructionResult>;

/** Transfers a stream to a new recipient and returns its instructions. */
export type TransferFn = (params: ITransferData, invoker: Invoker, env: Env) => Promise<InstructionResult>;

/** Updates stream settings and returns its instructions. */
export type UpdateFn = (params: IUpdateData, invoker: Invoker, env: Env) => Promise<InstructionResult>;

/** Creates several streams and returns shared setup plus per-recipient batches. */
export type CreateBatchFn = (
  params: ICreateMultipleLinearStreamData | ICreateMultipleAlignedStreamData,
  invoker: Invoker,
  env: Env & NativeOptions,
) => Promise<BatchInstructionResult>;

/** Adds compute budget instructions and builds an unsigned transaction. */
export type BuildTransactionFn = (
  instructions: TransactionInstruction[],
  options: BuildTransactionOptions,
  env: Env,
) => Promise<BuiltTransaction>;

/** Signs a transaction with each supplied keypair or wallet adapter. */
export type SignFn = (
  transaction: VersionedTransaction,
  signers: (SignerWalletAdapter | Keypair | { publicKey: PublicKey })[],
) => Promise<VersionedTransaction>;

/** Sends one built transaction and returns its signature. */
export type ExecuteFn = (builtTx: BuiltTransaction, env: ExecutionEnv) => Promise<TransactionSignature>;

/** Sends built transactions in parallel; all must share one blockhash. */
export type ExecuteBatchFn = (builtTransactions: BuiltTransaction[], env: ExecutionEnv) => Promise<BatchExecuteResult>;

/** Sends built transactions one at a time and collects signatures and errors. */
export type ExecuteBatchSequentialFn = (
  builtTransactions: BuiltTransaction[],
  env: ExecutionEnv,
) => Promise<BatchExecuteResult>;

/** Converts a string publicKey to a PublicKey and leaves other invokers unchanged. */
export function normalizeInvoker(invoker: Invoker): Invoker {
  if (typeof invoker.publicKey === "string") {
    return { ...invoker, publicKey: pk(invoker.publicKey) };
  }
  return invoker;
}

/** Returns env.connection when present, otherwise creates a Connection from env.rpcUrl. */
export function resolveConnection(env: Env): Connection {
  if ("connection" in env) {
    return env.connection;
  }
  return new Connection(env.rpcUrl, {
    commitment: env.commitment,
  });
}

/** Returns env.client when present, otherwise creates a SolanaStreamClient from the connection or RPC URL. */
export function createClientFromEnv(env: Env): SolanaStreamClient {
  if (env.client) return env.client;

  if ("connection" in env) {
    return new SolanaStreamClient({
      connection: env.connection,
      cluster: env.cluster,
      commitment: env.commitment,
      programId: env.programId.toBase58(),
    });
  }

  return new SolanaStreamClient(env.rpcUrl, env.cluster ?? ICluster.Mainnet, env.commitment, env.programId.toBase58());
}
