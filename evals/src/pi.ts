import { spawn } from "node:child_process";

export interface PiResult {
  text: string;
  usage?: Record<string, unknown>;
}

interface PiCallOptions {
  model: string;
  system?: string;
  prompt: string;
  timeoutMs?: number;
  retries?: number;
}

function parsePiJson(stdout: string): PiResult {
  let text = "";
  let usage: Record<string, unknown> | undefined;
  for (const line of stdout.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("{")) continue;
    let entry: any;
    try {
      entry = JSON.parse(trimmed);
    } catch {
      continue;
    }
    if (entry?.type === "message_end" && entry?.message?.role === "assistant") {
      const parts = entry.message.content ?? [];
      const t = parts
        .filter((p: any) => p?.type === "text")
        .map((p: any) => p.text ?? "")
        .join("\n")
        .trim();
      if (t) text = t;
      if (entry.message.usage) usage = entry.message.usage;
    }
  }
  return { text, usage };
}

function execPi(args: string[], prompt: string, timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    // The prompt must arrive on stdin: with a non-TTY stdin the pi CLI reads
    // the prompt from stdin and ignores positional message arguments.
    const child = spawn("pi", args, { stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill("SIGKILL");
        reject(new Error(`pi timed out after ${timeoutMs}ms (stderr: ${stderr.slice(0, 300)})`));
      }
    }, timeoutMs);
    child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
    child.on("error", (error) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(error);
      }
    });
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code === 0 || stdout) resolve(stdout);
      else reject(new Error(`pi exited ${code}: ${stderr.slice(0, 400)}`));
    });
    child.stdin.write(prompt);
    child.stdin.end();
  });
}

/** Run the pi CLI non-interactively and return the final assistant text. */
export async function callPi(opts: PiCallOptions): Promise<PiResult> {
  const { model, system, prompt, timeoutMs = 240_000, retries = 2 } = opts;
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const args = ["-p", "--no-tools", "--no-session", "--mode", "json", "--model", model];
      if (system) args.push("--system-prompt", system);
      const stdout = await execPi(args, prompt, timeoutMs);
      const parsed = parsePiJson(stdout);
      if (parsed.text) return parsed;
      lastError = new Error(`pi returned no assistant text (stdout bytes: ${stdout.length})`);
    } catch (error) {
      lastError = error;
    }
    if (attempt < retries) await new Promise((r) => setTimeout(r, 4000 * (attempt + 1)));
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
