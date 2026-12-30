# @streamflow/common

Foundation package: shared types, Solana transaction lifecycle, BN utilities. All other packages depend on it.

## Where to look

- Shared types/interfaces → `solana/types.ts`
- Solana tx pipeline, ATA helpers, send throttling → `solana/utils.ts`
- Pure utilities (BN helpers, assertions, `httpError`, `isDev`) → `lib/`
- Transaction/compute estimation → `solana/lib/estimate.ts`
- RPC helpers (priority fee, compute limit) → `solana/rpc/`; the root entry does not export them, import from `@streamflow/common/rpc`
- Partner Oracle IDL → `solana/descriptor/`
- Public-key normalization → `solana/lib/public-key.ts`

## Gotchas

- `solana/rpc/priority-fee-estimate/general.ts` exports are deprecated; use `percentile.ts` (`priorityFeeEstimationPercentile`).
- `prepareBaseInstructions` ignores function-valued `computePrice`/`computeLimit`; resolve estimators first via `createAndEstimateTransaction` (used by staking and distributor writes). `buildTransaction` likewise applies only numeric values.
- `isDev` is true only when `NODE_ENV` is `development` (or `import.meta.env.DEV`); stream uses it to decide throw vs `console.warn`.
- `pk()` throws `Assertion failed: Invalid public key input` (web3.js error in `cause`) on an invalid string.
