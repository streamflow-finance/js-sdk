# Advanced: Lock vs Vesting — Protocol-Level Differences

Deep reference on how lock and vesting params differ at the protocol and on-chain classification level. Useful when reasoning about why the SDK defaults are what they are, or when working directly with `ICreateMultipleStreamData` below the composable wrappers.

---

## StreamType and fee tiers

| | Lock | Vesting |
|---|---|---|
| `StreamType` | `StreamType.Lock` | `StreamType.Vesting` |
| Effect | Determines lock fee tier | Determines vesting fee tier |

---

## Core semantic difference

**Lock = "all-at-once" release**
`cliffAmount = total`, `amountPerPeriod = BN(1)`, `period = 1` — the whole amount is unlocked at the cliff timestamp (which equals `start`). One instant release point.

**Vesting = "gradual" release**
`amountPerPeriod = divCeil(remaining, periods)`, real configurable `period`, optional cliff, optional initial allocation as a separate bundled stream.

---

## Parameter-by-parameter diff

| Parameter | Lock | Vesting |
|---|---|---|
| `period` | `1` (synthetic) | user-configurable |
| `cliff` | `= start` | `= start` — same |
| `cancelableBySender` | always `false` | user-controlled |
| `cancelableByRecipient` | always `false` | always `false` — same |
| `automaticWithdrawal` | always `false` | user-controlled; `false` for dynamic/price type |
| `withdrawalFrequency` | `0` | `period` when auto-withdrawal on, else `0` |
| `canTopup` | always `false` | user-controlled in `createVesting`, default `false`; always `false` in `createVestingBatch` |
| `transferableBySender` | always `false` | user-controlled |
| `transferableByRecipient` | configurable | user-controlled |
| `amountPerPeriod` | `BN(1)` (non-zero, unused) | `divCeil(remaining, periods)` |
| `cliffAmount` (recipient) | `amount` | from user input or `BN(0)` |

---

## `isTokenLock()` classification criteria

`isTokenLock()` returns `false` as soon as any of these is `true`:
- `canTopup`
- `automaticWithdrawal`
- `cancelableBySender`
- `cancelableByRecipient`
- `transferableBySender`

With all five false, a stream is a lock when either holds:
- it is a dynamic lock: `minPrice > 0`, `maxPrice - minPrice <= 1`, `minPercentage === 0`, `maxPercentage === 100`; or
- `cliffAmount >= depositedAmount - 1` and, when both `cliff` and `end` are set, `end - cliff <= 1` second.

`isVesting()` negates only those two conditions: it is `true` when `cliffAmount` is not within 1 of `depositedAmount` and the stream is not a dynamic lock. So a vesting whose `cliffAmount` is within 1 of `amount` is neither a lock (when its `end - cliff` gap is larger than 1 second) nor a vesting by `isVesting()`.

---

## Initial allocation (vesting-only)

A second lock-like stream bundled with the main vesting stream for upfront token release:

- `period: 1`, `canTopup: false`, `automaticWithdrawal: false`
- `cliffAmount: initialAllocationAmount - BN(2)` and `amountPerPeriod: BN(2)` — the 2-unit gap keeps `cliffAmount >= depositedAmount - 1` false, so the stream is not classified as a lock
- `cancelableBySender` mirrors the main vesting stream

The SDK's `createVesting` with `initialAllocation` calls `buildCreateTransactionInstructions` twice (in parallel), then combines setup instructions and creates two separate `creationBatches`.

---

## Dynamic / price-triggered streams (out of scope for composable API)

The composable wrappers (`createLock`, `createVesting`, etc.) only support **linear** streams. Dynamic/price-triggered variants require additional `minPrice`, `maxPrice`, `oracleType` fields and must be constructed directly via `SolanaStreamClient`.

| | Dynamic lock | Price vesting |
|---|---|---|
| `minPrice` | `maxPrice - 1` | `0` |
| `minPercentage` | `0` (hardcoded) | `(releases / releasesAtMax) × 100` |
| `vestingDuration` | `1` (synthetic) | `counter × period` (real) |
