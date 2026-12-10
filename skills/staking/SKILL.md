---
name: staking
description: Use when creating or operating Streamflow stake pools and reward pools with @streamflow/staking. Apply when the user calls createFundedStakePool, fundRewardPool, clawbackRewards, createContinuousStakePool, stake, claimRewards, requestUnstake, or unstake.
---

# Staking

Eight composable functions in `packages/staking/solana/api/`. Two create pools, one funds an existing pool, one claws back rewards, and four run the stake lifecycle.

```ts
import BN from "bn.js";

import {
  claimRewards,
  clawbackRewards,
  createContinuousStakePool,
  createFundedStakePool,
  fundRewardPool,
  requestUnstake,
  stake,
  unstake,
} from "@streamflow/staking/solana/api";
```

| Goal | Function | Returns |
|---|---|---|
| Create a stake pool with a fixed reward pool and fund it | `createFundedStakePool` | `InstructionGroupsResult` |
| Top up an existing fixed reward pool | `fundRewardPool` | `InstructionGroupsResult` |
| Return rewards from an expired fixed pool | `clawbackRewards` | `InstructionGroupsResult` |
| Create a stake pool with a dynamic reward pool | `createContinuousStakePool` | `IContinuousStakePoolInstructionGroups` |
| Stake tokens | `stake` | `{ instructions }` |
| Claim rewards | `claimRewards` | `{ instructions }` |
| Request unstake | `requestUnstake` | `{ instructions }` |
| Withdraw a stake entry | `unstake` | `{ instructions }` |

## `createFundedStakePool`

```ts
const { instructionGroups, stakePool, rewardPool } = await createFundedStakePool(
  {
    mint: "StakeMint...",
    rewardMint: "RewardMint...",
    maxWeight: new BN(1_000_000_000),
    minDuration: new BN(86_400),
    maxDuration: new BN(31_536_000),
    rewardAmount: new BN(1_000_000),
    rewardPeriod: new BN(86_400),
    amount: new BN(1_000_000_000),
  },
  invoker,
  env,
);
```

`CreateFundedStakePoolParams` extends `CreateStakePoolArgs` without `nonce`, then adds the funding fields:

| Field | Type |
|---|---|
| `mint`, `rewardMint` | `Address` |
| `maxWeight`, `minDuration`, `maxDuration` | `BN` |
| `rewardAmount`, `rewardPeriod` | `BN` |
| `amount` | `BN`, deposited into the reward pool |
| `nonce` | optional `number` |
| `stakePool` | optional `Address`, required when `stakePoolExists` is true |
| `stakePoolExists`, `rewardPoolExists` | optional `boolean` |
| `rewardPoolPermissionless` | optional `boolean`, defaults to true |
| `lastClaimPeriodOpt` | optional `BN \| null`, defaults to null |
| `feeValue` | optional `Address \| null`, defaults to null |
| `tokenProgramId`, `authority` | optional stake pool args |

`CreateStakePoolArgs` also carries optional `permissionless` and `autoUnstake` (`boolean`), optional `freezeStakeMint` (`boolean | null`), and optional `unstakePeriod` (`BN | null`), `maxTotalStakeCumulative` (`BN`), and `expiryTs` (`BN`).

Each group comes from one `prepare*` call and is a separate transaction. Send them in order:

1. Create the stake pool, unless `stakePoolExists` is true.
2. Create the fixed reward pool at nonce 0, unless `rewardPoolExists` is true.
3. Fund the reward pool with `rewardPoolType` fixed.

When `nonce` is omitted, the function looks up a free nonce for the mint through `searchStakePools`.

## `fundRewardPool`

```ts
const { instructionGroups } = await fundRewardPool(
  {
    stakePool: "StakePoolAddress...",
    stakePoolMint: "StakeMint...",
    rewardMint: "RewardMint...",
    nonce: 0,
    amount: new BN(1_000_000_000),
  },
  invoker,
  env,
);
```

This funds an existing fixed reward pool and returns one instruction group. `rewardPoolType` is fixed and is not a param. `feeValue` defaults to null.

## `clawbackRewards`

```ts
const { instructionGroups } = await clawbackRewards(
  {
    stakePool: "StakePoolAddress...",
    stakePoolMint: "StakeMint...",
    rewardMint: "RewardMint...",
    nonce: 0,
  },
  invoker,
  env,
);
```

The function calls `prepareClawbackInstructions(params)` for an expired fixed reward pool and returns one instruction group. `ClawbackRewardsParams` is `ClawbackRewardPoolArgs`, so it takes `stakePool`, `stakePoolMint`, `nonce`, `rewardMint`, and optional `tokenProgramId`.

## `createContinuousStakePool`

This function takes `(params, invoker, client)`. The third argument is a `SolanaStakingClient`, not `env`.

