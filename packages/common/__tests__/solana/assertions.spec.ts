import { PublicKey } from "@solana/web3.js";
import { describe, expect, it } from "vitest";

import { assertHasPublicKey, invariant } from "../../lib/assertions.js";

const captureError = (fn: () => unknown): Error => {
  try {
    fn();
  } catch (error) {
    return error as Error;
  }
  throw new Error("expected function to throw");
};

describe("invariant", () => {
  it("throws an Error returned by a function message as is, without prefix", () => {
    const error = new Error("m", { cause: 1 });
    const thrown = captureError(() => invariant(false, () => error));
    expect(thrown).toBe(error);
    expect(thrown.message).toBe("m");
  });

  it("prefixes string messages and keeps the bare prefix for no message", () => {
    expect(captureError(() => invariant(false, "m")).message).toBe("Assertion failed: m");
    expect(captureError(() => invariant(false)).message).toBe("Assertion failed");
  });
});

describe("assertHasPublicKey", () => {
  it("narrows to a public key and throws the constant message when the key is missing", () => {
    const wallet: { publicKey: PublicKey | null } = { publicKey: new PublicKey("11111111111111111111111111111111") };
    assertHasPublicKey(wallet);
    // Compiles only if the assertion narrowed `wallet`.
    const narrowed: { publicKey: PublicKey } = wallet;
    expect(narrowed.publicKey.equals(wallet.publicKey)).toBe(true);

    const missing = captureError(() => assertHasPublicKey({ publicKey: null }));
    expect(missing.message).toBe("Assertion failed: publicKey is missing");
  });
});
