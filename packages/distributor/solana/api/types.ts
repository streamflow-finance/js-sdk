import {
  type Commitment,
  type Connection,
  type Keypair,
  type PublicKey,
  type TransactionInstruction,
} from "@solana/web3.js";
import { type SignerWalletAdapter } from "@solana/wallet-adapter-base";
import { invariant, type ICluster, pk } from "@streamflow/common";

import type { IInitOptions } from "../clients/BaseDistributorClient.js";
import { SolanaDistributorClient } from "../clients/index.js";

export const DEFAULT_AIRDROP_API_URL = "https://api-public.streamflow.finance";

/** Signer that authorizes the instructions: a keypair, a wallet adapter, or an object with a public key. */
export type Invoker = Keypair | SignerWalletAdapter | { publicKey: PublicKey | string };

type EnvBase = {
  programId?: PublicKey | string;
  commitment?: Commitment;
  cluster?: ICluster;
  apiUrl?: string;
  apiKey?: string;
  fetchImpl?: typeof fetch;
  client?: SolanaDistributorClient;
};

type EnvWithConnection = EnvBase & { connection: Connection };

type EnvWithRpcUrl = EnvBase & { rpcUrl: string };

/** Pass `connection` or `rpcUrl`; a given `client` takes precedence over both. */
export type Env = EnvWithConnection | EnvWithRpcUrl;

export interface AirdropApiEnv {
  /** Defaults to `DEFAULT_AIRDROP_API_URL`. */
  apiUrl?: string;
  /** Defaults to global `fetch`. */
  fetchImpl?: typeof fetch;
}

/** Instructions to sign and send. The helpers never send a transaction. */
export interface InstructionResult {
  instructions: TransactionInstruction[];
}

/** Converts a string `publicKey` on the invoker to a `PublicKey` and returns any other invoker unchanged. */
export function normalizeInvoker(invoker: Invoker): Invoker {
  if (typeof invoker.publicKey === "string") {
    return { ...invoker, publicKey: pk(invoker.publicKey) };
  }
  return invoker;
}

/** Returns the invoker `publicKey` as a `PublicKey`. Throws when the wallet adapter has no public key. */
export function resolveInvokerPublicKey(invoker: Invoker): PublicKey {
  invariant(invoker.publicKey, "Invoker's PublicKey is not available, check passed wallet adapter!");
  return pk(invoker.publicKey);
}

export function createClientFromEnv(env: Env): SolanaDistributorClient {
  if (env.client) {
    return env.client;
  }

  const options: IInitOptions = {
    clusterUrl: "connection" in env ? env.connection.rpcEndpoint : env.rpcUrl,
    cluster: env.cluster,
    commitment: env.commitment,
    programId: typeof env.programId === "string" ? env.programId : env.programId?.toBase58(),
    apiUrl: env.apiUrl ?? DEFAULT_AIRDROP_API_URL,
    apiKey: env.apiKey,
  };

  return new SolanaDistributorClient(options);
}
