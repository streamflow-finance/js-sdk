import { PublicKey } from "@solana/web3.js";

import { invariant } from "../../lib/assertions.js";

/**
 * Converts a string or PublicKey to a PublicKey object.
 * Throws when the string is not a valid base58 public key; non-string input is returned as is.
 * @param address - The input address as a string or PublicKey.
 * @returns The PublicKey object.
 */
export const pk = (address: string | PublicKey): PublicKey => {
  if (typeof address !== "string") {
    return address;
  }
  try {
    return new PublicKey(address);
  } catch (error) {
    invariant(false, () => new Error("Assertion failed: Invalid public key input", { cause: error }));
  }
};
