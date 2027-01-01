import { getAssociatedTokenAddressSync, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { type Connection, Keypair, type PublicKey } from "@solana/web3.js";
import { describe, expect, test } from "vitest";

import { generateCreateAtaBatchTx } from "../../solana/utils.js";

const connection = {
  getLatestBlockhashAndContext: async () => ({
    context: { slot: 1 },
    value: { blockhash: Keypair.generate().publicKey.toBase58(), lastValidBlockHeight: 1 },
  }),
} as unknown as Connection;

const createdAccount = async (mint: PublicKey, owner: PublicKey, programId: PublicKey) => {
  const { tx } = await generateCreateAtaBatchTx(connection, Keypair.generate().publicKey, [{ mint, owner, programId }]);
  const [ix] = tx.message.compiledInstructions;
  // Accounts of the create instruction: payer, associated token account, owner, mint, ...
  return tx.message.staticAccountKeys[ix!.accountKeyIndexes[1]!];
};

describe("generateCreateAtaBatchTx", () => {
  const mint = Keypair.generate().publicKey;
  const owner = Keypair.generate().publicKey;

  test.each([
    ["Token", TOKEN_PROGRAM_ID],
    ["Token-2022", TOKEN_2022_PROGRAM_ID],
  ])("derives the associated token account with the %s program of the mint", async (_name, programId) => {
    expect(await createdAccount(mint, owner, programId)).toEqual(
      getAssociatedTokenAddressSync(mint, owner, true, programId),
    );
  });
});
