import { Connection, PublicKey, type AccountInfo } from "@solana/web3.js";

export const OFFLINE_MINT = new PublicKey("cGfHiC6Kgg3FpFZvgwGcswsCRtp4aBP2fzuXRQPizuN");

const OFFLINE_ENDPOINT = "http://127.0.0.1:9";
const OFFLINE_BLOCKHASH = "EkSnNWid2cvwEVnVx9aBqawnmiCNiDgp3gUdkDPTKN1N";
const TOKEN_PROGRAM_ID = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const MINT_AUTHORITY = new PublicKey("AKnL4NNf3DGWZJS6cPknBuEGnVsV4A4m5tgebLHaRSZ9");

export type OfflineAccounts = Record<string, AccountInfo<Buffer>>;

/** 82 byte SPL Mint layout with decimals 6 and no extensions. */
function mintAccountInfo(): AccountInfo<Buffer> {
  const data = Buffer.alloc(82);
  data.writeUInt32LE(1, 0);
  MINT_AUTHORITY.toBuffer().copy(data, 4);
  data.writeUInt8(6, 44);
  data.writeUInt8(1, 45);
  return {
    data,
    executable: false,
    lamports: 1_461_600,
    owner: TOKEN_PROGRAM_ID,
    rentEpoch: 0,
  };
}

export function attachOfflineStubs(connection: Connection, accounts: OfflineAccounts = {}): void {
  const fixtures: OfflineAccounts = {
    [OFFLINE_MINT.toBase58()]: mintAccountInfo(),
    ...accounts,
  };
  const context = { slot: 0 };

  Object.assign(connection, {
    getAccountInfo: async (address: PublicKey) => fixtures[address.toBase58()] ?? null,
    getAccountInfoAndContext: async (address: PublicKey) => ({
      context,
      value: fixtures[address.toBase58()] ?? null,
    }),
    getMultipleAccountsInfo: async (addresses: PublicKey[]) => addresses.map(() => null),
    getMultipleAccountsInfoAndContext: async (addresses: PublicKey[]) => ({
      context,
      value: addresses.map(() => null),
    }),
    getParsedAccountInfo: async () => ({ context, value: null }),
    getEpochInfo: async () => ({
      epoch: 0,
      slotIndex: 0,
      slotsInEpoch: 432000,
      transactionCount: null,
      blockHeight: 0,
    }),
    getProgramAccounts: async () => [],
    getLatestBlockhashAndContext: async () => ({
      context,
      value: { blockhash: OFFLINE_BLOCKHASH, lastValidBlockHeight: 1_000_000 },
    }),
    _rpcRequest: async (method: string) => {
      throw new Error(`Offline stub: unexpected RPC ${method}`);
    },
    _rpcBatchRequest: async () => {
      throw new Error("Offline stub: unexpected RPC batchRequest");
    },
  });
}

export function createOfflineConnection(accounts: OfflineAccounts = {}): Connection {
  if (process.env.RPC_URL) {
    return new Connection(process.env.RPC_URL, "confirmed");
  }
  const connection = new Connection(OFFLINE_ENDPOINT, "confirmed");
  attachOfflineStubs(connection, accounts);
  return connection;
}
