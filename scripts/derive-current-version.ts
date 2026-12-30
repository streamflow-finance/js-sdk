import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

interface Flags {
  event: string;
  ref: string;
  pr: string;
  merged: string;
  inputPr: string;
}

const args = new Map<string, string>();
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 2) {
  const flag = argv[i];
  if (flag === undefined) break;
  args.set(flag, argv[i + 1] ?? "");
}

const flags: Flags = {
  event: args.get("--event") ?? "",
  ref: args.get("--ref") ?? "",
  pr: args.get("--pr") ?? "",
  merged: args.get("--merged") ?? "",
  inputPr: args.get("--input-pr") ?? "",
};

const { version: baseVersion } = JSON.parse(readFileSync("packages/common/package.json", "utf8")) as {
  version: string;
};
const shortSha = execFileSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim();

type Fields = ReadonlyArray<readonly [string, string]>;

const output = (fields: Fields): void => {
  for (const [key, value] of fields) {
    console.log(`${key}=${value}`);
  }
};

const alpha = (prNumber: string): void => {
  output([
    ["release_type", "alpha"],
    ["version", `${baseVersion}-alpha.p${prNumber}.${shortSha}`],
    ["dist_tag", "alpha"],
    ["pr_number", prNumber],
  ]);
};

if (flags.event === "pull_request" && flags.merged === "true") {
  output([
    ["release_type", "stable"],
    ["version", baseVersion],
    ["dist_tag", "latest"],
    ["pr_number", flags.pr],
  ]);
} else if (flags.event === "pull_request") {
  if (flags.ref.startsWith("alpha/")) {
    const message = execFileSync("git", ["log", "-1", "--pretty=%B"], { encoding: "utf8" }).split("\n")[0] ?? "";
    if (!message.includes("[skip alpha]")) {
      alpha(flags.pr);
    } else {
      output([["release_type", "skip"]]);
    }
  } else {
    output([["release_type", "skip"]]);
  }
} else if (flags.event === "workflow_dispatch") {
  if (flags.inputPr) {
    alpha(flags.inputPr);
  } else {
    output([["release_type", "skip"]]);
  }
} else {
  output([["release_type", "skip"]]);
}
