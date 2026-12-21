import { getAssociatedTokenAddressSync, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
import { getBN } from "@streamflow/common";
import { describe, expect, test, vi } from "vitest";

import { SolanaLaunchpadClient } from "../../solana/client.js";

describe("prepareCreateLaunchpadInstructions", () => {
  const client = new SolanaLaunchpadClient({});
  const baseMint = Keypair.generate().publicKey;
  const quoteMint = Keypair.generate().publicKey;
  const wallet = Keypair.generate();
  const [authority] = PublicKey.findProgramAddressSync([Buffer.from("authority")], SystemProgram.programId);
  const params = {
    baseMint,
    quoteMint,
    nonce: 1,
    price: getBN(1, 0),
    individualDepositingCap: getBN(10, 0),
    maxDepositingCap: getBN(100, 0),
    depositingStartTs: 1,
    depositingEndTs: 2,
    vestingStartTs: 3,
    vestingEndTs: 4,
    vestingPeriod: 1,
    minPrice: 1,
    maxPrice: 2,
    minPercentage: 0,
    maxPercentage: 1,
    tickSize: 1,
    skipInitial: false,
    isMemoRequired: false,
  };

  test.each([
    [wallet.publicKey, TOKEN_PROGRAM_ID],
    [wallet.publicKey, TOKEN_2022_PROGRAM_ID],
    [authority, TOKEN_PROGRAM_ID],
    [authority, TOKEN_2022_PROGRAM_ID],
  ])("derives the receiver for authority %s and token program %s", async (owner, program) => {
    const invoker = Keypair.generate();
    vi.spyOn(invoker, "publicKey", "get").mockReturnValue(owner);
    const { ixs } = await client.prepareCreateLaunchpadInstructions(
      { ...params, tokenProgramId: program.toBase58() },
      { invoker },
    );
    const receiver = getAssociatedTokenAddressSync(quoteMint, owner, true, program);
    expect(ixs[0]?.keys[6]?.pubkey).toEqual(receiver);
    expect(ixs[0]?.keys[5]?.isSigner).toBe(true);
  });

  test("preserves an explicit receiver", async () => {
    const receiver = Keypair.generate().publicKey;
    const { ixs } = await client.prepareCreateLaunchpadInstructions({ ...params, receiver }, { invoker: wallet });
    expect(ixs[0]?.keys[6]?.pubkey).toEqual(receiver);
  });
});
