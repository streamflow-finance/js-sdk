import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["evals/**/*.eval.ts"],
    testTimeout: 1_800_000,
    hookTimeout: 120_000,
    // Sequential: bounded API quotas, one in-flight model call at a time.
    fileParallelism: false,
    maxConcurrency: 1,
  },
});