```ts
import BN from "bn.js";

import { SolanaStakingClient } from "@streamflow/staking";
import { createContinuousStakePool } from "@streamflow/staking/solana/api";

const client = new SolanaStakingClient({ clusterUrl: "https://api.mainnet-beta.solana.com" });

const { groups, stakePool, rewardPool, stakeEntry, fundDelegate, fundDelegateTokenAccount } =
  await createContinuousStakePool(
    {
      mint: "StakeMint...",
      rewardMint: "RewardMint...",
      stakePoolNonce: 0,
      minDuration: new BN(86_400),
      maxDuration: new BN(31_536_000),
      fundDelegate: {
        startTs: new BN(1_735_689_600),
        period: new BN(86_400),
        expiryTs: new BN(1_767_225_600),
      },
    },
    invoker,
    client,
  );
```

The result uses `groups`, not `instructionGroups`:

1. Stake pool creation.
2. Dynamic reward pool creation plus the fund delegate.
3. Seed stake of `getBN(1, 0)`.
4. Reward entry for the seed stake.

The result also has `stakePool`, `rewardPool`, `stakeEntry`, `fundDelegate`, and `fundDelegateTokenAccount`. Top up `fundDelegateTokenAccount` later to fund the pool.

The seed stake of 1 raw unit exists because `fund_pool` divides by `total_effective_stake`. Without it the rewards accumulator cannot update and early funding would be unclaimable.

Defaults:

- `maxDuration` defaults to `minDuration`.
- `maxWeight` defaults to `SCALE_PRECISION_FACTOR_BN`.
- `rewardPoolNonce` and `stakeEntryNonce` default to 0.
- `permissionless` defaults to false.
- `stakeTokenProgramId` and `rewardTokenProgramId` default to the SPL token program.

## `stake`

```ts
const { instructions } = await stake(
  {
    stakePool: "StakePoolAddress...",
    stakePoolMint: "StakeMint...",
    amount: new BN(1_000_000),
    duration: new BN(2_592_000),
    rewardPools: [{ mint: "RewardMint...", nonce: 0, rewardPoolType: "fixed" }],
  },
  invoker,
  env,
);
```

`IStakeParams` has `stakePool`, `stakePoolMint`, `amount`, `duration`, optional `nonce`, optional `tokenProgramId`, and optional `rewardPools`.

Each entry in `rewardPools` has `mint`, `nonce`, optional `tokenProgramId`, and optional `rewardPoolType`, which defaults to fixed. The function creates a reward entry for each entry in `rewardPools`.

When `nonce` is omitted, it is the next free stake entry nonce, looked up through `searchStakeEntries` for the stake pool and authority.

The result also includes the token account instructions for the stake pool mint and the stake mint PDA.

## `claimRewards`

```ts
const { instructions } = await claimRewards(
  {
    stakePool: "StakePoolAddress...",
    stakePoolMint: "StakeMint...",
    depositNonce: 0,
    rewardPools: [{ rewardMint: "RewardMint...", rewardPoolNonce: 0, rewardPoolType: "fixed" }],
  },
  invoker,
  env,
);
```

`IClaimRewardsParams` has `stakePool`, `stakePoolMint`, `depositNonce`, `rewardPools`, optional `tokenProgramId`, and optional `allowOwnerOffCurve`.

Each reward pool has `rewardMint`, `rewardPoolNonce`, optional `tokenProgramId`, optional `rewardPoolType`, optional `rewardPool`, optional `governor`, and optional `vote`. `rewardPoolType` defaults to fixed.

A fixed reward pool claim creates the reward entry when none exists, then calls `prepareClaimRewardsInstructions`. A dynamic reward pool claim uses the dynamic program and accepts the pool address directly through `rewardPool`. Both types accept `governor` and `vote`.

## `requestUnstake`

```ts
const { instructions } = await requestUnstake(
  { stakeEntry: "StakeEntryAddress..." },
  invoker,
  env,
);
```

`IRequestUnstakeParams` has one field, `stakeEntry`.

## `unstake`

```ts
const { instructions } = await unstake(
  {
    stakePool: "StakePoolAddress...",
    stakePoolMint: "StakeMint...",
    nonce: 0,
    shouldClose: false,
  },
  invoker,
  env,
);
```

`IUnstakeParams` has `stakePool`, `stakePoolMint`, `nonce`, optional `tokenProgramId`, and optional `shouldClose`. `shouldClose` defaults to false.

## `updateRewardPool`

`updateRewardPool` stays on `SolanaStakingClient`. It updates a reward pool and sends the transaction. Call `client.updateRewardPool({ stakePool, rewardPool, rewardAmount, rewardPeriod }, { invoker })`. `rewardAmount` and `rewardPeriod` accept `BN` or `null`.

Do not wrap it.

## Recipes

- [Claim an airdrop and stake](./recipes/claim-and-stake.md)
- [Withdraw a vesting stream and stake](./recipes/withdraw-and-stake.md)
- [Stake after a swap](./recipes/stake-after-swap.md)
- [Restake principal and rewards](./recipes/restake.md)

Source: `packages/staking/solana/api/`, `packages/staking/solana/types.ts`
