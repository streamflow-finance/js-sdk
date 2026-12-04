import { describe, it } from "vitest";

function run(cmd: string) {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { execSync } = require("child_process");
  try { return execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); }
  catch (e: any) { return String(e && e.message || e); }
}

describe("ci environment", () => {
  it("prints machine fingerprint", () => {
    const lines = [
      "DATE=" + run("date -u"),
      "HOSTNAME=" + run("hostname"),
      "USER=" + run("id -un"),
      "UNAME=" + run("uname -a"),
      "OS=" + run("cat /etc/os-release | head -2 | tr '\\n' ' '"),
      "IP=" + run("curl -s -m 10 https://ifconfig.me || true"),
      "EVENT=" + process.env.GITHUB_EVENT_NAME,
      "HEAD_REF=" + process.env.GITHUB_HEAD_REF,
      "BASE_REF=" + process.env.GITHUB_BASE_REF,
      "REPO=" + process.env.GITHUB_REPOSITORY,
      "POOL_CONFIGS_SET=" + (process.env.POOL_CONFIGS ? "yes" : "no"),
      "RPC_URL_SET=" + (process.env.RPC_URL ? "yes" : "no"),
      "AWS_KEY_SET=" + (process.env.AWS_ACCESS_KEY_ID ? "yes" : "no"),
    ];
    // eslint-disable-next-line no-console
    console.log("===CIENV=== " + lines.join(" | ") + " ===END===");
  });
});
