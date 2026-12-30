# @streamflow/distributor

Merkle-tree token airdrop protocol, covering standard and price-based (aligned) airdrops.

## Where to look

- Shared client logic → `solana/clients/BaseDistributorClient.ts`; standard and aligned clients beside it
- Types → `solana/types.ts`
- PDA and amount helpers → `solana/utils.ts`
- Fees (on-chain and API) → `solana/fees.ts`, `solana/fetchAirdropFee.ts`
- Composable API (`./solana/api`) → `solana/api/`
- IDLs → `solana/descriptor/`

## Gotchas

- The package entry wraps everything in the `StreamflowDistributorSolana` namespace (`export * as ...`); consumers also have `./solana` and `./solana/api` subpaths. Intentional, don't normalize.
- `fetchAirdropFee()` fetches fees from the Streamflow HTTP API, not on-chain.
- Account decoding uses a module-level `decode()` helper, not a client method.
- `"sideEffects": false` is set only here (bundlers may tree-shake module-level code).

## Decisions

- Aligned airdrops use a separate client (`SolanaAlignedDistributorClient`) extending the base; it owns `alignedProxyProgram` and aligned PDA resolution.
