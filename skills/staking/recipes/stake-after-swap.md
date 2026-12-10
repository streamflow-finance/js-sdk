---
name: stake-after-swap
description: Recipe for staking a token balance obtained from a swap. Use when the swap happens outside the SDK and only the stake step belongs to Streamflow.
---

# Stake after swap

The swap is outside the SDK. This recipe starts at `stake`, after the swap leaves the staked token in the wallet.

Source: `features/dust-collector/mutations/swap-and-stake.tsx`

```ts
import BN from "bn.js";

import { stake } from "@streamflow/staking/solana/api";
```

1. Read the token balance after the swap. The app reads the STREAM token account and stops when the balance is 0 or less.

2. Stake the full balance with `stake`.

```ts
const { instructions } = await stake(
  {
    stakePool: "ASRStakePoolAddress...",
    stakePoolMint: "StakeMint...",
    amount: tokenBalance,
    duration: new BN(REWARDS_DISTRIBUTION_PERIOD),
    rewardPools: [{ mint: "RewardMint...", nonce: 0, rewardPoolType: "dynamic" }],
  },
  invoker,
  env,
);
```

3. Send `instructions`.

If every swap fails, the app stops before staking. The app also creates a reward entry for the dynamic reward pool and can attach a governance vote. The `rewardPools` entry in `stake` creates the reward entry.
