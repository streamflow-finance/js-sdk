import { PublicKey } from "@solana/web3.js";

import { getBN, ICluster } from "@streamflow/common";
import { deriveStreamMetadataPDA, PROGRAM_ID } from "@streamflow/stream";
import {
  type ICreateLockParams,
  buildLockParams,
  buildTransaction,
  create,
  createLock,
  sign,
} from "@streamflow/stream/solana/api";

import { createOfflineConnection, OFFLINE_MINT } from "./offline.js";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

async function main(): Promise<void> {
  // Node 18 does not expose the Web Crypto global that the stream instruction builders hash with.
  if (!globalThis.crypto) {
    console.log("Skipped: this example needs the Web Crypto global (Node 20 or newer).");
    return;
  }
  const connection = createOfflineConnection();
  const programId = new PublicKey(PROGRAM_ID[ICluster.Devnet]);
  const env = { connection, cluster: ICluster.Devnet, programId };
  const invoker = { publicKey: new PublicKey("AKnL4NNf3DGWZJS6cPknBuEGnVsV4A4m5tgebLHaRSZ9") };
  const recipient = new PublicKey("9hSR6S7WPtxmTojgo6GG3k4yDPecgJY292j7xrsUGWBu");
  const amount = getBN(1500, 6);
  const unlockDate = 1_900_000_000;
  const lockParams: ICreateLockParams = {
    recipient: recipient.toBase58(),
    tokenId: OFFLINE_MINT.toBase58(),
    amount,
    unlockDate,
    name: "Team Lock",
    transferableByRecipient: false,
  };

  const params = buildLockParams(lockParams);
  assert(params.cliff === unlockDate && params.period === 1, "lock cliff and period");
  assert(params.cliffAmount.eq(amount) && params.canTopup === false, "lock amount and topup defaults");

  const result = await createLock(lockParams, invoker, env);
  const metadataPubKey = result.metadataPubKey;
  const metadata = result.metadata;
  assert(metadataPubKey !== undefined && metadata !== undefined, "createLock returns metadata");
  assert(metadataPubKey.equals(metadata.publicKey), "metadata keypair matches metadataPubKey");
  assert(
    result.signers?.length === 1 && result.signers[0]?.publicKey.equals(metadataPubKey),
    "metadata is the only signer",
  );

  const built = await buildTransaction(result.instructions, { feePayer: invoker.publicKey }, env);
  const signed = await sign(built.transaction, result.signers ?? []);
  const serialized = signed.serialize();
  const programs = [...new Set(result.instructions.map((ix) => ix.programId.toBase58()))];
  const senderSignature = signed.signatures[0];

  console.log(`metadata: ${metadataPubKey.toBase58()}`);
  console.log(`instructions: ${result.instructions.length}`);
  console.log(`programs: ${programs.join(", ")}`);
  console.log(`serialized bytes: ${serialized.length}`);
  assert(result.instructions.length === 2, "createLock builds ATA and stream instructions");
  assert(senderSignature !== undefined && senderSignature.every((byte) => byte === 0), "sender slot stays unsigned");

  const nonce = 7;
  const pdaResult = await create({ ...buildLockParams(lockParams), nonce }, invoker, env);
  const expectedPda = deriveStreamMetadataPDA(programId, OFFLINE_MINT, invoker.publicKey, nonce);
  assert(pdaResult.metadataPubKey?.equals(expectedPda), "PDA metadata matches deriveStreamMetadataPDA");
  assert(pdaResult.metadata === undefined && pdaResult.signers === undefined, "PDA metadata needs no extra signer");

  console.log(`pda metadata: ${expectedPda.toBase58()}`);
  console.log(`pda instructions: ${pdaResult.instructions.length}`);
  assert(pdaResult.instructions.length === 2, "create with nonce builds ATA and stream instructions");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
