import type { PublicKey } from "@solana/web3.js";

const prefix = "Assertion failed";
/**
 * Throws when `condition` is falsy. A function message may return an `Error`, which is thrown as is;
 * string messages are prefixed and must be constant per call site, with variable details in `Error.cause`.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const invariant: (condition: any, message?: string | (() => string | Error)) => asserts condition = (
  condition,
  message,
) => {
  if (condition) {
    return;
  }
  const provided: string | Error | undefined = typeof message === "function" ? message() : message;
  if (provided instanceof Error) {
    throw provided;
  }
  const value: string = provided ? `${prefix}: ${provided}` : prefix;
  throw new Error(value);
};

/**
 * Narrows a wallet-like value to one that has a public key, for callers that pass the signer itself on.
 * Throws when the key is missing. Callers that only need the public key use `normalizeInvoker` instead.
 */
export function assertHasPublicKey<T extends { publicKey?: PublicKey | null }>(
  value: T,
  message?: string | (() => string),
): asserts value is T & { publicKey: PublicKey } {
  invariant(value.publicKey, message ?? "publicKey is missing");
}
