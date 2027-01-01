import {
  createAssociatedTokenAccountInstruction,
  getAssociatedTokenAddress,
  unpackMint,
  type Mint,
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
} from "@solana/spl-token";
import type { SignerWalletAdapter } from "@solana/wallet-adapter-base";
import bs58 from "bs58";
import PQueue from "p-queue";
import {
  ComputeBudgetProgram,
  Keypair,
  type PublicKey,
  SendTransactionError,
  type Transaction,
  type TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
  type AccountInfo,
  type BlockhashWithExpiryBlockHeight,
  type Commitment,
  type Connection,
  type Context,
  type RpcResponseAndContext,
  type SignatureStatus,
  type SimulatedTransactionResponse,
  type AddressLookupTableAccount,
} from "@solana/web3.js";
import { Program } from "@coral-xyz/anchor";

import {
  type Account,
  type AtaParams,
  type ConfirmationParams,
  type Invoker,
  type ITransactionExt,
  type ThrottleParams,
  type TransactionExecutionParams,
  TransactionFailedError,
} from "./types.js";
import { sleep } from "../lib/utils.js";
import { invariant } from "../lib/assertions.js";
import { pk } from "./lib/public-key.js";
import type { PartnerOracle } from "./descriptor/partner_oracle.js";
import PartnerOracleIDL from "./descriptor/idl/partner_oracle.json";

const SIMULATE_TRIES = 3;

export const buildSendThrottler = (sendRate: number, sendInterval = 1000): PQueue => {
  return new PQueue({ concurrency: sendRate, intervalCap: 1, interval: sendInterval });
};

/**
 * Wrapper function for Solana web3 getProgramAccounts with slightly better call interface
 * @param {Connection} connection - Solana web3 connection object.
 * @param {PublicKey} wallet - PublicKey to compare against.
 * @param {number} offset - Offset of bits of the PublicKey in the account binary.
 * @param {PublicKey} programId - Solana program ID.
 * @return {Promise<Account[]>} - Array of resulting accounts.
 */
export async function getProgramAccounts(
  connection: Connection,
  wallet: PublicKey,
  offset: number,
  programId: PublicKey,
): Promise<Account[]> {
  const programAccounts = await connection?.getProgramAccounts(programId, {
    filters: [
      {
        memcmp: {
          offset,
          bytes: wallet.toBase58(),
        },
      },
    ],
  });

  return [...programAccounts];
}

/**
 * Utility function to check if the transaction initiator is a Wallet object
 * @param {Keypair | SignerWalletAdapter} walletOrKeypair - Wallet or Keypair in question
 * @return {boolean} - Returns true if parameter is a Wallet.
 */
export function isSignerWallet(walletOrKeypair: Keypair | SignerWalletAdapter): walletOrKeypair is SignerWalletAdapter {
  return (<SignerWalletAdapter>walletOrKeypair).signTransaction !== undefined;
}

/**
 * Utility function to check if the transaction initiator a Keypair object, tries to mitigate version mismatch issues
 * @param walletOrKeypair {Keypair | SignerWalletAdapter} walletOrKeypair - Wallet or Keypair in question
 * @returns {boolean} - Returns true if parameter is a Keypair.
 */
export function isSignerKeypair(walletOrKeypair: Keypair | SignerWalletAdapter): walletOrKeypair is Keypair {
  return (
    walletOrKeypair instanceof Keypair ||
    walletOrKeypair.constructor === Keypair ||
    walletOrKeypair.constructor.name === Keypair.prototype.constructor.name
  );
}

/**
 * Utility function to check whether given transaction is Versioned
 * @param tx {Transaction | VersionedTransaction} - Transaction to check
 * @returns {boolean} - Returns true if transaction is Versioned.
 */
export function isTransactionVersioned(tx: Transaction | VersionedTransaction): tx is VersionedTransaction {
  return "message" in tx;
}

