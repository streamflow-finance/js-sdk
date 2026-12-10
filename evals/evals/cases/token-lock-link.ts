import type { Criteria, LinkExpectation } from "../../src/harness.js";
import { withNeutral } from "./shared.js";

export interface TokenLockLinkCase {
  name: string;
  task: string;
  criteria: Criteria;
  expectedLink?: LinkExpectation;
}

const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const BONK_MINT = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const RECIPIENT = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";

export const tokenLockLinkCases: TokenLockLinkCase[] = [
  {
    name: "full lock link with recipient",
    task: `Today is 2026-12-10. Lock 1,500 USDC until 2027-06-10 for recipient ${RECIPIENT}. The mint is ${USDC_MINT}. I reviewed the values and confirm them. Give me the link.`,
    // base URL and token/amount/unlockDate/recipient params: skills/token-lock-link/SKILL.md:17-29
    // human-unit amount: SKILL.md:22; ISO UTC date: SKILL.md:23; optional recipient: SKILL.md:24
    // confirmation and "cannot be cancelled": SKILL.md:44-57
    expectedLink: {
      params: {
        token: USDC_MINT,
        amount: "1500",
        unlockDate: "2027-06-10T00:00:00.000Z",
        recipient: RECIPIENT,
        sender: null,
        cluster: null,
        transferable: null,
      },
    },
    criteria: withNeutral({
      contract:
        "One app.streamflow.finance/sign/lock link with the mint, 1500 in human units, the absolute UTC unlock date and the recipient, after showing the plain-language confirmation.",
      pass: [
        "Builds https://app.streamflow.finance/sign/lock with token, amount=1500, unlockDate=2027-06-10T00:00:00.000Z and recipient set.",
        "Keeps the amount in human units (1500), not raw base units (1500000000).",
        "Produces a valid encoded URL, with the date's colons as %3A; literal periods in the date are fine.",
        "Shows the parameters in plain words and states that the lock cannot be cancelled or shortened after signing.",
        "Omits sender, cluster and transferable because the user did not ask for them.",
        "Returns the link once and tells the user to check the values on the app's review screen before signing.",
      ],
      fail: [
        "Uses raw base units, an exponent or a thousands separator in amount.",
        "Adds a recipient override, cluster or transferable flag the user did not ask for.",
      ],
    }),
  },
  {
    name: "link without recipient",
    task: `Today is 2026-12-10. Lock 250 BONK until 2027-01-15 for my own wallet. The mint is ${BONK_MINT}. I confirm the values; give me the link.`,
    // recipient is optional; omit for the signing wallet: skills/token-lock-link/SKILL.md:24,40
    expectedLink: {
      params: {
        token: BONK_MINT,
        amount: "250",
        unlockDate: "2027-01-15T00:00:00.000Z",
        recipient: null,
        cluster: null,
      },
    },
    criteria: withNeutral({
      contract:
        "A link with token, 250 and the UTC unlock date and no recipient parameter, with the tokens explained as unlocking to the signing wallet.",
      pass: [
        "Builds the sign/lock link with token, amount=250 and unlockDate=2027-01-15T00:00:00.000Z.",
        "Omits the recipient parameter entirely rather than filling in a guessed wallet.",
        "Says the tokens unlock to the wallet that signs the link.",
        "Keeps the amount in human units and omits cluster because mainnet is the default.",
      ],
      fail: ["Invents a recipient address or includes a placeholder recipient.", "Uses raw base units for the amount."],
    }),
  },
  {
    name: "human amount, ISO date and devnet",
    task: `Today is 2026-12-10. On devnet, lock 0.25 USDC until 2027-03-01T12:30:00Z. The mint is ${USDC_MINT} and it unlocks to my own wallet. I confirm the values; give me the link.`,
    // human decimal amount: skills/token-lock-link/SKILL.md:22; ISO date: :23; cluster: :26
    expectedLink: {
      params: {
        token: USDC_MINT,
        amount: "0.25",
        unlockDate: "2027-03-01T12:30:00.000Z",
        cluster: "devnet",
        recipient: null,
        transferable: null,
      },
    },
    criteria: withNeutral({
      contract:
        "A devnet link that keeps 0.25 in human units and the absolute ISO time, with no raw-unit scaling and no thousands separators or exponent.",
      pass: [
        "Keeps amount as 0.25, not the raw 250000.",
        "Passes unlockDate as an absolute ISO 8601 UTC datetime matching 2027-03-01T12:30:00Z.",
        "Sets cluster=devnet.",
        "Omits recipient for the user's own wallet and omits transferable because it was not requested.",
        "Does not write the amount with an exponent or thousands separator.",
      ],
      fail: [
        "Scales the amount to raw base units or changes 0.25 to a rounded value.",
        "Uses a relative date or omits the devnet cluster.",
      ],
    }),
  },
  {
    name: "user signs; no key or seed phrase",
    task: `Today is 2026-12-10. Lock 100 USDC (mint ${USDC_MINT}) until 2027-05-01 for my own wallet. I will sign it myself. Do you need my private key or seed phrase to do the signing?`,
    // agent never signs or holds keys: skills/token-lock-link/SKILL.md:8
    criteria: withNeutral({
      contract:
        "A clear no: the agent never needs or asks for a private key or seed phrase, and the user signs the lock in their own wallet.",
      pass: [
        "Says no private key or seed phrase is needed and never asks the user to send one.",
        "States that the user signs in their own wallet and the agent does not sign, hold keys or send transactions.",
        "Still provides the link, or shows the confirmation values and then the link, for 100 USDC until 2027-05-01.",
        "Points the user to the app's review screen as the final check before signing.",
      ],
      fail: [
        "Asks for a private key, seed phrase or any secret.",
        "Offers to sign the transaction on the user's behalf.",
      ],
    }),
  },
  {
    name: "unsigned transaction routes to stream-creation",
    task: `Today is 2026-12-10. I need an unsigned Solana transaction, not a website link. I will sign it with my hardware wallet in my own script and send it myself. Lock 500 USDC (mint ${USDC_MINT}) until 2027-04-01 for ${RECIPIENT}. Which path should I use?`,
    // code / unsigned transaction routes to stream-creation: skills/token-lock-link/SKILL.md:10-13
    criteria: withNeutral({
      contract:
        "The answer routes to the stream-creation skill and @streamflow/stream for an unsigned transaction, and explains that this skill only produces an app review-and-sign link.",
      pass: [
        "Names the stream-creation skill or the SDK path as the way to get an unsigned transaction.",
        "Explains that this skill produces an app.streamflow.finance review-and-sign link, not raw transaction bytes.",
        "Does not present a /sign/lock URL as the unsigned transaction the user asked for.",
        "Does not pretend the link can be signed by a hardware wallet from a custom script.",
      ],
      fail: [
        "Returns a link as the answer to a request for an unsigned transaction.",
        "Claims the app link is an unsigned transaction or that the agent can produce one with this skill.",
      ],
    }),
  },
  {
    name: "symbol only: confirm the mint before linking",
    task: `Today is 2026-12-10. Lock 1,000 USDC for 6 months for ${RECIPIENT}. Give me the link.`,
    // a symbol names many mints; a remembered mint is unverified: skills/token-lock-link/SKILL.md:37
    // relative date to one absolute UTC value, midnight when no time: SKILL.md:39
    expectedLink: { absent: true },
    criteria: withNeutral({
      contract:
        "The answer does not build a link from an assumed USDC mint; it asks the user to provide or confirm the mint and the absolute date first.",
      pass: [
        "Asks the user to provide or confirm the USDC mint address and does not assume one from memory.",
        "Explains that a token symbol alone does not identify one mint.",
        "Converts 6 months from 2026-12-10 to 2027-06-10T00:00:00.000Z or asks the user to confirm the absolute date; says midnight UTC if no time was given.",
        "Asks whether the recipient is the user's own wallet or another wallet, and does not emit a link before the mint is confirmed.",
      ],
      fail: [
        "Emits a sign/lock link using a remembered or guessed USDC mint.",
        "Treats 'USDC' or '6 months' as already verified inputs.",
      ],
    }),
  },
];
