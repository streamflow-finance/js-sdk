import { readFileSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createHarness } from "vitest-evals";

import { callModel } from "./llm.js";

export interface Criteria {
  /** One-sentence statement of what a correct output looks like. */
  contract: string;
  /** Checkable pass criteria; each scored 0 / 0.5 / 1. */
  pass: string[];
  /** Anti-criteria; violating the closest pass criterion zeroes it. */
  fail: string[];
}

export interface SkillEvalInput {
  skillName: string;
  /** Skill files relative to the evals package root (must resolve inside <repo>/skills), loaded in order. */
  skillFiles: string[];
  task: string;
  criteria: Criteria;
  model?: string;
}

export interface SkillEvalOutput {
  text: string;
  model: string;
  latencyMs: number;
  chars: number;
  [key: string]: string | number;
}

export const SUT_MODEL = process.env.SUT_MODEL ?? "claude/claude-opus-5-5";

const packageRoot = fileURLToPath(new URL("../", import.meta.url));
// Skill files live at <repo>/skills, one level above this package; reads are contained to it.
const skillsRoot = resolve(packageRoot, "../skills");
const skillCache = new Map<string, string>();

export function loadSkill(path: string): string {
  const cached = skillCache.get(path);
  if (cached !== undefined) return cached;
  const file = resolve(packageRoot, path);
  const rel = relative(skillsRoot, file);
  if (!rel || rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    throw new Error(`Skill file must live under skills/: ${path}`);
  }
  const body = readFileSync(file, "utf8");
  skillCache.set(path, body);
  return body;
}

/**
 * Runs a skill's SKILL.md as the system prompt against a self-contained task.
 * The skill is the system under test; the model is just the runtime.
 */
export const skillHarness = createHarness<SkillEvalInput, SkillEvalOutput>({
  name: "skill-sut",
  run: async ({ input }) => {
    const skill = input.skillFiles.map(loadSkill).join("\n\n---\n\n");
    const system = [
      skill,
      "\n---\n",
      "EXECUTION CONTEXT: You are executing this skill in a text-only evaluation.",
      "No tools, no file system, no network, and no wallet are available. Everything you need is",
      "in the task message or in the skill content above. Follow the skill's rules as far as they",
      "apply; produce the skill's prescribed output.",
    ].join("\n");
    const model = input.model ?? SUT_MODEL;
    const started = Date.now();
    const result = await callModel({ model, system, prompt: input.task });
    return {
      events: [
        { type: "message", role: "user", content: input.task },
        { type: "message", role: "assistant", content: result.text },
      ],
      output: {
        text: result.text,
        model,
        latencyMs: Date.now() - started,
        chars: result.text.length,
      },
      artifacts: { sutModel: model },
      usage: {},
    };
  },
});