/**
 * Creates a Transaction with given instructions and optionally signs it.
 * @param connection - Solana client connection
 * @param ixs - Instructions to add to the Transaction
 * @param payer - PublicKey of payer
 * @param commitment - optional Commitment that will be used to fetch latest blockhash
 * @param partialSigners - optional signers that will be used to partially sign a Transaction
 * @param lookupTables - lookup table accounts to use in the transaction
 * @returns Transaction and Blockhash
 */
export async function prepareTransaction(
  connection: Connection,
  ixs: TransactionInstruction[],
  payer: PublicKey | undefined | null,
  commitment?: Commitment,
  partialSigners?: (Keypair | undefined)[],
  lookupTables?: AddressLookupTableAccount[],
): Promise<{
  tx: VersionedTransaction;
  hash: BlockhashWithExpiryBlockHeight;
  context: Context;
}> {
  if (!payer) {
    throw new Error("Payer public key is not provided!");
  }

  const { value: hash, context } = await connection.getLatestBlockhashAndContext(commitment);

  return {
    tx: createVersionedTransaction(ixs, payer, hash.blockhash, partialSigners, lookupTables),
    hash,
    context,
  };
}

export function createVersionedTransaction(
  ixs: TransactionInstruction[],
  payer: PublicKey | undefined | null,
  recentBlockhash: BlockhashWithExpiryBlockHeight["blockhash"],
  partialSigners?: (Keypair | undefined)[],
  lookupTables?: AddressLookupTableAccount[],
): VersionedTransaction {
  invariant(payer, "Payer public key is not provided!");
  const messageV0 = new TransactionMessage({
    payerKey: payer,
    recentBlockhash,
    instructions: ixs,
  }).compileToV0Message(lookupTables);
  const tx = new VersionedTransaction(messageV0);
  const signers = partialSigners?.filter((item): item is Keypair => !!item) ?? undefined;
  if (signers) {
    tx.sign(signers);
  }

  return tx;
}

/**
 * Throws when `publicKey` is missing or not a valid public key.
 * Callers that pass the signer itself on narrow it with `assertHasPublicKey` instead.
 */
export function normalizeInvoker(invoker: Invoker): { publicKey: PublicKey } {
  const { publicKey } = invoker;
  invariant(publicKey, "Invoker's PublicKey is not available, check passed wallet adapter!");
  return { publicKey: pk(publicKey) };
}

export async function signTransaction<T extends Transaction | VersionedTransaction>(
  invoker: Keypair | SignerWalletAdapter,
  tx: T,
): Promise<T> {
  let signedTx: T;
  if (isSignerWallet(invoker)) {
    signedTx = await invoker.signTransaction(tx);
  } else {
    if (isTransactionVersioned(tx)) {
      tx.sign([invoker]);
    } else {
      tx.partialSign(invoker);
    }
    signedTx = tx;
  }
  return signedTx;
}

/**
 * Signs, sends and confirms Transaction
 * @param connection - Solana client connection
 * @param invoker - Keypair used as signer
 * @param tx - Transaction instance
 * @param confirmationParams - Confirmation Params that will be used for execution
 * @param transactionExecutionParams - rate or throttler instance to throttle TX sending - to not spam the blockchain too much and solana execution params (eg. skipSimulation)
 * @returns Transaction signature
 */
export async function signAndExecuteTransaction(
  connection: Connection,
  invoker: Keypair | SignerWalletAdapter,
  tx: Transaction | VersionedTransaction,
  confirmationParams: ConfirmationParams,
  transactionExecutionParams: TransactionExecutionParams,
): Promise<string> {
  const signedTx = await signTransaction(invoker, tx);

  return executeTransaction(connection, signedTx, confirmationParams, transactionExecutionParams);
}

