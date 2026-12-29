# Airdrop Creation Example (TypeScript + ESM, Unbundled)

This example builds airdrop creation instructions offline with the `@streamflow/distributor/solana/api` composable helpers. It exercises `buildRecipientsCsv`, `buildAirdropSchedule`, `buildCreateDistributorData`, and `createAirdrop` with an instant schedule and a vested schedule.

## Run

```bash
pnpm install
pnpm build
pnpm verify
pnpm validate-types
```

## Offline mode

`verify` runs against an instance-level stub connection at `http://127.0.0.1:9`. The stub answers account lookups from a fixed 82 byte SPL Mint fixture with decimals 6 and returns one fixed blockhash. No network requests are made. Any RPC method without a fixture throws `Offline stub: unexpected RPC <method>`.

The example does not call `createAirdropTree` because it posts to the Streamflow HTTP API and needs `STREAMFLOW_API_KEY`. The `tree` object is fixed to the `ICreateAirdropTreeResult` shape instead.

To point the example at a live cluster manually, set `RPC_URL`. The stub is skipped and the SDK uses `new Connection(process.env.RPC_URL, "confirmed")`.

```bash
RPC_URL=https://api.devnet.solana.com pnpm verify
```

Live mode needs a funded admin and an existing mint; `verify` never sets `RPC_URL`.

## What it checks

- `buildRecipientsCsv` writes the `pubkey,amount_unlocked,amount_locked,category` header, defaults the category to `Staker`, and keeps an explicit category.
- `buildAirdropSchedule` returns `instant` when start and end match and `vested` otherwise.
- `buildCreateDistributorData` maps the tree fields and maps `instant` to `unlockPeriod: 1`.
- `createAirdrop` returns the derived distributor address and two instructions for each schedule.
