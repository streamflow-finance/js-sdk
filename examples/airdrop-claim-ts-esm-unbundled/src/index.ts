import { PublicKey } from "@solana/web3.js";

import { getBN, ICluster } from "@streamflow/common";
import { type MerkleDistributor, getDistributorPda } from "@streamflow/distributor/solana";
import { claimAirdrop, createClientFromEnv } from "@streamflow/distributor/solana/api";

import { attachOfflineStubs, createOfflineConnection, OFFLINE_MINT } from "./offline.js";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

async function main(): Promise<void> {
  const connection = createOfflineConnection();
  const client = createClientFromEnv({ rpcUrl: connection.rpcEndpoint, cluster: ICluster.Devnet });
  const version = 0;
  const distributorPda = getDistributorPda(client.getDistributorProgramId(), OFFLINE_MINT, version);
  const admin = new PublicKey("AKnL4NNf3DGWZJS6cPknBuEGnVsV4A4m5tgebLHaRSZ9");
  const claimant = new PublicKey("9hSR6S7WPtxmTojgo6GG3k4yDPecgJY292j7xrsUGWBu");
  const account: MerkleDistributor = {
    bump: 255,
    version: getBN(version, 0),
    root: Array.from({ length: 32 }, (_, index) => index),
    mint: OFFLINE_MINT,
    tokenVault: new PublicKey("GyGKxMyg1p9SsHfm15MkNUu1u9TN2JtTspcdmrtGUdse"),
    maxTotalClaim: getBN(1500, 6),
    maxNumNodes: getBN(2, 0),
    unlockPeriod: getBN(0, 0),
    totalAmountClaimed: getBN(0, 0),
    numNodesClaimed: getBN(0, 0),
    startTs: getBN(1, 0),
    endTs: getBN(1, 0),
    clawbackStartTs: getBN(0, 0),
    clawbackReceiver: admin,
    admin,
    clawedBack: false,
    claimsClosableByAdmin: true,
    canUpdateDuration: false,
    totalAmountUnlocked: getBN(1000, 6),
    totalAmountLocked: getBN(500, 6),
    lastDurationUpdateTs: getBN(0, 0),
    totalClaimablePreUpdate: getBN(0, 0),
    clawedBackTs: getBN(0, 0),
    claimsClosableByClaimant: false,
    claimsLimit: 0,
    creationFee: 0,
    creationFeeClaimed: false,
    claimMinFee: 0,
    claimMaxFee: 0,
    allocationFactor: 0,
    claimFeeClaimed: false,
    tokenPriceLamports: getBN(0, 0),
    clawbackTokenFeePercent: 0,
    clawbackFeeClaimed: false,
    programVersion: 1,
    autoClaim: false,
    alignBuffer1: [0, 0, 0, 0],
    feePartner: PublicKey.default,
    clawbackRequestTs: getBN(0, 0),
    kycConfig: {
      isSet: false,
      credential: PublicKey.default,
      schema: PublicKey.default,
      nonceLen: 0,
      nonce: Array(32).fill(0),
      buffer: Array(32).fill(0),
    },
    buffer1: Array(32).fill(0),
    buffer2: Array(32).fill(0),
    buffer3: Array(32).fill(0),
  };

  const data = await client.merkleDistributorProgram.coder.accounts.encode("merkleDistributor", account);
  if (!process.env.RPC_URL) {
    attachOfflineStubs(client.getConnection(), {
      [distributorPda.toBase58()]: {
        data,
        executable: false,
        lamports: 1_000_000,
        owner: client.merkleDistributorProgram.programId,
        rentEpoch: 0,
      },
    });
  }
  const env = { client, rpcUrl: connection.rpcEndpoint, cluster: ICluster.Devnet };
  const proof = [Array.from({ length: 32 }, (_, index) => (index + 1) % 256)];
  const result = await claimAirdrop(
    {
      distributorAddress: distributorPda.toBase58(),
      proof,
      amountUnlocked: getBN(1000, 6),
      amountLocked: getBN(500, 6),
    },
    { publicKey: claimant },
    env,
  );
  const programs = [...new Set(result.instructions.map((ix) => ix.programId.toBase58()))];
  const distributorProgramId = client.getDistributorProgramId().toBase58();

  console.log(`distributor: ${distributorPda.toBase58()}`);
  console.log(`claimant: ${claimant.toBase58()}`);
  console.log(`instructions: ${result.instructions.length}`);
  console.log(`programs: ${programs.join(", ")}`);
  assert(result.instructions.length === 3, "claimAirdrop builds ATA, newClaim and claimLockedV2 instructions");
  assert(programs.includes(distributorProgramId), "claim uses the distributor program");
  assert(
    proof.every((node) => node.length === 32),
    "proof nodes are 32 bytes",
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