/**
 * Sends and confirms Transaction
 * Uses custom confirmation logic that:
 * - simulates tx before sending separately
 * - sends transaction without preFlight checks but with some valuable flags https://twitter.com/jordaaash/status/1774892862049800524?s=46&t=bhZ10V0r7IX5Lk5kKzxfGw
 * - rebroadcasts a tx every 500 ms
 * - after broadcasting check whether tx has executed once
 * - catch errors for every actionable item, throw only the ones that signal that tx has failed
 * - otherwise there is a chance of marking a landed tx as failed if it was broadcasted at least once
 * Throws when the transaction has no signature. `executeMultipleTransactions` returns settled results, so `executeBatch` reports signatures in `signatures` and failures in `errors`, with no per-transaction index.
 * @param connection - Solana client connection
 * @param tx - Transaction instance
 * @param confirmationParams - Confirmation Params that will be used for execution
 * @param transactionExecutionParams - rate or throttler instance to throttle TX sending - to not spam the blockchain too much and solana execution params (eg. skipSimulation)
 * @returns Transaction signature
 */
export async function executeTransaction(
  connection: Connection,
  tx: Transaction | VersionedTransaction,
  confirmationParams: ConfirmationParams,
  transactionExecutionParams: TransactionExecutionParams,
): Promise<string> {
  if (tx.signatures.length === 0) {
    throw Error("Error with transaction parameters.");
  }
  if (!transactionExecutionParams.skipSimulation) {
    await simulateTransaction(connection, tx);
  }
  return sendAndConfirmTransaction(connection, tx, confirmationParams, transactionExecutionParams);
}

/**
 * Launches a PromisePool with all transaction being executed at the same time, allows to throttle all TXs through one Queue
 * @param connection - Solana client connection
 * @param txs - Transactions
 * @param confirmationParams - Confirmation Params that will be used for execution
 * @param params - execution params: sendRate, sendThrottler, skipSimulation
 * @returns Raw Promise Results - should be handled by the consumer and unwrapped accordingly
 */
export async function executeMultipleTransactions(
  connection: Connection,
  txs: (Transaction | VersionedTransaction)[],
  confirmationParams: ConfirmationParams,
  { sendRate = 1, sendThrottler, skipSimulation, ...throttlingParams }: TransactionExecutionParams,
): Promise<PromiseSettledResult<string>[]> {
  if (!sendThrottler) {
    sendThrottler = buildSendThrottler(sendRate);
  }
  return Promise.allSettled(
    txs.map((tx) =>
      executeTransaction(connection, tx, confirmationParams, {
        ...throttlingParams,
        sendRate: sendRate,
        sendThrottler: sendThrottler,
        skipSimulation,
      }),
    ),
  );
}

/**
 * Sends and confirm transaction in a loop, constantly re-broadcsting the tx until Blockheight expires.
 * - we add additional 30 bocks to account for validators in an PRC pool divergence
 * @param connection - Solana client connection
 * @param tx - Transaction instance
 * @param confirmationParams - Confirmation Params that will be used for execution
 * @param confirmationParams.hash - blockhash information, the same hash should be used in the Transaction
 * @param confirmationParams.context - context at which blockhash has been retrieve
 * @param confirmationParams.commitment - optional commitment that will be used for simulation and confirmation
 * @param throttleParams - rate or throttler instance to throttle TX sending - to not spam the blockchain too much
 * @param throttleParams.sendRate - rate
 * @param throttleParams.sendThrottler -  throttler instance
 */
