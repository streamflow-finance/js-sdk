# Token Lock Example (TypeScript + ESM, Unbundled)

This example builds a token lock offline with the `@streamflow/stream/solana/api` composable helpers. It exercises `buildLockParams`, `createLock`, `buildTransaction`, `sign`, and `create` with a fixed nonce for the PDA metadata variant described in the [composable APIs docs](../../packages/docs/content/docs/core-concepts/streams/composable-apis/index.mdx).

## Run

```bash
pnpm install
pnpm build
pnpm verify
pnpm validate-types
```

## Offline mode

`verify` runs against an instance-level stub connection at `http://127.0.0.1:9`. The stub answers account lookups from a fixed 82 byte SPL Mint fixture with decimals 6, returns missing ATAs, and returns one fixed blockhash. No network requests are made. Any RPC method without a fixture throws `Offline stub: unexpected RPC <method>`.

To point the example at a live cluster manually, set `RPC_URL`. The stub is skipped and the SDK uses `new Connection(process.env.RPC_URL, "confirmed")`.

```bash
RPC_URL=https://api.devnet.solana.com pnpm verify
```

Live mode needs a funded sender and an existing mint; `verify` never sets `RPC_URL`.

## What it checks

- `buildLockParams` sets a cliff at `unlockDate`, a period of 1, and the lock defaults.
- `createLock` returns instructions, a fresh metadata keypair, and `metadataPubKey`.
- `buildTransaction` builds an unsigned `VersionedTransaction`, and `sign` with only the metadata keypair leaves the sender signature slot empty.
- `create({ ...buildLockParams(params), nonce }, ...)` derives metadata with `deriveStreamMetadataPDA` and needs no extra signer.
