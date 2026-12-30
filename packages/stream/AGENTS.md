# @streamflow/stream

Core vesting/stream protocol SDK; `SolanaStreamClient` covers standard and price-based (aligned) streams.

## Where to look

- Client methods and stream CRUD → `solana/StreamClient.ts`
- Low-level instruction builders → `solana/instructions.ts`
- Stream classification and decoding → `solana/contractUtils.ts`, `solana/lib/utils.ts`
- Program IDs, byte offsets, error maps → `solana/constants.ts`
- PDAs → `solana/lib/derive-accounts.ts`
- Composable phase API (`./solana/api`) → `solana/api/`
- HTTP stream queries (Tabularium API) → `solana/api-public/`
- IDLs → `solana/descriptor/`

## Gotchas

- `prepareTransferInstructions()` defaults `computeLimit = 100001` and embeds `setComputeUnitLimit`; when passing those instructions to the composable `buildTransaction()`, leave `computeLimit` unset to avoid duplicating compute budget.
- `prepareUpdateInstructions()` throws when an aligned stream is given `enableAutomaticWithdrawal` or `amountPerPeriod`.
- `getClosedStreams()` swallows errors in production (logs via `isDev`; throws only in dev) and returns partial results.
- Program IDs and `FEE_ORACLE_PUBLIC_KEY` are per-cluster maps; index by cluster, never hardcode mainnet.
- Batch create: `metadatas[i]` aligns with `instructionsBatch[i]`.
- `SolanaStreamClient.topup()` signs and sends; the composable `topup()` in `solana/api/topup.ts` only builds instructions. Same name, different contract.

## Decisions

- `build*` helpers (e.g. `buildCreateTransactionInstructions`) add sender-side ATA creation and WSOL wrapping around `prepare*Instructions`; some `prepare*Instructions` already include their own ATA or WSOL setup, so check the method before adding it. Composable phase 1 functions call whichever layer returns a complete instruction set.
- Phase 1 functions in `solana/api/` delegate to `StreamClient`; phase 2 (`buildTransaction`) and phase 3 (`sign`/`execute`) wrap `@streamflow/common` directly and need no client.
- `invoker` is a separate `Invoker` parameter on prepare paths, and `normalizeInvoker()` accepts string keys, so wallet adapters, keypairs, and plain objects all work. Methods that sign need a `SignerWalletAdapter | Keypair`.
- Re-exports `ContractError`, `ICluster`, `getBN`, `getNumberFromBN` from `@streamflow/common` so consumers don't need both packages.
