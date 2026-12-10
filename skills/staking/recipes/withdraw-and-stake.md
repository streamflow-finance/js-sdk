---
name: withdraw-and-stake
description: Recipe for withdrawing a vesting stream and staking the withdrawn tokens. Use when a vesting recipient should stake the claimable amount.
---

# Withdraw and stake

Withdraw the claimable amount from a vesting stream, then stake it. The Streamflow app also targets a specific pool and can attach a governance vote. The vote is not part of this sequence.

Source: `features/contracts/mutations/vesting-withdraw-and-stake.ts`

```ts
import BN from "bn.js";

import { stake } from "@streamflow/staking/solana/api";
```

1. Build the withdraw instructions with the stream client.

```ts
const withdrawInstructions = await streamClient.prepareWithdrawInstructions(
  { id: streamId, amount: claimableAmount },
  { invoker },
);
```

2. Send `withdrawInstructions`.

3. Stake the withdrawn amount with `stake`.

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

The app sends withdraw and stake in one transaction. It also creates a reward entry for the dynamic reward pool. The `rewardPools` entry in `stake` does the same.
