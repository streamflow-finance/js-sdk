import { describe, expect, it } from "vitest";

import { invariant } from "../../lib/assertions.js";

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
