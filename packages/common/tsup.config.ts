import { defineConfig } from "tsup";

import { createPackageConfig } from "../../tsup.config.base.js";

export default defineConfig((options) =>
  createPackageConfig({
    external: ["@solana/kit"],
    entry: {
      index: "index.ts",
      "solana/index": "solana/index.ts",
      "solana/kit/index": "solana/kit/index.ts",
      "solana/rpc/index": "solana/rpc/index.ts",
    },
  })(options),
);
