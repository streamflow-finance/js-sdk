import { PublicKey } from "@solana/web3.js";

import { getBN, ICluster } from "@streamflow/common";
import {
  type CreateFundedStakePoolParams,
  claimRewards,
  clawbackRewards,
  createClientFromEnv,
  createFundedStakePool,
  requestUnstake,
  stake,
  unstake,
} from "@streamflow/staking/solana/api";

import { createStakingFixtures } from "./fixtures.js";
import { attachOfflineStubs, createOfflineConnection, OFFLINE_MINT } from "./offline.js";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

async function main(): Promise<void> {
  const connection = createOfflineConnection();
  const client = createClientFromEnv({ rpcUrl: connection.rpcEndpoint, cluster: ICluster.Devnet });
  const env = { client };
  const authority = new PublicKey("AKnL4NNf3DGWZJS6cPknBuEGnVsV4A4m5tgebLHaRSZ9");
  const invoker = { publicKey: authority };
  const stakePoolMint = OFFLINE_MINT;
  const rewardMint = new PublicKey("GyGKxMyg1p9SsHfm15MkNUu1u9TN2JtTspcdmrtGUdse");
  const stakePoolNonce = 0;
  const depositNonce = 0;
  const { stakePool, rewardPool, stakeEntry, accounts } = await createStakingFixtures({
    client,
    authority,
    stakePoolMint,
    rewardMint,
    stakePoolNonce,
    depositNonce,
  });
  if (!process.env.RPC_URL) {
    attachOfflineStubs(client.connection, accounts);
  }

  console.log(`stakePool: ${stakePool.toBase58()}`);
  console.log(`rewardPool: ${rewardPool.toBase58()}`);
  console.log(`stakeEntry: ${stakeEntry.toBase58()}`);

  const unstakeResult = await unstake({ stakePool, stakePoolMint, nonce: depositNonce }, invoker, env);
  const requestResult = await requestUnstake({ stakeEntry }, invoker, env);
  const clawbackResult = await clawbackRewards({ stakePool, stakePoolMint, nonce: 0, rewardMint }, invoker, env);
  assert(unstakeResult.instructions.length === 1, "unstake instruction count");
  assert(requestResult.instructions.length === 1, "requestUnstake instruction count");
  assert(
    clawbackResult.instructionGroups.length === 1 && clawbackResult.instructionGroups[0]?.length === 1,
    "clawback",
  );
  console.log(`unstake instructions: ${unstakeResult.instructions.length}`);
  console.log(`requestUnstake instructions: ${requestResult.instructions.length}`);
  console.log(`clawbackRewards instructions: ${clawbackResult.instructionGroups[0]?.length}`);

  const poolParams: CreateFundedStakePoolParams = {
    mint: stakePoolMint,
    nonce: stakePoolNonce,
    maxWeight: getBN(100, 0),
    minDuration: getBN(86_400, 0),
    maxDuration: getBN(365 * 86_400, 0),
    rewardMint,
    rewardAmount: getBN(1, 0),
    rewardPeriod: getBN(86_400, 0),
    amount: getBN(1000, 6),
  };
  const poolResult = await createFundedStakePool(poolParams, invoker, env);
  const poolGroups = poolResult.instructionGroups.map((group) => group.length);
  assert(poolResult.stakePool.equals(stakePool), "createFundedStakePool stakePool PDA");
  assert(poolResult.rewardPool?.equals(rewardPool), "createFundedStakePool rewardPool PDA");
  assert(poolGroups.length === 3 && poolGroups[0] === 1 && poolGroups[1] === 1 && poolGroups[2] === 2, "pool groups");
  console.log(`createFundedStakePool groups: ${poolGroups.join(", ")}`);

  const stakeResult = await stake(
    {
      stakePool,
      stakePoolMint,
      amount: getBN(100, 6),
      duration: getBN(86_400, 0),
      nonce: depositNonce,
    },
    invoker,
    env,
  );
  assert(stakeResult.instructions.length === 3, "stake builds two ATA and one stake instruction");
  console.log(`stake instructions: ${stakeResult.instructions.length}`);

  const claimResult = await claimRewards(
    {
      stakePool,
      stakePoolMint,
      depositNonce,
      rewardPools: [{ mint: rewardMint, nonce: 0 }],
    },
    invoker,
    env,
  );
  assert(claimResult.instructions.length === 3, "claimRewards builds ATA, entry and claim instructions");
  console.log(`claimRewards instructions: ${claimResult.instructions.length}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
