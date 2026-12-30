import { describe, expect, it } from "vitest";

import { normalizeInvoker } from "../../solana/utils.js";

describe("normalizeInvoker", () => {
  it("rejects a missing publicKey with the presence invariant message", () => {
    expect(() => normalizeInvoker({ publicKey: null })).toThrowError(
      new Error("Assertion failed: Invoker's PublicKey is not available, check passed wallet adapter!"),
    );
  });
});
