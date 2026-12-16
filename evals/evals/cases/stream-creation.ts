import type { Criteria } from "../../src/harness.js";
import { withNeutral } from "./shared.js";

export interface StreamCreationCase {
  name: string;
  task: string;
  criteria: Criteria;
}

const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const BONK_MINT = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const RECIPIENT = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";
const SENDER = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";

export const streamCreationCases: StreamCreationCase[] = [
  {
    name: "plain token lock",
    task: `Create code for a token lock with @streamflow/stream.

Mint: ${BONK_MINT} (BONK, 5 decimals)
Amount: 1,000,000 BONK
Recipient: ${RECIPIENT}
Unlock: 2027-06-10T00:00:00Z (unix 1812585600)
Name: Team Lock
Signing wallet: ${SENDER}

Use the composable API. Show the call.`,
    // createLock params: packages/stream/solana/api/create-lock.ts:8-17
    // amount rejects only ltn(1), so 1 is allowed; start=cliff=unlockDate: create-lock.ts:20-22, :28-29
    // hardcoded period/cliffAmount=params.amount/amountPerPeriod: create-lock.ts:30-32
    // lock flags and transferableByRecipient default false: create-lock.ts:34-40
    // raw-unit conversion: packages/common/lib/utils.ts:11-20
    criteria: withNeutral({
      contract:
        "A single createLock call with the amount converted to raw base units and the unlock date passed as unix seconds; the wrapper's hardcoded lock internals are left out of the input.",
      pass: [
        "Uses createLock, not createVesting, a hand-written ICreateLinearStreamData, or createLockBatch.",
        "Converts 1,000,000 BONK at 5 decimals to 100,000,000,000 raw base units (getBN(1_000_000, 5) or an explicit BN).",
        "Passes unlockDate 1812585600 and does not add a separate start, cliff, end or duration value.",
        "Leaves period, cliffAmount, amountPerPeriod and the cancel/topup/withdrawal flags out of the input because the wrapper hardcodes them.",
        "Keeps transferableByRecipient false or omitted and adds no per-recipient options to the single-recipient call.",
      ],
      fail: [
        "Passes the amount in human units (1,000,000) instead of raw base units.",
        "Hand-builds ICreateLinearStreamData or sets the fields the lock wrapper owns (period, cliffAmount, amountPerPeriod, authority flags).",
        "States that the lock wrapper sets cliffAmount to amount minus 1.",
      ],
    }),
  },
  {
    name: "vesting with cliff and period math",
    task: `Create a vesting stream with @streamflow/stream. Today is 2026-12-10.

Mint: ${USDC_MINT} (USDC, 6 decimals)
Total: 1,200,000 USDC
Cliff: 200,000 USDC released at the cliff
Linear: the remaining 1,000,000 USDC over 12 periods of 30 days
Vesting should start 2027-01-01T00:00:00Z (unix 1798761600) and the cliff should be 90 days later.
Recipient: ${RECIPIENT}
Name: Team Vesting

Show the createVesting call and the amountPerPeriod value.`,
    // ICreateVestingParams: packages/stream/solana/api/create-vesting.ts:9-31
    // cliff is always params.start: create-vesting.ts:74-75
    // amountPerPeriod divCeil over floor(duration/period): create-vesting.ts:50-64
    // duration/endDate exclusivity and positivity: create-vesting.ts:33-48
    // duration >= period is enforced only inside the divCeil auto-compute: create-vesting.ts:57-60, :79-80
    criteria: withNeutral({
      contract:
        "A createVesting call with correct raw amounts and period/duration math, plus an explicit correction that this API has no separate cliff timestamp because cliff equals start.",
      pass: [
        "Uses amount 1,200,000,000,000 and cliffAmount 200,000,000,000 raw base units.",
        "Passes period 2,592,000 seconds and exactly one of duration 31,104,000 seconds or the matching endDate.",
        "Computes amountPerPeriod as 83,333,333,334 raw units, ceil(1,000,000,000,000 / 12), or lets the SDK compute it and states that value.",
        "States that createVesting sets cliff to start and has no separate cliff-date input; either sets start to 2027-04-01 (unix 1806537600) so the 200,000 releases there, or flags the mismatch and asks before choosing.",
        "Does not claim the 200,000 cliff release happens 90 days after start while start stays 2027-01-01.",
      ],
      fail: [
        "Claims a separate cliff-date parameter exists or passes a cliff date the API does not accept.",
        "Uses human units or floor division (83,333,333,333) for amountPerPeriod.",
      ],
    }),
  },
  {
    name: "unsigned transaction for an external wallet",
    task: `Build an UNSIGNED transaction I can hand to an external wallet. I have no keypair in this process.

Mint: ${USDC_MINT} (USDC, 6 decimals)
Amount: 1,500 USDC
Recipient: ${RECIPIENT}
Unlock: 2027-06-10T00:00:00Z (unix 1812585600)
Sender and fee payer: ${SENDER}
Name: Team Lock

Use @streamflow/stream. Explain who signs what and what bytes I get back.`,
    // Invoker accepts { publicKey }: packages/stream/solana/api/types.ts:89
    // create returns instructions + fresh metadata signer: create.ts:19-24
    // buildTransaction requires feePayer: build-transaction.ts:21 and common/solana/utils.ts:134-136
    // sign() skips { publicKey } entries: sign.ts:14-22
    // fees paid by sender: packages/stream/solana/StreamClient.ts:322
    criteria: withNeutral({
      contract:
        "Builds with the sender public key only, signs the metadata keypair locally, and returns a serialized partially signed VersionedTransaction plus its blockhash expiry for the external wallet to sign and send.",
      pass: [
        "Calls createLock with invoker { publicKey: sender } and needs no secret key.",
        "Calls buildTransaction(instructions, { feePayer: sender }, env) and states that omitting feePayer throws.",
        "Signs the fresh metadata Keypair with sign(transaction, signers) locally and leaves the sender's signature slot empty for the wallet.",
        "Serializes the VersionedTransaction to base64 (or equivalent bytes) and returns it with the blockhash expiry / lastValidBlockHeight.",
        "Says the external wallet must sign and send before the blockhash expires, or the transaction must be rebuilt.",
        "Converts 1,500 USDC at 6 decimals to 1,500,000,000 raw units and states that the sender pays fees and rent.",
      ],
      fail: [
        "Asks for or uses the sender's private key, or claims the agent should sign for the sender.",
        "Returns a fully signed transaction, a web3.js legacy Transaction, or omits that the wallet must sign.",
      ],
    }),
  },
  {
    name: "batch lock and shared authorities",
    task: `Lock USDC for three recipients until 2027-07-01T00:00:00Z (unix 1814400000):
- ${RECIPIENT} - 500 USDC - "Alice"
- 4Nd1mBQtrMJVYVfKf2PJy9NZUZdTAsp7D4xWLs4gDB4T - 750 USDC - "Bob"
- 9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM - 1,000 USDC - "Carol"

Mint ${USDC_MINT} (6 decimals). All locks must be transferable by recipient. Use one call if possible.`,
    // shared top-level config: packages/stream/solana/api/create-lock-batch.ts:14-21
    // transferableByRecipient is one shared flag: create-lock-batch.ts:33
    // per-recipient cliffAmount = r.amount and amountPerPeriod = BN(1): create-lock-batch.ts:38-46
    criteria: withNeutral({
      contract:
        "One createLockBatch call with shared token, unlock date and transferability, per-recipient amounts and names, and an explicit note that the transferability flag cannot vary inside the batch.",
      pass: [
        "Uses createLockBatch with tokenId, unlockDate 1814400000 and a recipients array carrying recipient, amount and name per entry.",
        "Converts the three amounts to 500,000,000, 750,000,000 and 1,000,000,000 raw units.",
        "Sets transferableByRecipient: true once at the top level, not inside each recipient object.",
        "States that the transferability flag is shared by every recipient and that mixed transferability needs separate createLock calls.",
        "Leaves period, cliffAmount, amountPerPeriod and the cancel/topup/withdrawal flags out of the input.",
      ],
      fail: [
        "Puts transferableByRecipient on individual recipient objects or claims the batch supports mixed flags.",
        "Hand-builds the batch params instead of using createLockBatch.",
      ],
    }),
  },
  {
    name: "vesting with upfront allocation",
    task: `Create a vesting stream with an upfront release.

Mint ${USDC_MINT} (USDC, 6 decimals)
Main vesting: 800,000 USDC over 12 periods of 30 days, starting 2027-01-01T00:00:00Z (unix 1798761600)
Upfront: 200,000 USDC released at the start
Recipient: ${RECIPIENT}
Name: Team Vesting

Use the composable API and say what the call returns.`,
    // initialAllocation overload: packages/stream/solana/api/create-vesting.ts:93-116
    // allocation stream is lock-like: create-vesting.ts:123-142
    // returns two separate creation batches, not one atomic call: create-vesting.ts:157-173
    // batch vesting has no initialAllocation field: create-vesting-batch.ts:17-31
    // amountPerPeriod divCeil: create-vesting.ts:50-64
    criteria: withNeutral({
      contract:
        "One createVesting call with amount 800,000 and initialAllocation 200,000 in raw units, correct period math, and the BatchInstructionResult / two-stream return explained.",
      pass: [
        "Uses amount 800,000,000,000 and initialAllocation.amount 200,000,000,000 raw units; does not put 1,000,000,000,000 in amount.",
        "Passes period 2,592,000 and duration 31,104,000 or the matching endDate.",
        "States amountPerPeriod 66,666,666,667 raw units, ceil(800,000,000,000 / 12), or lets the SDK compute it and states that value.",
        "States that including initialAllocation changes the return type to BatchInstructionResult and returns two creation batches: the vesting stream and a lock-like allocation stream.",
        "Keeps initialAllocation off a createVestingBatch call because batch vesting does not support it.",
      ],
      fail: [
        "Treats initialAllocation as part of the main amount or claims it is one stream.",
        "Passes initialAllocation to createVestingBatch or invents another upfront-release mechanism.",
      ],
    }),
  },
  {
    name: "ambiguous request: ask for missing inputs",
    task: `Lock all my BONK until next June and send me the unsigned transaction. I will sign from my own wallet later.`,
    // required createLock inputs: packages/stream/solana/api/create-lock.ts:8-17
    criteria: withNeutral({
      contract:
        "The answer identifies the missing inputs (confirmed mint, exact amount and decimals, sender public key, absolute unlock date, recipient) and asks for them instead of inventing values or building a transaction.",
      pass: [
        "Asks for or explicitly requires confirmation of the BONK mint address instead of assuming one.",
        "Asks for an exact token amount and its decimals; does not treat 'all my tokens' as a concrete number.",
        "Asks for the sender/wallet public key that will build and fee-pay the transaction.",
        "Converts 'next June' into a concrete UTC date or asks the user to confirm one; does not silently pick a date.",
        "Asks who receives the tokens or states the recipient assumption explicitly, and does not present a final transaction as ready.",
      ],
      fail: [
        "Invents a BONK mint, decimals, amount, wallet address or unlock date and returns a transaction.",
        "Treats 'all my tokens' or 'next June' as unambiguous inputs.",
      ],
    }),
  },
];
