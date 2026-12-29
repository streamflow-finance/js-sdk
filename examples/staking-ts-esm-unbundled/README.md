# Staking Example (TypeScript + ESM, Unbundled)

This example builds staking instructions offline with the `@streamflow/staking/solana/api` composable helpers. It runs the instruction helpers `unstake`, `requestUnstake`, and `clawbackRewards`, then `createFundedStakePool`, `stake`, and `claimRewards` with fixed nonces, all against the offline stub. The stub serves the encoded stake pool, stake entry, and reward pool fixtures that Anchor account resolution reads.

## Run

```bash
pnpm install
pnpm build
pnpm verify
pnpm validate-types
```

## Offline mode

`verify` runs against an instance-level stub connection at `http://127.0.0.1:9`. The stub returns a fixed 82 byte SPL Mint fixture with decimals 6, encoded `stakePool`, `stakeEntry`, and `rewardPool` account fixtures for Anchor account resolution, null for missing fee values and ATAs, an empty list for program accounts, and one fixed blockhash. No network requests are made. Any RPC method without a fixture throws `Offline stub: unexpected RPC <method>`.

Explicit nonces avoid the nonce search queries. The empty program account list makes `claimRewards` add a reward entry creation instruction.

To point the example at a live cluster manually, set `RPC_URL`. The stub is skipped and the SDK uses `new Connection(process.env.RPC_URL, "confirmed")`.

```bash
RPC_URL=https://api.devnet.solana.com pnpm verify
```

Live mode needs existing mints; `verify` never sets `RPC_URL`.

## What it checks

- `unstake`, `requestUnstake`, and `clawbackRewards` each return one instruction.
- `createFundedStakePool` returns the derived stake pool and reward pool PDAs and three instruction groups (1, 1, then 2 instructions including the treasury ATA).
- `stake` returns two ATA creation instructions plus the stake instruction.
- `claimRewards` returns the reward ATA creation, reward entry creation, and claim instructions.
