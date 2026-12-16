import { Keypair, PublicKey, type TransactionInstruction } from "@solana/web3.js";
import BN from "bn.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { claimAirdrop } from "../../../solana/api/claim-airdrop.js";
import { clawbackAirdrop } from "../../../solana/api/clawback-airdrop.js";
import { createAirdrop } from "../../../solana/api/create-airdrop.js";
import { createAirdropTree, type IAirdropTreeRecipient } from "../../../solana/api/create-airdrop-tree.js";
import type { Env, Invoker } from "../../../solana/api/types.js";
import type SolanaDistributorClient from "../../../solana/clients/SolanaDistributorClient.js";

const API_URL = "https://api.example.com";
const API_KEY = "test-api-key";
const MINT = Keypair.generate().publicKey.toBase58();

const MERKLE_ROOT = [17, 255, 0, 128];

const TREE_RESPONSE = {
  merkleRoot: MERKLE_ROOT,
  maxNumNodes: 2,
  maxTotalClaim: 1_500_000,
  address: "6Q4hJvB7zFzZ2r1MbdPZz3FjT8oVfXyNQqUuVvWwXxYy",
  mint: MINT,
  version: 1,
};

type MockClient = {
  prepareCreateInstructions: ReturnType<typeof vi.fn>;
  prepareClaimInstructions: ReturnType<typeof vi.fn>;
  prepareClawbackInstructions: ReturnType<typeof vi.fn>;
};

function makeClient(): MockClient {
  return {
    prepareCreateInstructions: vi.fn(),
    prepareClaimInstructions: vi.fn(),
    prepareClawbackInstructions: vi.fn(),
  };
}

function makeEnv(client: MockClient): Env {
  return {
    client: client as unknown as SolanaDistributorClient,
    rpcUrl: "https://api.mainnet-beta.solana.com",
    apiUrl: API_URL,
    apiKey: API_KEY,
  };
}

function makeInstruction(): TransactionInstruction {
  return { programId: PublicKey.unique(), keys: [], data: Buffer.alloc(0) };
}

function jsonResponse(payload: unknown) {
  return {
    ok: true,
    status: 200,
    statusText: "OK",
    json: async () => payload,
    text: async () => "",
  };
}

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("createAirdrop()", () => {
  it("builds the tree from the CSV upload and creates an instant airdrop with its merkle root", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(TREE_RESPONSE));
    const recipients: IAirdropTreeRecipient[] = [
      { pubkey: Keypair.generate().publicKey.toBase58(), amountUnlocked: 0, amountLocked: 1_000_000 },
      {
        pubkey: Keypair.generate().publicKey.toBase58(),
        amountUnlocked: 500,
        amountLocked: 1_500_000,
        category: "Early",
      },
    ];

    const tree = await createAirdropTree(
      { recipients, name: "Airdrop #1", mint: MINT, apiKey: API_KEY },
      { apiUrl: API_URL },
    );

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`${API_URL}/v2/api/airdrops/`);
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["x-api-key"]).toBe(API_KEY);

    const form = init.body as FormData;
    expect(form.get("name")).toBe("Airdrop #1");
    expect(form.get("mint")).toBe(MINT);

    const csv = await (form.get("file") as File).text();
    const [header, ...rows] = csv.split("\n");
    expect(header).toBe("pubkey,amount_unlocked,amount_locked,category");
    expect(rows).toEqual([`${recipients[0]!.pubkey},0,1000000,Staker`, `${recipients[1]!.pubkey},500,1500000,Early`]);

    expect(tree.merkleRoot).toEqual(MERKLE_ROOT);
    expect(tree.address).toBe(TREE_RESPONSE.address);
    expect(tree.maxNumNodes.eqn(TREE_RESPONSE.maxNumNodes)).toBe(true);
    expect(tree.maxTotalClaim.eqn(TREE_RESPONSE.maxTotalClaim)).toBe(true);

    const client = makeClient();
    const distributorPublicKey = PublicKey.unique();
    const instructions = [makeInstruction()];
    client.prepareCreateInstructions.mockResolvedValue({ distributorPublicKey, ixs: instructions });

    const invoker: Invoker = { publicKey: Keypair.generate().publicKey };
    const result = await createAirdrop(
      {
        tree,
        unlockPeriod: 86_400,
        startVestingTs: 1_700_000_000,
        endVestingTs: 1_700_000_000,
        clawbackStartTs: 1_700_086_400,
        claimsClosableByAdmin: true,
        claimsClosableByClaimant: false,
        claimsLimit: 0,
      },
      invoker,
      makeEnv(client),
    );

    expect(client.prepareCreateInstructions).toHaveBeenCalledOnce();
    const [data, extParams] = client.prepareCreateInstructions.mock.calls[0]!;
    expect(data.root).toEqual(tree.merkleRoot);
    expect(data.root).toEqual(MERKLE_ROOT);
    expect(data.mint).toBe(MINT);
    expect(data.unlockPeriod).toBe(1);
    expect(data.startVestingTs).toBe(1_700_000_000);
    expect(data.endVestingTs).toBe(data.startVestingTs);
    expect(data.claimsClosableByAdmin).toBe(true);
    expect(extParams.invoker).toEqual({ publicKey: invoker.publicKey });

    expect(result.instructions).toBe(instructions);
    expect(result.distributorPublicKey).toBe(distributorPublicKey);
  });

  it("passes vested timestamps and unlock period through unchanged", async () => {
    const client = makeClient();
    const instructions = [makeInstruction()];
    client.prepareCreateInstructions.mockResolvedValue({ distributorPublicKey: PublicKey.unique(), ixs: instructions });

    const tree = {
      merkleRoot: [9, 9],
      maxNumNodes: new BN(2),
      maxTotalClaim: new BN(500),
      address: TREE_RESPONSE.address,
      mint: MINT,
      version: 1,
    };

    const result = await createAirdrop(
      {
        tree,
        unlockPeriod: 86_400,
        startVestingTs: 1_700_000_000,
        endVestingTs: 1_700_604_800,
        clawbackStartTs: 1_700_691_200,
        claimsClosableByAdmin: false,
      },
      { publicKey: Keypair.generate().publicKey.toBase58() },
      makeEnv(client),
    );

    const [data] = client.prepareCreateInstructions.mock.calls[0]!;
    expect(data.root).toEqual([9, 9]);
    expect(data.unlockPeriod).toBe(86_400);
    expect(data.startVestingTs).toBe(1_700_000_000);
    expect(data.endVestingTs).toBe(1_700_604_800);
    expect(data.clawbackStartTs).toBe(1_700_691_200);
    expect(data.claimsClosableByAdmin).toBe(false);
    expect(result.instructions).toBe(instructions);
  });
});

