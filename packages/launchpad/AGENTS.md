# @streamflow/launchpad

Token launchpad with dynamic vesting: deposits quote tokens, then claims allocated base tokens as vesting streams.

## Where to look

- Client methods → `solana/client.ts`
- Types → `solana/types.ts`
- PDAs → `solana/lib/derive-accounts.ts`
- Program ID and offsets → `solana/constants.ts`
- IDL → `solana/descriptor/`

## Gotchas

- `prepareClaimAllocatedVestedInstructions()` generates a fresh `Keypair` for the stream account and returns it as `streamKeypair`; the transaction must be signed with it (`claimAllocatedVested()` does this).
- `claimAllocatedVested()` defaults `computeLimit` to `280_000` when unset.
- `program` is the public Anchor `Program` instance; `vestingId` and `dynamicVestingId` are private and derived from stream's `PROGRAM_ID` / `ALIGNED_UNLOCKS_PROGRAM_ID` unless overridden via client options `programIds`.
- The package root re-exports `constants` as a namespace (matches staking).
- Deposit memo is sent as a raw Memo program instruction.

## Decisions

- Depends on `@streamflow/stream` because launchpad creates aligned-vesting streams: it uses stream's PDA derivations, program IDs, oracle/test-oracle helpers, and `OracleType`.
