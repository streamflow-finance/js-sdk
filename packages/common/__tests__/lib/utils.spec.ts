import BN from "bn.js";
import { describe, expect, test } from "vitest";

import { toBN } from "../../lib/utils.js";

describe("toBN", () => {
  test("converts amounts and passes BN values through", () => {
    expect(toBN(new BN(42)).toString()).toBe("42");
    expect(toBN(42).toString()).toBe("42");
    expect(toBN("42").toString()).toBe("42");
    expect(toBN(123n).toString()).toBe("123");
  });
});
