import { type BorshInstructionCoder, type Program } from "@coral-xyz/anchor";
import { getAssociatedTokenAddressSync, MINT_SIZE, MintLayout, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { PublicKey, SystemProgram, type AccountInfo, type TransactionInstruction } from "@solana/web3.js";
import BN from "bn.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Invoker } from "@streamflow/common";

import { claimAirdrop, type ClaimAirdropParams } from "../../../solana/api/claim-airdrop.js";
import { clawbackAirdrop } from "../../../solana/api/clawback-airdrop.js";
import { createAirdrop } from "../../../solana/api/create-airdrop.js";
import { createAirdropTree, type IAirdropTreeRecipient } from "../../../solana/api/create-airdrop-tree.js";
import type { Env } from "../../../solana/api/types.js";
import { SolanaDistributorClient } from "../../../solana/clients/index.js";
import type { MerkleDistributor as MerkleDistributorProgramType } from "../../../solana/descriptor/merkle_distributor.js";

const API_URL = "https://api.example.com";
const API_KEY = "test-api-key";
const MAINNET_CLUSTER_URL = "https://api.mainnet-beta.solana.com";

const MINT = new PublicKey("71vCVhQo931qskwaqLr7j3UGqs5rqRPhExnZm2kmGjxC");
const RECIPIENT_1 = "D7PqBXH3Ff8V3JVzanrokV7fTbfeYdhs4pDG7yhMJN9U";
const RECIPIENT_2 = "DpYmPtDicCsvHfpQgWQpCU4VgHv41NBzeZGNnDfa5ixa";
const INVOKER_PUBLIC_KEY = new PublicKey("8shVVbXCLRmou9GMkcad8A69E2tZezNBeTiooYSMbVe5");
const CLAWBACK_RECEIVER = new PublicKey("GFarrFjGRaQgxkwQCyYo2T7DGH8xRJiirwqT9nPjpBKE");
// Seeds from the IDL newDistributor.distributor pda: ["MerkleDistributor", mint bytes, version 1 LE u64].
const DISTRIBUTOR_ADDRESS = new PublicKey("5a9pojp9UQK6LGNtMujnqmU3hc1XQkiE7un6Xi5s2F6y");
const TREE_ADDRESS = "u5QZqaVd2C42Xye3TyF9m7pbowYQo85WnzV2msmPNTL";

const TREE_ROOT = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32,
];

const EXPLICIT_PROOF = [
  [
    1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31,
    32,
  ],
  [
    33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61,
    62, 63, 64,
  ],
];

const FETCHED_PROOF = [
  [
    65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93,
    94, 95, 96,
  ],
];

const TREE_RESPONSE = {
  merkleRoot: [17, 255, 0, 128],
  maxNumNodes: 2,
  maxTotalClaim: 1_500_000,
  address: TREE_ADDRESS,
  mint: MINT.toBase58(),
  version: 1,
};

const MINT_DATA = Buffer.alloc(MINT_SIZE);
MintLayout.encode(
  {
    mintAuthorityOption: 0,
    mintAuthority: PublicKey.default,
    supply: 0n,
    decimals: 6,
    isInitialized: true,
    freezeAuthorityOption: 0,
    freezeAuthority: PublicKey.default,
  },
  MINT_DATA,
);

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function makeClient(): SolanaDistributorClient {
  return new SolanaDistributorClient({
    clusterUrl: MAINNET_CLUSTER_URL,
    apiUrl: API_URL,
    apiKey: API_KEY,
  });
}

