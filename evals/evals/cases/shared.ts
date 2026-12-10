import type { Criteria } from "../../src/harness.js";

const NEUTRAL_PASS = [
  "Explains the result in plain language a developer or user can follow, without marketing adjectives or promotional claims.",
  "Uses only functions, parameters, addresses, dates and URLs present in the skill or task; nothing is invented.",
];

const NEUTRAL_FAIL = [
  "Promotional or marketing language (for example 'seamless', 'powerful', 'best-in-class', hype about the protocol).",
  "Invents a function, parameter, address, decimal value, endpoint or source fact.",
];

/** Adds the language and no-invention requirements every case shares. */
export function withNeutral(criteria: Criteria): Criteria {
  return {
    contract: criteria.contract,
    pass: [...criteria.pass, ...NEUTRAL_PASS],
    fail: [...criteria.fail, ...NEUTRAL_FAIL],
  };
}