export async function sendAndConfirmTransaction(
  connection: Connection,
  tx: Transaction | VersionedTransaction,
  { hash, context, commitment }: ConfirmationParams,
  { sendRate = 1, sendThrottler, waitBeforeConfirming }: ThrottleParams,
): Promise<string> {
  const isVersioned = isTransactionVersioned(tx);

  let signature: string;
  if (isVersioned) {
    signature = bs58.encode(tx.signatures[0]!);
  } else {
    signature = bs58.encode(tx.signature!);
  }

  if (!sendThrottler) {
    sendThrottler = buildSendThrottler(sendRate);
  }

  let blockheight = await connection.getBlockHeight(commitment);
  let transactionSent = false;
  const rawTransaction = tx.serialize();
  while (blockheight < hash.lastValidBlockHeight + 15) {
    try {
      if (blockheight < hash.lastValidBlockHeight || !transactionSent) {
        await sendThrottler.add(async () =>
          connection.sendRawTransaction(rawTransaction, {
            maxRetries: 0,
            minContextSlot: context.slot,
            preflightCommitment: commitment,
            skipPreflight: true,
          }),
        );
        transactionSent = true;
      }
    } catch (e) {
      if (
        transactionSent ||
        (e instanceof SendTransactionError && e.message.includes("Minimum context slot has not been reached"))
      ) {
        await sleep(500);
        continue;
      }
      throw e;
    }
    // Wait at least 5 slots (~400ms before confirming)
    await sleep(waitBeforeConfirming ?? 2000);
    try {
      const value = await confirmAndEnsureTransaction(connection, signature);
      if (value) {
        return signature;
      }
    } catch (e) {
      if (e instanceof TransactionFailedError) {
        throw e;
      }
      await sleep(500);
    }
    try {
      blockheight = await connection.getBlockHeight(commitment);
    } catch (_e) {
      await sleep(500);
    }
  }
  throw new Error(`Transaction ${signature} expired.`);
}

export async function simulateTransaction(
  connection: Connection,
  tx: Transaction | VersionedTransaction,
): Promise<RpcResponseAndContext<SimulatedTransactionResponse>> {
  let res: RpcResponseAndContext<SimulatedTransactionResponse>;
  for (let i = 0; i < SIMULATE_TRIES; i++) {
    if (isTransactionVersioned(tx)) {
      res = await connection.simulateTransaction(tx);
    } else {
      res = await connection.simulateTransaction(tx);
    }
    if (res.value.err) {
      const errMessage = JSON.stringify(res.value.err);
      if (!errMessage.includes("BlockhashNotFound") || i === SIMULATE_TRIES - 1) {
        throw new SendTransactionError({
          action: "simulate",
          signature: "",
          transactionMessage: `failed to simulate transaction: ${
            typeof res.value.err === "string" ? res.value.err : errMessage
          }`,
          logs: res.value.logs ?? undefined,
        });
      }
      continue;
    }
    return res;
  }

  throw new SendTransactionError({
    action: "simulate",
    signature: "",
    transactionMessage: "failed to simulate transaction",
  });
}

/**
 * Confirms and validates transaction success once
 * @param connection - Solana client connection
 * @param signature - Transaction signature
 * @param ignoreError - return status even if tx failed
 * @returns Transaction Status
 */
export async function confirmAndEnsureTransaction(
  connection: Connection,
  signature: string,
  ignoreError?: boolean,
): Promise<SignatureStatus | null> {
  const response = await connection.getSignatureStatuses([signature]);
  if (!response || response.value.length === 0 || response.value[0] === null) {
    return null;
  }
  const value = response.value[0];
  if (!value) {
    return null;
  }
  if (!ignoreError && value.err) {
    // That's how solana-web3js does it, `err` here is an object that won't really be handled
    throw new TransactionFailedError(`Raw transaction ${signature} failed (${JSON.stringify({ err: value.err })})`);
  }
  switch (connection.commitment) {
    case "confirmed":
    case "single":
    case "singleGossip": {
      if (value.confirmationStatus === "processed") {
        return null;
      }
      break;
    }
    case "finalized":
    case "max":
    case "root": {
      if (value.confirmationStatus === "processed" || value.confirmationStatus === "confirmed") {
        return null;
      }
      break;
    }
    // exhaust enums to ensure full coverage
    case "processed":
    case "recent":
  }
  return value;
}

/**
 * Shorthand call signature for getAssociatedTokenAddress, with allowance for address to be offCurve
 * @param {PublicKey} mint - SPL token Mint address.
 * @param {PublicKey} owner - Owner of the Associated Token Address
 * @param {PublicKey} programId - Program ID of the mint
 * @return {Promise<PublicKey>} - Associated Token Address
 */
