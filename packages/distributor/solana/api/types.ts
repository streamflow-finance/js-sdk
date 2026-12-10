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

export type Invoker = Keypair | SignerWalletAdapter | { publicKey: PublicKey | string };

type EnvBase = {
  programId?: PublicKey | string;
  commitment?: Commitment;
  cluster?: ICluster;
  apiUrl?: string;
  apiKey?: string;
  client?: SolanaDistributorClient;
};

type EnvWithConnection = EnvBase & { connection: Connection };

type EnvWithRpcUrl = EnvBase & { rpcUrl: string };

export type Env = EnvWithConnection | EnvWithRpcUrl;

export interface AirdropApiEnv {
  apiUrl?: string;
}

export interface InstructionResult {
  instructions: TransactionInstruction[];
}

export function normalizeInvoker(invoker: Invoker): Invoker {
  if (typeof invoker.publicKey === "string") {
    return { ...invoker, publicKey: pk(invoker.publicKey) };
  }
  return invoker;
}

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