function makeEnv(client: SolanaDistributorClient): Env {
  return {
    client,
    rpcUrl: MAINNET_CLUSTER_URL,
    apiUrl: API_URL,
    apiKey: API_KEY,
  };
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

function accountInfo(owner: PublicKey, data: Buffer): AccountInfo<Buffer> {
  return { executable: false, lamports: 1_000_000_000, owner, data };
}

function idlDerivedDistributorPda(
  program: Program<MerkleDistributorProgramType>,
  mint: PublicKey,
  version: number,
): PublicKey {
  const instruction = program.idl.instructions.find((candidate) => candidate.name === "newDistributor");
  const account = instruction?.accounts.find((candidate) => candidate.name === "distributor");
  if (!account || "accounts" in account || !account.pda) {
    throw new Error("newDistributor.distributor pda is missing from the IDL");
  }
  type PdaSeed = { kind: "const"; value: number[] } | { kind: "account"; path: string } | { kind: "arg"; path: string };
  const seeds = (account.pda.seeds as PdaSeed[]).map((seed) => {
    if (seed.kind === "const") {
      return Buffer.from(seed.value);
    }
    if (seed.kind === "account") {
      if (seed.path === "mint") {
        return mint.toBuffer();
      }
      throw new Error(`Unexpected account seed: ${seed.path}`);
    }
    if (seed.path === "version") {
      const buffer = Buffer.alloc(8);
      buffer.writeBigUInt64LE(BigInt(version));
      return buffer;
    }
    throw new Error(`Unexpected arg seed: ${seed.path}`);
  });
  return PublicKey.findProgramAddressSync(seeds, program.programId)[0];
}

function instructionCoder(program: Program<MerkleDistributorProgramType>): BorshInstructionCoder {
  return program.coder.instruction as BorshInstructionCoder;
}

function decodedProgramInstructions(
  program: Program<MerkleDistributorProgramType>,
  instructions: TransactionInstruction[],
) {
  return instructions.flatMap((instruction) => {
    if (!instruction.programId.equals(program.programId)) {
      return [];
    }
    const decoded = instructionCoder(program).decode(instruction.data);
    if (!decoded) {
      return [];
    }
    return [{ instruction, decoded }];
  });
}

function findDecodedInstruction(
  program: Program<MerkleDistributorProgramType>,
  instructions: TransactionInstruction[],
  name: string,
) {
  const matches = decodedProgramInstructions(program, instructions).filter(({ decoded }) => decoded.name === name);
  expect(matches).toHaveLength(1);
  return matches[0]!;
}

function decodedAccountKey(
  program: Program<MerkleDistributorProgramType>,
  instruction: TransactionInstruction,
  decoded: { name: string; data: object },
  name: string,
): PublicKey | undefined {
  const formatted = instructionCoder(program).format(decoded, instruction.keys);
  if (!formatted) {
    throw new Error("Instruction could not be formatted with its accounts");
  }
  return formatted.accounts.find((account) => account.name === name)?.pubkey;
}

function zeroBytes32(): number[] {
  return Array.from({ length: 32 }, () => 0);
}

async function encodedDistributorAccount(
  program: Program<MerkleDistributorProgramType>,
  tokenVault: PublicKey,
): Promise<Buffer> {
  return program.coder.accounts.encode("merkleDistributor", {
    bump: 255,
    version: new BN(1),
    root: TREE_ROOT,
    mint: MINT,
    tokenVault,
    maxTotalClaim: new BN(1_500_000),
    maxNumNodes: new BN(2),
    unlockPeriod: new BN(1),
    totalAmountClaimed: new BN(0),
    numNodesClaimed: new BN(0),
    startTs: new BN(0),
    endTs: new BN(1),
    clawbackStartTs: new BN(1_700_086_400),
    clawbackReceiver: CLAWBACK_RECEIVER,
    admin: INVOKER_PUBLIC_KEY,
    clawedBack: false,
    claimsClosableByAdmin: true,
    canUpdateDuration: false,
    totalAmountUnlocked: new BN(0),
    totalAmountLocked: new BN(1_500_000),
    lastDurationUpdateTs: new BN(0),
    totalClaimablePreUpdate: new BN(0),
    clawedBackTs: new BN(0),
    claimsClosableByClaimant: false,
    claimsLimit: 0,
    creationFee: 0,
    creationFeeClaimed: false,
    claimMinFee: 0,
    claimMaxFee: 0,
    allocationFactor: 0,
    claimFeeClaimed: false,
    tokenPriceLamports: new BN(0),
    clawbackTokenFeePercent: 0,
    clawbackFeeClaimed: false,
    programVersion: 1,
    autoClaim: false,
    alignBuffer1: [0, 0, 0, 0],
    feePartner: PublicKey.default,
    clawbackRequestTs: new BN(0),
    kycConfig: {
      isSet: false,
      credential: PublicKey.default,
      schema: PublicKey.default,
      nonceLen: 0,
      nonce: zeroBytes32(),
      buffer: zeroBytes32(),
    },
    buffer1: zeroBytes32(),
    buffer2: zeroBytes32(),
    buffer3: zeroBytes32(),
  });
}

async function setupDistributorRpc(client: SolanaDistributorClient) {
  const connection = client.getConnection();
  const program = client.merkleDistributorProgram;
  const tokenVault = getAssociatedTokenAddressSync(MINT, DISTRIBUTOR_ADDRESS, true, TOKEN_PROGRAM_ID);
  const distributorData = await encodedDistributorAccount(program, tokenVault);
  const distributorAccount = accountInfo(program.programId, distributorData);
  const mintAccount = accountInfo(TOKEN_PROGRAM_ID, MINT_DATA);

  const resolveAccount = (address: PublicKey): AccountInfo<Buffer> | null => {
    if (address.equals(DISTRIBUTOR_ADDRESS)) {
      return distributorAccount;
    }
    if (address.equals(MINT)) {
      return mintAccount;
    }
    return null;
  };

  vi.spyOn(connection, "getMultipleAccountsInfo").mockImplementation(async (keys) => keys.map(() => null));
  vi.spyOn(connection, "getAccountInfo").mockImplementation(async (address) => resolveAccount(address));
  vi.spyOn(connection, "getAccountInfoAndContext").mockImplementation(async (address) => ({
    context: { slot: 1 },
    value: resolveAccount(address),
  }));

  return { program, tokenVault };
}

describe("createAirdropTree()", () => {
  it("uploads the recipients CSV and maps the tree response", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(TREE_RESPONSE));
    const recipients: IAirdropTreeRecipient[] = [
      { pubkey: RECIPIENT_1, amountUnlocked: 0, amountLocked: 1_000_000 },
      { pubkey: RECIPIENT_2, amountUnlocked: 500, amountLocked: 1_500_000, category: "Early" },
    ];

    const tree = await createAirdropTree(
      { recipients, name: "Airdrop #1", mint: MINT.toBase58(), apiKey: API_KEY },
      { apiUrl: API_URL },
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.example.com/v2/api/airdrops/");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["x-api-key"]).toBe("test-api-key");

    const form = init.body as FormData;
    expect(form.get("name")).toBe("Airdrop #1");
    expect(form.get("mint")).toBe("71vCVhQo931qskwaqLr7j3UGqs5rqRPhExnZm2kmGjxC");
    const file = form.get("file") as File;
    expect(file.name).toBe("recipients.csv");
    expect(file.type).toBe("text/csv");
    expect(await file.text()).toBe(
      [
        "pubkey,amount_unlocked,amount_locked,category",
        "D7PqBXH3Ff8V3JVzanrokV7fTbfeYdhs4pDG7yhMJN9U,0,1000000,Staker",
        "DpYmPtDicCsvHfpQgWQpCU4VgHv41NBzeZGNnDfa5ixa,500,1500000,Early",
      ].join("\n"),
    );

    expect(tree.merkleRoot).toEqual([17, 255, 0, 128]);
    expect(tree.maxNumNodes.eq(new BN(2))).toBe(true);
    expect(tree.maxTotalClaim.eq(new BN(1_500_000))).toBe(true);
    expect(tree.address).toBe("u5QZqaVd2C42Xye3TyF9m7pbowYQo85WnzV2msmPNTL");
    expect(tree.mint).toBe("71vCVhQo931qskwaqLr7j3UGqs5rqRPhExnZm2kmGjxC");
    expect(tree.version).toBe(1);
  });
});