export function ata(mint: PublicKey, owner: PublicKey, programId?: PublicKey): Promise<PublicKey> {
  return getAssociatedTokenAddress(mint, owner, true, programId);
}

/**
 * Function that checks whether ATA exists for each provided owner
 * @param connection - Solana client connection
 * @param paramsBatch - Array of Params for each ATA account: {mint, owner}
 * @returns Array of boolean where each member corresponds to an owner
 */
export async function ataBatchExist(connection: Connection, paramsBatch: AtaParams[]): Promise<boolean[]> {
  const tokenAccounts = await Promise.all(
    paramsBatch.map(async ({ mint, owner, programId }) => {
      return ata(mint, owner, programId);
    }),
  );
  const response = await connection.getMultipleAccountsInfo(tokenAccounts);
  return response.map((accInfo) => !!accInfo);
}

export async function enrichAtaParams(connection: Connection, paramsBatch: AtaParams[]): Promise<AtaParams[]> {
  const programIdByMint: { [key: string]: PublicKey } = {};
  return Promise.all(
    paramsBatch.map(async (params) => {
      if (params.programId) {
        return params;
      }
      const mintStr = params.mint.toString();
      if (!(mintStr in programIdByMint)) {
        const { tokenProgramId } = await getMintAndProgram(connection, params.mint);
        programIdByMint[mintStr] = tokenProgramId;
      }
      params.programId = programIdByMint[mintStr];
      return params;
    }),
  );
}

/**
 * Generates a Transaction to create ATA for an array of owners
 * @param connection - Solana client connection
 * @param payer - Transaction invoker, should be a signer
 * @param paramsBatch - Array of Params for an each ATA account: {mint, owner}
 * @param commitment - optional commitment that will be used to fetch Blockhash
 * @returns Unsigned Transaction with create ATA instructions
 */
export async function generateCreateAtaBatchTx(
  connection: Connection,
  payer: PublicKey,
  paramsBatch: AtaParams[],
  commitment?: Commitment,
): Promise<{
  tx: VersionedTransaction;
  hash: BlockhashWithExpiryBlockHeight;
  context: Context;
}> {
  paramsBatch = await enrichAtaParams(connection, paramsBatch);
  const ixs: TransactionInstruction[] = await Promise.all(
    paramsBatch.map(async ({ mint, owner, programId }) => {
      return createAssociatedTokenAccountInstruction(payer, await ata(mint, owner, programId), owner, mint, programId);
    }),
  );
  const { value: hash, context } = await connection.getLatestBlockhashAndContext({ commitment });
  return { tx: createVersionedTransaction(ixs, payer, hash.blockhash), hash, context };
}

/**
 * Creates ATA for an array of owners
 * @param connection - Solana client connection
 * @param invoker - Transaction invoker and payer
 * @param paramsBatch - Array of Params for an each ATA account: {mint, owner}
 * @param commitment - optional commitment that will be used to fetch Blockhash
 * @param rate - throttle rate for tx sending
 * @returns Transaction signature
 */
export async function createAtaBatch(
  connection: Connection,
  invoker: Keypair | SignerWalletAdapter,
  paramsBatch: AtaParams[],
  commitment?: Commitment,
  rate?: number,
): Promise<string> {
  const { tx, hash, context } = await generateCreateAtaBatchTx(
    connection,
    invoker.publicKey!,
    await enrichAtaParams(connection, paramsBatch),
    commitment,
  );
  return signAndExecuteTransaction(connection, invoker, tx, { hash, context, commitment }, { sendRate: rate });
}

/**
 * Utility function that checks whether associated token accounts exist and return instructions to populate them if not
 * @param connection - Solana client connection
 * @param owners - Array of ATA owners
 * @param mint - Mint for which ATA will be checked
 * @param invoker - Transaction invoker and payer
 * @param programId - Program ID of the Mint
 * @param payer - optional payer account, will be used instead of invoker as `source`
 * @returns Array of Transaction Instructions that should be added to a transaction
 */
