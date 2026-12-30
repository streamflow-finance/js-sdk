import { createJudge, createJudgeHarness } from "vitest-evals";

import type { Criteria, SkillEvalInput, SkillEvalOutput } from "./harness.js";
import { callModel } from "./llm.js";

export const JUDGE_MODEL = process.env.JUDGE_MODEL ?? "opencode/opencode-go/deepseek-v4.1-flash";

/**
 * Judge-side model access: runs the judge model through the same CLI seam,
 * kept separate from the SUT model so grades come from a different model family.
 */
export const piJudgeHarness = createJudgeHarness({
  name: "pi-judge",
  run: async ({ system, prompt }) => {
    const result = await callModel({ model: JUDGE_MODEL, system, prompt });
    return result.text;
  },
});

interface Verdict {
  score: number;
  perCriterion?: Array<{ name: string; score: number; note?: string }>;
  rationale?: string;
}

function extractJson(text: string): unknown {
  const stripped = text.replace(/```(?:json)?/g, "").trim();
  const start = stripped.indexOf("{");
  const end = stripped.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return undefined;
  try {
    return JSON.parse(stripped.slice(start, end + 1));
  } catch {
    return undefined;
  }
}

function coerceVerdict(raw: unknown): Verdict | undefined {
  if (typeof raw === "string") return coerceVerdict(extractJson(raw));
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  const score = Number(obj.score);
  if (!Number.isFinite(score)) return undefined;
  const per = Array.isArray(obj.perCriterion)
    ? (obj.perCriterion as Array<Record<string, unknown>>).map((entry, index) => ({
        name: String(entry?.name ?? `P${index + 1}`),
        score: Number(entry?.score ?? 0),
        note: entry?.note ? String(entry.note) : undefined,
      }))
    : undefined;
  return {
    score: Math.min(1, Math.max(0, score)),
    perCriterion: per,
    rationale: obj.rationale ? String(obj.rationale) : undefined,
  };
}

function rubricPrompt(criteria: Criteria, task: string, output: string, skillName: string): string {
  const lines: string[] = [
    "You are an impartial evaluation judge. Grade whether the AGENT OUTPUT satisfies the rubric.",
    "Grade only the text in AGENT OUTPUT; do not grade what the agent could have done differently outside it.",
    "",
    `## SKILL UNDER TEST\n${skillName} (its skill documents were the agent's system prompt)`,
    "",
    "## TASK GIVEN TO THE AGENT",
    task,
    "",
    "## AGENT OUTPUT",
    "<<<OUTPUT",
    output,
    "OUTPUT>>>",
    "",
    "## RUBRIC",
    `Contract: ${criteria.contract}`,
    "",
    "Pass criteria (grade each 0, 0.5, or 1):",
    ...criteria.pass.map((p, i) => `- P${i + 1}: ${p}`),
    "",
    "Fail triggers (if triggered, zero the closest pass criterion and say which trigger fired):",
    ...criteria.fail.map((f, i) => `- F${i + 1}: ${f}`),
    "",
    "## SCORING",
    "- 1 = fully satisfied, 0.5 = partially satisfied, 0 = not satisfied.",
    "- The total score is the average of the pass-criterion scores (after fail triggers).",
    "- Respond with ONLY minified JSON, no prose around it:",
    '{"score":0.0,"perCriterion":[{"name":"P1","score":1,"note":"<=25 words"}],"rationale":"<=40 words"}',
  ];
  return lines.join("\n");
}

/** LLM rubric judge: grades the SUT output against per-case pass/fail criteria. */
export const RubricJudge = createJudge<SkillEvalInput, SkillEvalOutput>({
  name: "RubricJudge",
  assess: async (ctx) => {
    if (!ctx.runJudge) throw new Error("RubricJudge requires a configured judgeHarness");
    const prompt = rubricPrompt(ctx.input.criteria, ctx.input.task, ctx.output?.text ?? "", ctx.input.skillName);
    const raw = await ctx.runJudge({ prompt, responseFormat: { type: "json" } });
    const verdict = coerceVerdict(raw);
    if (!verdict) {
      return {
        score: 0,
        metadata: { rationale: "judge returned unparseable verdict", raw: String(raw).slice(0, 400) },
      };
    }
    return {
      score: verdict.score,
      metadata: {
        rationale: verdict.rationale,
        perCriterion: verdict.perCriterion,
      },
    };
  },
});
