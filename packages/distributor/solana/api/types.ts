import { type Commitment, type Connection, type PublicKey, type TransactionInstruction } from "@solana/web3.js";
import type { ICluster } from "@streamflow/common";

import type { IInitOptions } from "../clients/BaseDistributorClient.js";
import { SolanaDistributorClient } from "../clients/index.js";

export const DEFAULT_AIRDROP_API_URL = "https://api-public.streamflow.finance";

export type { Invoker } from "@streamflow/common";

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
