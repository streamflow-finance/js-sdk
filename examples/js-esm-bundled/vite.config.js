import { resolve } from "path";
import { defineConfig } from "vite";
import { nodePolyfills } from "vite-plugin-node-polyfills";

export default defineConfig({
  build: {
    lib: {
      entry: resolve(__dirname, "src/index.js"),
      formats: ["es"],
      fileName: "index",
    },
    outDir: "dist",
    sourcemap: true,
  },
  plugins: [
    nodePolyfills({
      include: ["buffer"],
      globals: { Buffer: false, global: false, process: false },
    }),
  ],
  cacheDir: "dist/.vite",
});
