---
name: restake
description: Recipe for restaking principal plus claimable rewards. Use when a staker should withdraw, claim rewards, and stake the combined amount.
---

# Restake

Restake the principal and the claimable rewards. The app handler for the first step is named `withdraw`. The SDK function is `unstake`.

Source: `features/staking/mutations/re-stake.ts`

```ts
import BN from "bn.js";

import { claimRewards, stake, unstake } from "@streamflow/staking/solana/api";
```

1. Compute the total.

```ts
const principalAmount = deposit.account.amount;
const rewardAmount = claimableRewardAmount;
const totalAmount = principalAmount.add(rewardAmount);
```

2. Unstake the existing stake entry with `unstake`. `stakePool`, `stakePoolMint`, and `nonce` identify the entry.

```ts
const { instructions: unstakeInstructions } = await unstake(
  { stakePool, stakePoolMint, nonce },
  invoker,
  env,
);
```

3. Claim the rewards with `claimRewards` when `claimableRewardAmount` is greater than 0.

```ts
if (rewardAmount.gtn(0)) {
  const { instructions: claimInstructions } = await claimRewards(
    {
      stakePool,
      stakePoolMint,
      depositNonce: nonce,
      rewardPools: [{ rewardMint, rewardPoolNonce, rewardPoolType: "fixed" }],
    },
    invoker,
    env,
  );
}
```

4. Stake the principal plus the rewards with `stake`.

```ts
const { instructions: stakeInstructions } = await stake(
  {
    stakePool,
    stakePoolMint,
    amount: totalAmount,
    duration: new BN(REWARDS_DISTRIBUTION_PERIOD),
    nonce: 0,
  },
  invoker,
  env,
);
```

The app uses nonce 0 for the new deposit. Send each set of instructions after you build it.
