# @streamflow/staking

Staking pools and reward pools SDK over Anchor programs (stake pool, reward pool, dynamic reward pool, fee manager, governor).

## Where to look

- Client and on-chain methods → `solana/client.ts`
- Types → `solana/types.ts`
- PDAs → `solana/lib/derive-accounts.ts`
- Reward math → `solana/lib/rewards.ts`
- Fee amounts and stake weight → `solana/lib/fee-amounts.ts`, `solana/lib/stake-weight.ts`
- Composable API (`./solana/api`) → `solana/api/`
- IDLs → `solana/descriptor/`

## Gotchas

- Fixed and dynamic reward pools are separate programs; `getRewardProgram(type)` picks `rewardPoolProgram` vs `rewardPoolDynamicProgram`.
- Error translation in `execute()` parses only the `stakePoolProgram` IDL (TODO in client), so errors from other programs pass through untranslated.
- The package root re-exports `constants` as a namespace, while types and helpers are flat wildcard re-exports.
- `programs` exposes every Anchor `Program` instance; individual program IDs can be overridden via client options `programIds`.