describe("claimAirdrop()", () => {
  it("claims with an explicit proof without calling the claimants API", async () => {
    const client = makeClient();
    const instructions = [makeInstruction()];
    client.prepareClaimInstructions.mockResolvedValue(instructions);

    const distributorAddress = PublicKey.unique().toBase58();
    const proof = [
      [1, 2],
      [3, 4],
    ];
    const invoker: Invoker = { publicKey: Keypair.generate().publicKey };

    const result = await claimAirdrop(
      { distributorAddress, proof, amountUnlocked: new BN(1_000), amountLocked: new BN(500) },
      invoker,
      makeEnv(client),
    );

    expect(fetchMock).not.toHaveBeenCalled();
    expect(client.prepareClaimInstructions).toHaveBeenCalledOnce();

    const [data, extParams] = client.prepareClaimInstructions.mock.calls[0]!;
    expect(data.id).toBe(distributorAddress);
    expect(data.proof).toEqual(proof);
    expect(data.amountUnlocked.eqn(1_000)).toBe(true);
    expect(data.amountLocked.eqn(500)).toBe(true);
    expect(data.claimableAmount.eqn(1_500)).toBe(true);
    expect(extParams.invoker).toEqual({ publicKey: invoker.publicKey });

    expect(result.instructions).toBe(instructions);
  });

  it("fetches the claimant proof when none is passed and maps the response into claim data", async () => {
    const client = makeClient();
    const instructions = [makeInstruction()];
    client.prepareClaimInstructions.mockResolvedValue(instructions);

    const distributorAddress = PublicKey.unique().toBase58();
    const claimantPublicKey = Keypair.generate().publicKey;
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        distributorAddress,
        address: claimantPublicKey.toBase58(),
        amountUnlocked: "10000000000000000001",
        amountLocked: "5",
        proof: [[7, 8]],
      }),
    );

    await claimAirdrop({ distributorAddress }, { publicKey: claimantPublicKey }, makeEnv(client));

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`${API_URL}/v2/api/airdrops/${distributorAddress}/claimants/${claimantPublicKey.toBase58()}`);
    expect(init.method).toBe("GET");
    expect((init.headers as Record<string, string>)["x-api-key"]).toBe(API_KEY);

    const [data] = client.prepareClaimInstructions.mock.calls[0]!;
    expect(data.id).toBe(distributorAddress);
    expect(data.proof).toEqual([[7, 8]]);
    expect(data.amountUnlocked.eq(new BN("10000000000000000001"))).toBe(true);
    expect(data.amountLocked.eq(new BN(5))).toBe(true);
    expect(data.claimableAmount.eq(new BN("10000000000000000001").addn(5))).toBe(true);
  });
});

describe("clawbackAirdrop()", () => {
  it("prepares clawback instructions for the distributor", async () => {
    const client = makeClient();
    const instructions = [makeInstruction()];
    client.prepareClawbackInstructions.mockResolvedValue(instructions);

    const distributorAddress = PublicKey.unique().toBase58();
    const invoker: Invoker = { publicKey: Keypair.generate().publicKey };

    const result = await clawbackAirdrop({ distributorAddress }, invoker, makeEnv(client));

    expect(client.prepareClawbackInstructions).toHaveBeenCalledOnce();
    const [data, extParams] = client.prepareClawbackInstructions.mock.calls[0]!;
    expect(data).toEqual({ id: distributorAddress });
    expect(extParams.invoker).toEqual({ publicKey: invoker.publicKey });
    expect(result.instructions).toBe(instructions);
  });
});
