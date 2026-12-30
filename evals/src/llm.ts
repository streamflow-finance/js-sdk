import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { callPi } from "./pi.js";

/**
 * One model-call seam for SUT and judge. The model string picks the backend:
 *   claude/<model>             -> Claude Code CLI (`claude -p`), isolated: no tools, settings, MCP, skills
 *   opencode/<provider>/<model> -> `opencode run` (e.g. opencode/opencode-go/deepseek-v4.1-flash)
 *   anything else              -> pi CLI (provider/model)
 */
export interface ModelCall {
  model: string;
  system?: string;
  prompt: string;
  timeoutMs?: number;
  retries?: number;
}

export interface ModelResult {
  text: string;
  usage?: Record<string, unknown>;
}

// Empty cwd so no project AGENTS.md / CLAUDE.md leaks into the call.
const isolatedCwd = mkdtempSync(join(tmpdir(), "skill-evals-"));

function runProcess(cmd: string, args: string[], stdin: string | undefined, timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      // No shell: argv is handed to the binary verbatim, so args are never metacharacter-interpreted.
      shell: false,
      cwd: isolatedCwd,
      stdio: [stdin === undefined ? "ignore" : "pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`${cmd} timed out after ${timeoutMs}ms (stderr: ${stderr.slice(0, 300)})`));
    }, timeoutMs);
    child.stdout!.on("data", (c: Buffer) => (stdout += c.toString()));
    child.stderr!.on("data", (c: Buffer) => (stderr += c.toString()));
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0 || stdout) resolve(stdout);
      else reject(new Error(`${cmd} exited ${code}: ${stderr.slice(0, 400)}`));
    });
    if (stdin !== undefined) {
      child.stdin!.write(stdin);
      child.stdin!.end();
    }
  });
}

async function callClaude(model: string, call: ModelCall, timeoutMs: number): Promise<ModelResult> {
  const args = [
    "-p",
    "--model",
    model,
    "--tools",
    "",
    "--setting-sources",
    "",
    "--strict-mcp-config",
    "--disable-slash-commands",
    "--no-session-persistence",
    "--output-format",
    "json",
  ];
  if (call.system) args.push("--system-prompt", call.system);
  const out = JSON.parse(await runProcess("claude", args, call.prompt, timeoutMs));
  if (out.is_error) throw new Error(`claude error: ${String(out.result).slice(0, 300)}`);
  return { text: String(out.result ?? "").trim(), usage: out.modelUsage ?? out.usage };
}

async function callOpencode(model: string, call: ModelCall, timeoutMs: number): Promise<ModelResult> {
  // `opencode run` has no system-prompt flag: prepend it to the message.
  const message = call.system ? `${call.system}\n\n---\n\n${call.prompt}` : call.prompt;
  // `--` stops option parsing: skill files start with `---` frontmatter.
  const stdout = await runProcess(
    "opencode",
    ["run", "-m", model, "--format", "json", "--", message],
    undefined,
    timeoutMs,
  );
  const byMessage = new Map<string, string[]>();
  let last = "";
  for (const line of stdout.split("\n")) {
    if (!line.startsWith("{")) continue;
    let e: any;
    try {
      e = JSON.parse(line);
    } catch {
      continue;
    }
    if (e?.type !== "text" || !e.part?.text) continue;
    const id = e.part.messageID ?? "";
    byMessage.set(id, [...(byMessage.get(id) ?? []), e.part.text]);
    last = id;
  }
  return { text: (byMessage.get(last) ?? []).join("\n").trim() };
}

export async function callModel(call: ModelCall): Promise<ModelResult> {
  const [backend, ...rest] = call.model.split("/");
  const id = rest.join("/");
  if (backend !== "claude" && backend !== "opencode") return callPi(call);
  const timeoutMs = call.timeoutMs ?? 600_000;
  const retries = call.retries ?? 2;
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const result =
        backend === "claude" ? await callClaude(id, call, timeoutMs) : await callOpencode(id, call, timeoutMs);
      if (result.text) return result;
      lastError = new Error(`${backend} returned no text`);
    } catch (error) {
      lastError = error;
    }
    if (attempt < retries) await new Promise((r) => setTimeout(r, 5000 * (attempt + 1)));
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
