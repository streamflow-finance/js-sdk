import { describe, expect, it, vi } from "vitest";

import { createClient } from "../../../solana/api-public/client.js";

const okFetch = () =>
  vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({}),
  } as unknown as Response);

const requestedUrl = (fetchFn: ReturnType<typeof okFetch>): string => fetchFn.mock.calls[0]?.[0] as string;

describe("createClient()", () => {
  it("uses the devnet API URL by default", async () => {
    const fetchFn = okFetch();
    await createClient({ fetchFn }).getContract("abc");
    expect(requestedUrl(fetchFn)).toBe("https://staging-api-public.streamflow.finance/v2/api/contracts/tabularium/abc");
  });

  it("uses the mainnet API URL for the mainnet cluster", async () => {
    const fetchFn = okFetch();
    await createClient({ cluster: "mainnet", fetchFn }).getContract("abc");
    expect(requestedUrl(fetchFn)).toBe("https://api-public.streamflow.finance/v2/api/contracts/tabularium/abc");
  });

  it("uses a custom apiUrl over the cluster default", async () => {
    const fetchFn = okFetch();
    await createClient({ apiUrl: "https://example.test", cluster: "mainnet", fetchFn }).getContract("abc");
    expect(requestedUrl(fetchFn)).toBe("https://example.test/v2/api/contracts/tabularium/abc");
  });

  it("uses a custom apiUrl without a cluster", async () => {
    const fetchFn = okFetch();
    await createClient({ apiUrl: "https://example.test", fetchFn }).getContracts({ sender: "S" });
    expect(requestedUrl(fetchFn)).toBe("https://example.test/v2/api/contracts/tabularium/?sender=S");
  });
});
