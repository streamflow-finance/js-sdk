import { PublicKey } from "@solana/web3.js";

import { getBN, ICluster } from "@streamflow/common";
import { getDistributorPda } from "@streamflow/distributor/solana";
import {
  type ICreateAirdropParams,
  type ICreateAirdropTreeResult,
  buildAirdropSchedule,
  buildCreateDistributorData,
  buildRecipientsCsv,
  createAirdrop,
  createClientFromEnv,
} from "@streamflow/distributor/solana/api";

import { attachOfflineStubs, createOfflineConnection, OFFLINE_MINT } from "./offline.js";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

async function main(): Promise<void> {
  const connection = createOfflineConnection();
  const client = createClientFromEnv({ rpcUrl: connection.rpcEndpoint, cluster: ICluster.Devnet });
  if (!process.env.RPC_URL) {
    attachOfflineStubs(client.getConnection());
  }
  const env = { client, rpcUrl: connection.rpcEndpoint, cluster: ICluster.Devnet };
  const invoker = { publicKey: new PublicKey("AKnL4NNf3DGWZJS6cPknBuEGnVsV4A4m5tgebLHaRSZ9") };

  const recipients = [
    { pubkey: invoker.publicKey.toBase58(), amountUnlocked: getBN(1000, 6), amountLocked: getBN(500, 6) },
    {
      pubkey: "9hSR6S7WPtxmTojgo6GG3k4yDPecgJY292j7xrsUGWBu",
      amountUnlocked: "250000000",
      amountLocked: "0",
      category: "Advisor",
    },
  ];
  const csv = buildRecipientsCsv(recipients);
  const csvText = await csv.text();
  const csvLines = csvText.split("\n");
  assert(csv.type === "text/csv", "CSV blob type");
  assert(csvLines[0] === "pubkey,amount_unlocked,amount_locked,category", "CSV header");
  assert(csvLines.length === 1 + recipients.length, "CSV row count");
  assert(csvText.includes("1000000000,500000000,Staker"), "default category");
  assert(csvText.includes("250000000,0,Advisor"), "explicit category");
  console.log(`csv: ${csvLines.length - 1} rows, header ${csvLines[0]}`);

  const start = 1_800_000_000;
  const end = start + 30 * 86_400;
  const instantSchedule = buildAirdropSchedule({ unlockPeriod: 86_400, startVestingTs: start, endVestingTs: start });
  const vestedSchedule = buildAirdropSchedule({ unlockPeriod: 86_400, startVestingTs: start, endVestingTs: end });
  assert(instantSchedule.kind === "instant", "instant schedule");
  assert(vestedSchedule.kind === "vested" && vestedSchedule.endVestingTs === end, "vested schedule");
  console.log(`instant schedule: ${JSON.stringify(instantSchedule)}`);
  console.log(`vested schedule: ${JSON.stringify(vestedSchedule)}`);

  const version = 0;
  const distributorPda = getDistributorPda(client.getDistributorProgramId(), OFFLINE_MINT, version);
  const tree: ICreateAirdropTreeResult = {
    merkleRoot: Array.from({ length: 32 }, (_, index) => index),
    maxNumNodes: getBN(2, 0),
    maxTotalClaim: getBN(1500, 6),
    address: distributorPda.toBase58(),
    mint: OFFLINE_MINT.toBase58(),
    version,
  };
  const baseParams: ICreateAirdropParams = {
    tree,
    unlockPeriod: 86_400,
    startVestingTs: start,
    endVestingTs: end,
    clawbackStartTs: end + 86_400,
    claimsClosableByAdmin: true,
  };
  const instantParams: ICreateAirdropParams = { ...baseParams, endVestingTs: start };
  const vestedParams: ICreateAirdropParams = baseParams;

  const instantData = buildCreateDistributorData(instantParams);
  const vestedData = buildCreateDistributorData(vestedParams);
  assert(instantData.unlockPeriod === 1 && instantData.endVestingTs === start, "instant distributor data");
  assert(vestedData.unlockPeriod === 86_400 && vestedData.endVestingTs === end, "vested distributor data");
  assert(vestedData.mint === tree.mint && vestedData.root.length === 32, "tree fields map to distributor data");
  console.log(
    `distributor data: instant unlockPeriod=${instantData.unlockPeriod}, vested unlockPeriod=${vestedData.unlockPeriod}`,
  );

  const instantResult = await createAirdrop(instantParams, invoker, env);
  const vestedResult = await createAirdrop(vestedParams, invoker, env);
  assert(instantResult.distributorPublicKey.equals(distributorPda), "instant distributor PDA");
  assert(vestedResult.distributorPublicKey.equals(distributorPda), "vested distributor PDA");
  assert(
    instantResult.instructions.length === 2 && vestedResult.instructions.length === 2,
    "createAirdrop instructions",
  );
  console.log(`distributorPublicKey: ${vestedResult.distributorPublicKey.toBase58()}`);
  console.log(`instant instructions: ${instantResult.instructions.length}`);
  console.log(`vested instructions: ${vestedResult.instructions.length}`);
  console.log("createAirdropTree skipped: it posts to the HTTP API and needs STREAMFLOW_API_KEY");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
