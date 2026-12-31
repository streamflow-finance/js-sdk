import { httpError } from "@streamflow/common";

export type AirdropFeeResponse = {
  claimFee: string | number;
  claimFeeDynamic?: {
    minPrice: string;
    maxPrice: string;
    allocationFactor: string;
  };
  isCustom: boolean;
};

export interface AirdropFeeQueryOptionsOverrides {
  staleTimeMs?: number;
  gcTimeMs?: number;
  retry?: number | boolean;
  refetchOnWindowFocus?: boolean;
}

export const fetchAirdropFee = async (
  distributorId: string,
  apiUrl: string,
  apiKey?: string,
  fetchFn: typeof fetch = fetch,
): Promise<AirdropFeeResponse> => {
  const url = `${apiUrl}/v2/api/airdrops/${encodeURIComponent(distributorId)}/fees`;

  const res = await fetchFn(url, {
    method: "GET",
    headers: apiKey ? { "x-api-key": apiKey } : {},
  });

  if (!res.ok) {
    throw await httpError("Airdrop fee API error", res);
  }

  const json = (await res.json()) as AirdropFeeResponse;
  return json;
};
