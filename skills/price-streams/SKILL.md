---
name: price-streams
description: Use when creating a price-gated lock or a price-scaled vesting schedule with @streamflow/stream. Apply when the user calls createPriceLock or createPriceVesting, or sets oracleType, priceOracle, maxPrice, floorPrice, targetDuration, or maxDuration on an aligned stream.
---

# Price Streams

Composable wrappers over aligned streams in `packages/stream/solana/api/`. Both functions take `(params, invoker, env)` and return `CreateInstructionResult`. Both call `create()`.

```ts
import BN from "bn.js";

import { createPriceLock, createPriceVesting } from "@streamflow/stream/solana/api";
```

`OracleTypeName` is `"none" | "pyth" | "switchboard" | "test"`. `priceOracle` is an Anchor `Address`, so a string or a `PublicKey`.

## Choose the right function

| Goal | Function |
|---|---|
| Tokens stay locked until `unlockDate`, the oracle only gates release | `createPriceLock` |
| Linear vesting, the oracle scales the released percentage | `createPriceVesting` |

Use `createPriceLock` when the tokens stay locked until `unlockDate` and the oracle price only gates release as a price lock. Use `createPriceVesting` when the schedule is linear vesting and the oracle scales the released percentage between `targetDuration` and `maxDuration`.

## `createPriceLock`

```ts
const { instructions, signers } = await createPriceLock(
  {
    recipient: "RecipientWallet...",
    tokenId: "Mint...",
    amount: new BN(1_000_000_000),
    unlockDate: 1_735_689_600,
    name: "Team Lock",
    oracleType: "pyth",
    priceOracle: "PriceFeedAddress...",
    maxPrice: new BN(150_000_000),
    floorPrice: 0,
    expiryTime: 1_767_225_600,
  },
  invoker,
  env,
);
```

`ICreatePriceLockParams` fields:

| Field | Type |
|---|---|
| `recipient`, `tokenId`, `name` | `string` |
| `amount` | `BN` |
| `unlockDate` | `number`, unix seconds |
| `oracleType` | `OracleTypeName` |
| `priceOracle` | `Address` |
| `maxPrice` | `BN` |
| `floorPrice` | optional `number` |
| `expiryTime` | optional `number` |
| `transferableByRecipient` | optional `boolean` |
| `partner` | optional `string` |
| `tokenProgramId` | optional `string \| PublicKey` |

`buildPriceLockParams` spreads `buildLockParams(params)` and then overrides the price fields.

`buildLockParams` sets `start` and `cliff` to `unlockDate`, `period` to 1, `cliffAmount` to `amount`, and `amountPerPeriod` to 1. It sets every cancel, topup, and withdrawal flag to false, and sets `transferableBySender` to false. `transferableByRecipient` defaults to false. It throws when `amount` is less than 1.

The price overrides:

- `minPrice` is `params.maxPrice.subn(1)`.
- `maxPrice` is `params.maxPrice`.
- `minPercentage` is 0.
- `maxPercentage` is 100.
- `oracleType` and `priceOracle` come from the params.
- `floorPrice` is `params.floorPrice ?? 0`.
- When `expiryTime` is set, `expiryTime` is copied and `expiryPercentage` is set to 100.

## `createPriceVesting`

```ts
const { instructions, signers } = await createPriceVesting(
  {
    recipient: "RecipientWallet...",
    tokenId: "Mint...",
    amount: new BN(1_000_000_000_000),
    start: 1_735_689_600,
    period: 86_400,
    name: "Community Vesting",
    duration: 31_536_000,
    targetDuration: 15_552_000,
    maxDuration: 31_536_000,
    oracleType: "pyth",
    priceOracle: "PriceFeedAddress...",
    maxPrice: new BN(150_000_000),
  },
  invoker,
  env,
);
```

`ICreatePriceVestingParams` fields:

| Field | Type |
|---|---|
| `recipient`, `tokenId`, `name` | `string` |
| `amount` | `BN` |
| `start`, `period` | `number` |
| `targetDuration`, `maxDuration` | `number` |
| `oracleType` | `OracleTypeName` |
| `priceOracle` | `Address` |
| `maxPrice` | `BN` |
| `endDate`, `duration` | optional `number`, pass exactly one |
| `cliffAmount`, `amountPerPeriod` | optional `BN` |
| `cancelableBySender`, `canTopup`, `automaticWithdrawal` | optional `boolean` |
| `withdrawalFrequency` | optional `number` |
| `transferableBySender`, `transferableByRecipient` | optional `boolean` |
| `partner` | optional `string` |
| `tokenProgramId` | optional `string \| PublicKey` |

`computeMinPercentage` builds the lower bound:

```
minPercentage = getBN(
  (floor(targetDuration / period) / floor(maxDuration / period)) * 100,
  ALIGNED_PRECISION_FACTOR_POW,
)
```

`ALIGNED_PRECISION_FACTOR_POW` is 9. The function throws when `period` is 0 or less, when `maxDuration` is less than `targetDuration`, or when `floor(maxDuration / period)` is 0 or less.

`buildPriceVestingParams` spreads `buildVestingParams(params)` and then sets `minPrice` to 0, `maxPrice` to `params.maxPrice`, `minPercentage` to the computed `BN`, `maxPercentage` to 100, and copies `oracleType` and `priceOracle`.

`buildVestingParams` sets `cliff` to `start`, `cancelableByRecipient` to false, and defaults the remaining flags to false. `withdrawalFrequency` defaults to `period` when `automaticWithdrawal` is true, and to 0 otherwise. When `amountPerPeriod` is omitted, it computes the value from `amount`, `cliffAmount`, the duration, and `period`.

Duration rules are the ones `create-vesting.ts` enforces. Pass exactly one of `duration` or `endDate`, and the resulting duration must be positive. When `amountPerPeriod` is omitted, `duration` must be at least `period` and `cliffAmount` must be less than `amount`.

## Builder variants

Use the builders when you need the raw params object:

```ts
import { buildPriceLockParams, buildPriceVestingParams } from "@streamflow/stream/solana/api";

const lockData = buildPriceLockParams({ ... });
const vestingData = buildPriceVestingParams({ ... });
```

Source: `packages/stream/solana/api/create-price-lock.ts`, `create-price-vesting.ts`, `create-lock.ts`, `create-vesting.ts`
