import BN from "bn.js";
import { type AmountLike } from "@streamflow/common";

import { DEFAULT_AIRDROP_API_URL, type AirdropApiEnv } from "./types.js";

/** One tree leaf: the recipient wallet, the unlocked and locked amounts in raw units, and an optional category. */
export interface IAirdropTreeRecipient {
  pubkey: string;
  amountUnlocked: AmountLike;
  amountLocked: AmountLike;
  category?: string;
}

/** Tree request: the recipients, the airdrop `name`, the `mint`, and the API key. */
export interface ICreateAirdropTreeParams {
  recipients: IAirdropTreeRecipient[];
  name: string;
  mint: string;
  apiKey: string;
}

/**
 * Tree response: the merkle root, `maxNumNodes`, `maxTotalClaim`, and the distributor `address`, `mint`, and `version`.
 */
export interface ICreateAirdropTreeResult {
  merkleRoot: number[];
  maxNumNodes: BN;
  maxTotalClaim: BN;
  address: string;
  mint: string;
  version: number;
}

interface CreateAirdropTreeResponse {
  merkleRoot: number[];
  maxNumNodes: number | string;
  maxTotalClaim: number | string;
  address: string;
  mint: string;
  version: number;
}

const CSV_COLUMNS = "pubkey,amount_unlocked,amount_locked,category";

/** Returns the recipients as a `text/csv` blob with the `pubkey,amount_unlocked,amount_locked,category` header. */
export function buildRecipientsCsv(recipients: IAirdropTreeRecipient[]): Blob {
  const rows = recipients.map((recipient) =>
    [
      recipient.pubkey,
      recipient.amountUnlocked.toString(),
      recipient.amountLocked.toString(),
      recipient.category ?? "Staker",
    ].join(","),
  );

  return new Blob([[CSV_COLUMNS, ...rows].join("\n")], { type: "text/csv" });
}

/**
 * Posts the recipients to `/v2/api/airdrops/` and returns the tree and distributor data. Throws when the response is
 * not ok.
 */
export async function createAirdropTree(
  params: ICreateAirdropTreeParams,
  env: AirdropApiEnv = {},
): Promise<ICreateAirdropTreeResult> {
  const url = `${env.apiUrl ?? DEFAULT_AIRDROP_API_URL}/v2/api/airdrops/`;
  const body = new FormData();
  body.append("file", buildRecipientsCsv(params.recipients), "recipients.csv");
  body.append("name", params.name);
  body.append("mint", params.mint);

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "x-api-key": params.apiKey,
    },
    body,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Airdrop tree API error: ${res.status} ${res.statusText}${text ? ` - ${text}` : ""}`);
  }

  const response = (await res.json()) as CreateAirdropTreeResponse;

  return {
    merkleRoot: response.merkleRoot,
    maxNumNodes: new BN(response.maxNumNodes),
    maxTotalClaim: new BN(response.maxTotalClaim),
    address: response.address,
    mint: response.mint,
    version: response.version,
  };
}
