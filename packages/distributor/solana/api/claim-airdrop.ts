import BN from "bn.js";

import { type IClaimData, type IInteractExt } from "../types.js";
import type { Env, InstructionResult, Invoker } from "./types.js";
import { createClientFromEnv, DEFAULT_AIRDROP_API_URL, normalizeInvoker, resolveInvokerPublicKey } from "./types.js";

/**
 * Claim inputs. Pass `proof` with the amounts, or omit `proof` to fetch all three for `claimantAddress`.
 * `claimantAddress` only selects whose proof is fetched; the claim still uses the invoker as claimant.
 * `claimableAmount` only sizes the legacy SOL claim fee; the program computes the released amount itself.
 */
export type ClaimAirdropParams =
  | {
      distributorAddress: string;
      proof: number[][];
      amountUnlocked: BN | number | string;
      amountLocked: BN | number | string;
      claimableAmount?: BN | number | string;
    }
  | {
      distributorAddress: string;
      claimantAddress?: string;
      proof?: undefined;
      claimableAmount?: BN | number | string;
    };

interface ClaimantResponse {
  distributorAddress: string;
  address: string;
  amountUnlocked: string;
  amountLocked: string;
  proof: number[][];
}

function toBN(value: BN | number | string): BN {
  return BN.isBN(value) ? value : new BN(value);
}

async function fetchClaimant(distributorAddress: string, claimantAddress: string, env: Env): Promise<ClaimantResponse> {
  const baseUrl = env.apiUrl ?? DEFAULT_AIRDROP_API_URL;
  const url = `${baseUrl}/v2/api/airdrops/${encodeURIComponent(distributorAddress)}/claimants/${encodeURIComponent(
    claimantAddress,
  )}`;

  const res = await fetch(url, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
      ...(env.apiKey ? { "x-api-key": env.apiKey } : {}),
    },
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Airdrop claimant API error: ${res.status} ${res.statusText}${text ? ` - ${text}` : ""}`);
  }

  return (await res.json()) as ClaimantResponse;
}

type ClaimAirdropParamsWithProof = ClaimAirdropParams & {
  proof: number[][];
  amountUnlocked: BN | number | string;
  amountLocked: BN | number | string;
};

function hasProof(params: ClaimAirdropParams): params is ClaimAirdropParamsWithProof {
  return params.proof !== undefined;
}

async function buildClaimData(params: ClaimAirdropParams, invoker: Invoker, env: Env): Promise<IClaimData> {
  if (hasProof(params)) {
    const amountUnlocked = toBN(params.amountUnlocked);
    const amountLocked = toBN(params.amountLocked);

    return {
      id: params.distributorAddress,
      proof: params.proof,
      amountUnlocked,
      amountLocked,
      claimableAmount: params.claimableAmount != null ? toBN(params.claimableAmount) : amountUnlocked.add(amountLocked),
    };
  }

  const claimantAddress = params.claimantAddress ?? resolveInvokerPublicKey(invoker).toBase58();
  const claimant = await fetchClaimant(params.distributorAddress, claimantAddress, env);
  const amountUnlocked = new BN(claimant.amountUnlocked);
  const amountLocked = new BN(claimant.amountLocked);

  return {
    id: claimant.distributorAddress,
    proof: claimant.proof,
    amountUnlocked,
    amountLocked,
    claimableAmount: params.claimableAmount != null ? toBN(params.claimableAmount) : amountUnlocked.add(amountLocked),
  };
}

/**
 * Returns the claim instructions for the invoker. Without `proof`, fetches the proof and amounts from the API.
 * Throws when the API has no entry for the claimant; a proof you pass yourself is checked on chain. The thrown error
 * includes the API status and body. Does not send.
 */
export async function claimAirdrop(params: ClaimAirdropParams, invoker: Invoker, env: Env): Promise<InstructionResult> {
  const client = createClientFromEnv(env);
  const normalizedInvoker = normalizeInvoker(invoker);
  const data = await buildClaimData(params, normalizedInvoker, env);

  const ixs = await client.prepareClaimInstructions(data, {
    invoker: normalizedInvoker as IInteractExt["invoker"],
  });

  return { instructions: ixs };
}