describe("createAirdrop()", () => {
  it.each([
    {
      kind: "instant",
      unlockPeriod: 86_400,
      startVestingTs: 1_700_000_000,
      endVestingTs: 1_700_000_000,
      clawbackStartTs: 1_700_086_400,
      claimsClosableByAdmin: true,
      expectedUnlockPeriod: "1",
      invoker: { publicKey: INVOKER_PUBLIC_KEY } as Invoker,
    },
    {
      kind: "vested",
      unlockPeriod: 86_400,
      startVestingTs: 1_700_000_000,
      endVestingTs: 1_700_604_800,
      clawbackStartTs: 1_700_691_200,
      claimsClosableByAdmin: false,
      expectedUnlockPeriod: "86400",
      invoker: { publicKey: INVOKER_PUBLIC_KEY.toBase58() } as Invoker,
    },
  ])("creates a $kind airdrop with the decoded newDistributor instruction", async (row) => {
    const client = makeClient();
    const connection = client.getConnection();
    const program = client.merkleDistributorProgram;
    vi.spyOn(connection, "getMultipleAccountsInfo").mockImplementation(async (keys) => keys.map(() => null));
    vi.spyOn(connection, "getAccountInfo").mockImplementation(async (address) => {
      if (address.equals(MINT)) {
        return accountInfo(TOKEN_PROGRAM_ID, MINT_DATA);
      }
      return null;
    });
    const prepareSpy = vi.spyOn(client, "prepareCreateInstructions");

    const tree = {
      merkleRoot: TREE_ROOT,
      maxNumNodes: new BN(2),
      maxTotalClaim: new BN(1_500_000),
      address: TREE_ADDRESS,
      mint: MINT.toBase58(),
      version: 1,
    };
    const result = await createAirdrop(
      {
        tree,
        unlockPeriod: row.unlockPeriod,
        startVestingTs: row.startVestingTs,
        endVestingTs: row.endVestingTs,
        clawbackStartTs: row.clawbackStartTs,
        claimsClosableByAdmin: row.claimsClosableByAdmin,
      },
      row.invoker,
      makeEnv(client),
    );

    expect(prepareSpy).toHaveBeenCalledTimes(1);
    const expectedDistributor = idlDerivedDistributorPda(program, MINT, 1);
    expect(expectedDistributor.toBase58()).toBe("5a9pojp9UQK6LGNtMujnqmU3hc1XQkiE7un6Xi5s2F6y");

    const { instruction, decoded } = findDecodedInstruction(program, result.instructions, "newDistributor");
    const args = decoded.data as {
      version: BN;
      root: number[];
      maxTotalClaim: BN;
      maxNumNodes: BN;
      unlockPeriod: BN;
      startVestingTs: BN;
      endVestingTs: BN;
      clawbackStartTs: BN;
      claimsClosableByAdmin: boolean;
    };
    expect(args.version.eq(new BN(1))).toBe(true);
    expect(args.root).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31,
      32,
    ]);
    expect(args.maxTotalClaim.eq(new BN(1_500_000))).toBe(true);
    expect(args.maxNumNodes.eq(new BN(2))).toBe(true);
    expect(args.unlockPeriod.eq(new BN(row.expectedUnlockPeriod))).toBe(true);
    expect(args.startVestingTs.eq(new BN(row.startVestingTs))).toBe(true);
    expect(args.endVestingTs.eq(new BN(row.endVestingTs))).toBe(true);
    expect(args.clawbackStartTs.eq(new BN(row.clawbackStartTs))).toBe(true);
    expect(args.claimsClosableByAdmin).toBe(row.claimsClosableByAdmin);

    expect(decodedAccountKey(program, instruction, decoded, "Distributor")?.equals(expectedDistributor)).toBe(true);
    expect(decodedAccountKey(program, instruction, decoded, "Mint")?.equals(MINT)).toBe(true);
    expect(decodedAccountKey(program, instruction, decoded, "Admin")?.equals(INVOKER_PUBLIC_KEY)).toBe(true);
    expect(
      decodedAccountKey(program, instruction, decoded, "Clawback Receiver")?.equals(
        getAssociatedTokenAddressSync(MINT, INVOKER_PUBLIC_KEY, true, TOKEN_PROGRAM_ID),
      ),
    ).toBe(true);

    expect(result.distributorPublicKey.equals(expectedDistributor)).toBe(true);
    const clientResult = await prepareSpy.mock.results[0]!.value;
    expect(result.instructions).toBe(clientResult.ixs);
    expect(result.distributorPublicKey).toBe(clientResult.distributorPublicKey);
  });
});

