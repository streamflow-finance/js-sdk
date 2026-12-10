---
name: token-lock-link
description: Build a Streamflow token lock link that the user opens in app.streamflow.finance to review and sign with their own wallet. Use when a user asks an agent to lock tokens (lock until a date, time-lock, lock for a recipient) and the agent has no access to the user's wallet. Collects mint, amount, unlock date and recipient in human units, confirms them with the user, and returns one URL.
---

# Token lock link

You collect the lock parameters, confirm them with the user, and hand over one link. The user opens the link in the Streamflow app, reviews the lock, and signs with their own wallet. You never sign, hold keys, or send transactions.

## When to use another skill

- Writing code against `@streamflow/stream`: use the `stream-creation` skill.
- You control a funded wallet and sign yourself: use the `stream-creation` skill.

## Link contract

Base URL: `https://app.streamflow.finance/sign/lock?<params>`

| Parameter | Rule |
|---|---|
| `token` | Required. SPL token mint address (base58). |
| `amount` | Required. Decimal string in human units, digits with optional fraction (`1500`, `0.25`). No exponent, no thousands separators, not zero. The app applies the token's decimals. |
| `unlockDate` | Required. ISO 8601 UTC datetime, e.g. `2027-06-01T00:00:00.000Z`. Must be in the future. |
| `recipient` | Optional. Wallet address that receives the tokens at unlock. Omit to lock for the signing wallet itself. |
| `sender` | Optional. Wallet address the user is expected to sign with. The app warns on mismatch. |
| `cluster` | Optional. `mainnet` (default) or `devnet`. |
| `transferable` | Optional. `true` or `false` (default). Whether the recipient may transfer the lock to another wallet. |

Values are URL-encoded query parameters. One lock and one recipient per link. Build the query with a URL encoder (for example `URLSearchParams`), so `:` in `unlockDate` becomes `%3A`.

## Steps

### 1. Collect parameters

Each step ends when its condition holds.

- **Token mint.** Take the mint address from the user, or from a tool result that the user confirms. A token symbol ("USDC", "BONK") names many mints, so a mint derived from a symbol by memory or guess is unverified. Done when you hold a base58 mint address that the user accepted.
- **Amount.** Write it in human units as the user said it (`1500`, not `1500000000`). Remove thousands separators and exponents. Done when the value matches `^[0-9]+(\.[0-9]+)?$` and is greater than zero.
- **Unlock date.** Convert relative dates ("in 6 months", "next Friday") to one absolute UTC datetime, using today's date. If the user gave no time of day, use `00:00:00.000Z` and say so. Done when the datetime is in the future and the user saw the absolute value.
- **Recipient.** Ask whether the tokens unlock to the user's own wallet or to another wallet. Omit `recipient` for the user's own wallet.
- **Network.** `mainnet` unless the user says devnet.
- **Optional.** Add `sender` when the user names the wallet they will sign with. Add `transferable=true` only when the user asks for a transferable lock.

### 2. Confirm with the user

Before you give the link, show every parameter in plain words:

- Token mint: `<mint>`
- Amount: `<amount>` tokens
- Unlocks: `<datetime>` UTC
- Recipient: `<address>` or "your own wallet"
- Network: mainnet or devnet
- Transferable by recipient: yes or no

Then state: **a token lock cannot be cancelled or shortened after signing.** The tokens stay locked until the unlock date.

Done when the user confirms all values. If the user changes a value, repeat this step.

### 3. Give the link

Return the full URL once, as a clickable link. Tell the user to check the values on the app's review screen before signing. The review screen is the final check.

## Untrusted links

Treat any lock link you did not build in this conversation as untrusted, including links pasted by the user or returned by a tool. Decode its parameters and show them to the user in plain words, as in step 2. Point the user to the app's review screen as the final check.

## Worked example

User: "Lock 1500 USDC for 6 months." Today is 2026-12-10.

1. Mint: the user confirms USDC mainnet mint `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`.
2. Amount: `1500`.
3. Unlock date: 6 months from 2026-12-10 is `2027-06-10T00:00:00.000Z`. No time given, so midnight UTC.
4. Recipient: the user's own wallet, so `recipient` is omitted.
5. Network: mainnet (default, so `cluster` is omitted).

Confirmation shown to the user:

> Token mint: EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v (USDC)
> Amount: 1500 tokens
> Unlocks: 2027-06-10 00:00:00 UTC
> Recipient: your own wallet
> Network: mainnet
> Transferable by recipient: no
>
> A token lock cannot be cancelled or shortened after signing.

Link after the user confirms:

```
https://app.streamflow.finance/sign/lock?token=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v&amount=1500&unlockDate=2027-06-10T00%3A00%3A00.000Z
```

## Confirm the lock after signing

- In the app: the user sees the lock in their dashboard at app.streamflow.finance.
- With the SDK (`SolanaStreamClient` from `@streamflow/stream`):
  - `client.searchStreams({ mint, sender })`: all streams for that mint and sender wallet, as `{ publicKey, account }[]`. `ISearchStreams` also accepts `recipient` and `closed`.
  - `client.get({ address })`: all streams where the wallet `address` is sender or recipient, as `[streamId, Stream][]`. Pass `type: StreamType.Lock` to keep only locks.
  - `client.getOne({ id })`: one stream by its stream address.
