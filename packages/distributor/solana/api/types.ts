import { type Commitment, type Connection, type PublicKey, type TransactionInstruction } from "@solana/web3.js";
import type { ICluster } from "@streamflow/common";

import type { IInitOptions } from "../clients/BaseDistributorClient.js";
import { SolanaDistributorClient } from "../clients/index.js";

/** Default base URL of the Streamflow airdrop API. */
export const DEFAULT_AIRDROP_API_URL = "https://api-public.streamflow.finance";

export type { Invoker } from "@streamflow/common";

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

/**
 * Connection and client options for the instruction helpers. Pass `connection` or `rpcUrl`, or pass `client`.
 * The other options are `cluster`, `commitment`, `programId`, `apiUrl`, and `apiKey`.
 */
export type Env = EnvWithConnection | EnvWithRpcUrl;

/** Options for the tree API call. `apiUrl` defaults to `DEFAULT_AIRDROP_API_URL`. */
export interface AirdropApiEnv {
  apiUrl?: string;
}

/** Instructions to sign and send. The helpers never send a transaction. */
export interface InstructionResult {
  instructions: TransactionInstruction[];
}

/**
 * Returns `env.client` when given, otherwise creates a `SolanaDistributorClient` from `connection` or `rpcUrl` and the
 * other options.
 */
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
