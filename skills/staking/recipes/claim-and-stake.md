---
name: claim-and-stake
description: Recipe for claiming a Streamflow airdrop and staking the claimed tokens. Use when a claimant should stake the full claimable amount in one flow.
---

# Claim and stake

Claim the allocation, then stake the claimed amount. The Streamflow app also targets a specific pool and can attach a governance vote. The vote is not part of this sequence.

Source: `features/airdrop/mutations/claim-and-stake.ts`

```ts
import BN from "bn.js";

import { claimAirdrop } from "@streamflow/distributor/solana/api";
import { stake } from "@streamflow/staking/solana/api";
```

1. Claim the allocation with `claimAirdrop`.

```ts
const claimableAmount = new BN(1_000_000);

const { instructions: claimInstructions } = await claimAirdrop(
  {
    distributorAddress: "DistributorAddress...",
    claimantAddress: invoker.publicKey.toBase58(),
  },
  invoker,
  env,
);
```

2. Send `claimInstructions`.

3. Stake the full claimed amount with `stake`. The app stakes the full claimable amount, not only the vote amount.

```ts
const { instructions: stakeInstructions } = await stake(
  {
    stakePool: "ASRStakePoolAddress...",
    stakePoolMint: "StakeMint...",
    amount: claimableAmount,
    duration: new BN(REWARDS_DISTRIBUTION_PERIOD),
    rewardPools: [{ mint: "RewardMint...", nonce: 0, rewardPoolType: "dynamic" }],
  },
  invoker,
  env,
);
```

4. Send `stakeInstructions`.

The app sends claim and stake as two transactions for a first-time claimer. For a returning claimer it combines the instructions into one transaction. The app also creates a reward entry for the dynamic reward pool. The `rewardPools` entry in `stake` does the same.
