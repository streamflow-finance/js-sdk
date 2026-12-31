// Prints the version shared by every SDK package; it lives in `packages/common/package.json` (see AGENTS.md).
import { readFileSync } from "node:fs";

const manifest = new URL("../packages/common/package.json", import.meta.url);

process.stdout.write(`${JSON.parse(readFileSync(manifest, "utf8")).version}\n`);