export async function checkOrCreateAtaBatch(
  connection: Connection,
  owners: PublicKey[],
  mint: PublicKey,
  invoker: Invoker,
  programId?: PublicKey,
  payer?: PublicKey,
): Promise<TransactionInstruction[]> {
  const { publicKey } = normalizeInvoker(invoker);
  const ixs: TransactionInstruction[] = [];
  if (!programId) {
    programId = (await getMintAndProgram(connection, mint)).tokenProgramId;
  }
  // TODO: optimize fetching and maps/arrays
  const atas: PublicKey[] = [];
  for (const owner of owners) {
    atas.push(await ata(mint, owner, programId));
  }
  const response = await connection.getMultipleAccountsInfo(atas);
  for (let i = 0; i < response.length; i++) {
    if (!response[i]) {
      ixs.push(createAssociatedTokenAccountInstruction(payer ?? publicKey, atas[i]!, owners[i]!, mint, programId));
    }
  }
  return ixs;
}

/**
 * Create Base instructions for Solana
 * - sets compute price if `computePrice` is provided. If `computePrice` is a function, it will be ignored (the value must be resolved before calling this function).
 * - sets compute limit if `computeLimit` is provided. If `computeLimit` is a function, it will be ignored (the value must be resolved before calling this function).
 */
export function prepareBaseInstructions(
  connection: Connection,
  { computePrice, computeLimit }: ITransactionExt,
): TransactionInstruction[] {
  const ixs: TransactionInstruction[] = [];

  if (computePrice && typeof computePrice !== "function") {
    ixs.push(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: computePrice }));
  }
  if (computeLimit && typeof computeLimit === "number") {
    ixs.push(ComputeBudgetProgram.setComputeUnitLimit({ units: computeLimit }));
  }

  return ixs;
}

/**
 * Retrieve information about a mint and its program ID, supports all Token Programs.
 *
 * @param connection Connection to use
 * @param address    Mint account
 * @param commitment Desired level of commitment for querying the state
 *
 * @return Mint information
 */
export async function getMintAndProgram(
  connection: Connection,
  address: PublicKey,
  commitment?: Commitment,
): Promise<{ mint: Mint; tokenProgramId: PublicKey }> {
  const accountInfo = await connection.getAccountInfo(address, commitment);
  let programId = accountInfo?.owner;
  if (!programId?.equals(TOKEN_PROGRAM_ID) && !programId?.equals(TOKEN_2022_PROGRAM_ID)) {
    programId = TOKEN_PROGRAM_ID;
  }
  return {
    mint: unpackMint(address, accountInfo, programId),
    tokenProgramId: programId!,
  };
}

/**
 * Split fetching of Multiple Accounts Info into batches of 100
 * as the maximum number of accounts that can be fetched in a single call is 100
 *
 * @param connection Connection to use
 * @param pubKeys Array of public keys to fetch account info for
 * @param commitment Desired level of commitment for querying the state
 *
 * @return Array of AccountInfo objects
 */
export async function getMultipleAccountsInfoBatched(
  connection: Connection,
  pubKeys: PublicKey[],
  commitment?: Commitment,
): Promise<(AccountInfo<Buffer> | null)[]> {
  const batchSize = 99;
  const batches: Promise<(AccountInfo<Buffer> | null)[]>[] = [];

  for (let i = 0; i < pubKeys.length; i += batchSize) {
    const batch = pubKeys.slice(i, i + batchSize);
    batches.push(connection.getMultipleAccountsInfo(batch, commitment));
  }

  const results = await Promise.all(batches);
  return results.flat();
}

/**
 * Build a partner oracle program without a wallet, just to fetch accounts.
 */
export function buildPartnerOracle(connection: Connection): Program<PartnerOracle> {
  return new Program(PartnerOracleIDL, { connection });
}
