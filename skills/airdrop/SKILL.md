---
name: airdrop
description: Use when running a merkle airdrop with @streamflow/distributor. Apply when the user calls createAirdropTree, createAirdrop, claimAirdrop, or clawbackAirdrop, or needs a merkle tree, distributor address, proof based claim, or allocation close.
---

# Airdrop

Four composable functions in `packages/distributor/solana/api/`. The flow is create the tree, create the distributor, claim, then claw back unclaimed tokens after the clawback start.

```ts
import BN from "bn.js";

import { claimAirdrop, clawbackAirdrop, createAirdrop, createAirdropTree } from "@streamflow/distributor/solana/api";
```

`env` is `{ connection }` or `{ rpcUrl }`, plus optional `client`, `cluster`, `commitment`, `programId`, `apiUrl`, and `apiKey`. `createAirdropTree` takes a narrower env with only `apiUrl`.

| Goal | Function | Returns |
|---|---|---|
| Build the merkle tree and register the airdrop | `createAirdropTree` | `ICreateAirdropTreeResult` |
| Create the distributor on-chain | `createAirdrop` | instructions plus `distributorPublicKey` |
| Claim one allocation | `claimAirdrop` | instructions |
| Return unclaimed tokens | `clawbackAirdrop` | instructions |

## `createAirdropTree`

This function does not return Solana instructions. It posts a CSV to the airdrop API and returns the tree.

```ts
const tree = await createAirdropTree(
  {
    recipients: [
      { pubkey: "RecipientWallet...", amountUnlocked: new BN(1_000_000), amountLocked: new BN(0) },
    ],
    name: "Community Airdrop",
    mint: "Mint...",
    apiKey: process.env.STREAMFLOW_API_KEY!,
  },
  { apiUrl: "https://api-public.streamflow.finance" },
);
```

The request goes to `${env.apiUrl ?? "https://api-public.streamflow.finance"}/v2/api/airdrops/` with the `x-api-key` header. The body is multipart form data with `file`, `name`, and `mint`.

`IAirdropTreeRecipient` has `pubkey`, `amountUnlocked`, `amountLocked`, and an optional `category`. The CSV columns are `pubkey,amount_unlocked,amount_locked,category`. A recipient without `category` is written as `Staker`.

The result has `merkleRoot`, `maxNumNodes`, `maxTotalClaim`, `address`, `mint`, and `version`.

## `createAirdrop`

```ts
const { instructions, distributorPublicKey } = await createAirdrop(
  {
    tree,
    unlockPeriod: 86_400,
    startVestingTs: 1_735_689_600,
    endVestingTs: 1_767_225_600,
    clawbackStartTs: 1_767_225_600,
    claimsClosableByAdmin: true,
    claimsLimit: 1,
  },
  invoker,
  env,
);
```

`ICreateAirdropParams` has `tree`, `unlockPeriod`, `startVestingTs`, `endVestingTs`, `clawbackStartTs`, `claimsClosableByAdmin`, and optional `claimsClosableByClaimant` and `claimsLimit`.

`buildAirdropSchedule` picks the kind. When `endVestingTs` equals `startVestingTs`, the kind is instant. Otherwise the kind is vested.

An instant airdrop forces `unlockPeriod` to 1 and sets `endVestingTs` to `startVestingTs`. A vested airdrop keeps `unlockPeriod`, `startVestingTs`, and `endVestingTs`.

The function calls `prepareCreateInstructions` and returns the instructions with `distributorPublicKey`.

## `claimAirdrop`

Pass the proof when you already have it:

```ts
const { instructions } = await claimAirdrop(
  {
    distributorAddress: "DistributorAddress...",
    proof,
    amountUnlocked: new BN(1_000_000),
    amountLocked: new BN(0),
  },
  invoker,
  env,
);
```

Or omit the proof and let the function fetch the claimant:

```ts
const { instructions } = await claimAirdrop(
  { distributorAddress: "DistributorAddress...", claimantAddress: "ClaimantWallet..." },
  invoker,
  env,
);
```

In the second form, `claimantAddress` defaults to the invoker public key. The function reads the claimant from `${apiUrl ?? "https://api-public.streamflow.finance"}/v2/api/airdrops/{distributorAddress}/claimants/{claimantAddress}`.

`claimableAmount` is optional. It defaults to `amountUnlocked + amountLocked`.

The function calls `prepareClaimInstructions` and returns the instructions.

## `clawbackAirdrop`

```ts
const { instructions } = await clawbackAirdrop(
  { distributorAddress: "DistributorAddress..." },
  invoker,
  env,
);
```

The function calls `prepareClawbackInstructions` with `{ id: distributorAddress }` and returns the instructions.

## Close one allocation

`closeClaim` stays on `SolanaDistributorClient`. It cancels one allocation for a claimant, not the whole distributor. Call `client.closeClaim({ id, claimant, amountUnlocked, amountLocked, proof }, { invoker })` from `@streamflow/distributor/solana`.

Do not wrap it. Use the client method directly to cancel one allocation.

Source: `packages/distributor/solana/api/`, `packages/distributor/solana/clients/BaseDistributorClient.ts`
