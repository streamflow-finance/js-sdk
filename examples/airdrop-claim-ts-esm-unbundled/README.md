# Airdrop Claim Example (TypeScript + ESM, Unbundled)

This example builds airdrop claim instructions offline with `claimAirdrop` from `@streamflow/distributor/solana/api` and an explicit proof. The explicit proof branch avoids the claimant API call.

## Run

```bash
pnpm install
pnpm build
pnpm verify
pnpm validate-types
```

## Offline mode

`verify` runs against an instance-level stub connection at `http://127.0.0.1:9`. The stub serves a fixed 82 byte SPL Mint fixture with decimals 6 and a minimal `merkleDistributor` account encoded with the program coder and stored at the derived distributor PDA. Claim status lookups return null, and missing ATAs return null so the claim prepends an ATA creation instruction. No network requests are made. Any RPC method without a fixture throws `Offline stub: unexpected RPC <method>`.

To point the example at a live cluster manually, set `RPC_URL`. The stub is skipped and the SDK uses `new Connection(process.env.RPC_URL, "confirmed")`.

```bash
RPC_URL=https://api.devnet.solana.com pnpm verify
```

Live mode needs an existing distributor at the derived PDA; `verify` never sets `RPC_URL`.

## What it checks

- The distributor account fixture decodes with `client.merkleDistributorProgram.coder.accounts.encode`.
- The distributor PDA comes from `getDistributorPda(programId, mint, version)`.
- `claimAirdrop` with `proof`, `amountUnlocked`, and `amountLocked` returns the ATA creation, `newClaim`, and `claimLockedV2` instructions for a program version 1 distributor.
