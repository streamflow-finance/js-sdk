import { Keypair } from "@solana/web3.js";
import { describe, expect, it } from "vitest";

import { pk } from "../../solana/lib/public-key.js";

const captureError = (fn: () => unknown): Error => {
  try {
    fn();
  } catch (error) {
    return error as Error;
  }
  throw new Error("expected function to throw");
};

describe("pk", () => {
  it("throws a constant invariant message with cause for invalid strings", () => {
    const invalid = captureError(() => pk("abc"));
    expect(invalid.message).toBe("Assertion failed: Invalid public key input");
    expect(invalid.cause).toBeInstanceOf(Error);

    const empty = captureError(() => pk(""));
    expect(empty.message).toBe("Assertion failed: Invalid public key input");
    expect(empty.cause).toBeInstanceOf(Error);
  });

  it("returns the same PublicKey reference for PublicKey input", () => {
    const key = Keypair.generate().publicKey;
    const result = pk(key);
    expect(result).toBe(key);
    expect(result.equals(key)).toBe(true);
  });
});