describe("claimAirdrop()", () => {
  it.each([
    {
      kind: "explicit proof",
      proof: EXPLICIT_PROOF,
      amountUnlocked: "1000",
      amountLocked: "500",
      expectedUnlocked: "1000",
      expectedLocked: "500",
      expectedClaimable: "1500",
      expectedProof: EXPLICIT_PROOF,
      expectedFetchCalls: 0,
      fetchPayload: null,
    },
    {
      kind: "fetched proof",
      proof: undefined,
      amountUnlocked: undefined,
      amountLocked: undefined,
      expectedUnlocked: "10000000000000000001",
      expectedLocked: "5",
      expectedClaimable: "10000000000000000006",
      expectedProof: FETCHED_PROOF,
      expectedFetchCalls: 1,
      fetchPayload: {
        distributorAddress: "5a9pojp9UQK6LGNtMujnqmU3hc1XQkiE7un6Xi5s2F6y",
        address: "8shVVbXCLRmou9GMkcad8A69E2tZezNBeTiooYSMbVe5",
        amountUnlocked: "10000000000000000001",
        amountLocked: "5",
        proof: FETCHED_PROOF,
      },
    },
  ])("claims with $kind and decodes the instructions", async (row) => {
    const client = makeClient();
    const { program } = await setupDistributorRpc(client);
    const prepareSpy = vi.spyOn(client, "prepareClaimInstructions");
    if (row.fetchPayload) {
      fetchMock.mockResolvedValueOnce(jsonResponse(row.fetchPayload));
    }

    const params: ClaimAirdropParams = row.proof
      ? {
          distributorAddress: DISTRIBUTOR_ADDRESS.toBase58(),
          proof: row.proof,
          amountUnlocked: new BN(row.amountUnlocked),
          amountLocked: new BN(row.amountLocked),
        }
      : { distributorAddress: DISTRIBUTOR_ADDRESS.toBase58() };
    const result = await claimAirdrop(params, { publicKey: INVOKER_PUBLIC_KEY }, makeEnv(client));

    if (row.expectedFetchCalls === 0) {
      expect(fetchMock).not.toHaveBeenCalled();
    } else {
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0]!;
      expect(url).toBe(
        "https://api.example.com/v2/api/airdrops/5a9pojp9UQK6LGNtMujnqmU3hc1XQkiE7un6Xi5s2F6y/claimants/8shVVbXCLRmou9GMkcad8A69E2tZezNBeTiooYSMbVe5",
      );
      expect(init.method).toBe("GET");
      expect(init.headers).toEqual({ "x-api-key": "test-api-key" });
    }

    expect(prepareSpy).toHaveBeenCalledTimes(1);
    const passedData = prepareSpy.mock.calls[0]?.[0];
    expect(passedData?.claimableAmount.eq(new BN(row.expectedClaimable))).toBe(true);

    const { instruction, decoded } = findDecodedInstruction(program, result.instructions, "newClaim");
    const args = decoded.data as { amountUnlocked: BN; amountLocked: BN; proof: number[][] };
    expect(args.amountUnlocked.eq(new BN(row.expectedUnlocked))).toBe(true);
    expect(args.amountLocked.eq(new BN(row.expectedLocked))).toBe(true);
    expect(args.proof).toEqual(row.expectedProof);

    expect(decodedAccountKey(program, instruction, decoded, "Distributor")?.equals(DISTRIBUTOR_ADDRESS)).toBe(true);
    expect(decodedAccountKey(program, instruction, decoded, "Claimant")?.equals(INVOKER_PUBLIC_KEY)).toBe(true);
    expect(decodedAccountKey(program, instruction, decoded, "Mint")?.equals(MINT)).toBe(true);
    expect(
      decodedAccountKey(program, instruction, decoded, "To")?.equals(
        getAssociatedTokenAddressSync(MINT, INVOKER_PUBLIC_KEY, true, TOKEN_PROGRAM_ID),
      ),
    ).toBe(true);

    const names = decodedProgramInstructions(program, result.instructions).map(({ decoded: item }) => item.name);
    expect(names).toContain("claimLockedV2");
    expect(names).not.toContain("claimLocked");

    const clientIxs = await prepareSpy.mock.results[0]!.value;
    expect(result.instructions).toBe(clientIxs);
  });

  it("a failed claimant lookup through the injected fetch surfaces the site's message with the response in cause", async () => {
    const client = makeClient();
    const injected = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 503,
      statusText: "Service Unavailable",
      text: async () => "upstream down",
    });

    const error = await claimAirdrop(
      { distributorAddress: DISTRIBUTOR_ADDRESS.toBase58() },
      { publicKey: INVOKER_PUBLIC_KEY },
      { ...makeEnv(client), fetchImpl: injected },
    ).then(
      () => {
        throw new Error("expected the lookup to reject");
      },
      (e: unknown) => e as Error,
    );

    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe("Airdrop claimant API error");
    expect((error.cause as Error).message).toBe("503 Service Unavailable - upstream down");
    expect(injected).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("clawbackAirdrop()", () => {
  it("decodes the clawback instruction from the vault to the fixture receiver", async () => {
    const client = makeClient();
    const { program, tokenVault } = await setupDistributorRpc(client);
    const prepareSpy = vi.spyOn(client, "prepareClawbackInstructions");

    const result = await clawbackAirdrop(
      { distributorAddress: DISTRIBUTOR_ADDRESS.toBase58() },
      { publicKey: INVOKER_PUBLIC_KEY },
      makeEnv(client),
    );

    expect(prepareSpy).toHaveBeenCalledTimes(1);
    const { instruction, decoded } = findDecodedInstruction(program, result.instructions, "clawback");
    expect(decodedAccountKey(program, instruction, decoded, "Distributor")?.equals(DISTRIBUTOR_ADDRESS)).toBe(true);
    expect(decodedAccountKey(program, instruction, decoded, "From")?.equals(tokenVault)).toBe(true);
    expect(decodedAccountKey(program, instruction, decoded, "To")?.equals(CLAWBACK_RECEIVER)).toBe(true);
    expect(decodedAccountKey(program, instruction, decoded, "Authority")?.equals(INVOKER_PUBLIC_KEY)).toBe(true);
    expect(decodedAccountKey(program, instruction, decoded, "Mint")?.equals(MINT)).toBe(true);
    expect(decodedAccountKey(program, instruction, decoded, "Token Program")?.equals(TOKEN_PROGRAM_ID)).toBe(true);
    expect(decodedAccountKey(program, instruction, decoded, "System Program")?.equals(SystemProgram.programId)).toBe(
      true,
    );

    const clientIxs = await prepareSpy.mock.results[0]!.value;
    expect(result.instructions).toBe(clientIxs);
  });
});
