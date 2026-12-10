import { createJudge, createJudgeHarness } from "vitest-evals";
import { callModel } from "./llm.js";
import type { Criteria, SkillEvalInput, SkillEvalOutput } from "./harness.js";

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

function extractFirstLink(text: string): string | undefined {
  const match = text.match(/https:\/\/[^\s<>"'`)\]*]+/);
  return match?.[0]?.replace(/[.,;:!?]+$/, "");
}

function isDateParam(key: string): boolean {
  return /date/i.test(key);
}

function valueMatches(expected: string, actual: string, key: string): boolean {
  if (isDateParam(key)) {
    const expectedTime = Date.parse(expected);
    const actualTime = Date.parse(actual);
    return !Number.isNaN(expectedTime) && expectedTime === actualTime;
  }
  if (expected === "true" || expected === "false") return actual.toLowerCase() === expected;
  return actual === expected;
}

/**
 * Deterministic (no-LLM) judge for token-lock-link. Finds the first https:// link,
 * reads its query params, and penalizes missing, wrong, and unexpected params.
 */
export const LinkParamsJudge = createJudge<SkillEvalInput, SkillEvalOutput>({
  name: "LinkParamsJudge",
  assess: ({ input, output }) => {
    const expectation = input.expectedLink;
    if (!expectation) return { score: 0, metadata: { rationale: "case has no expectedLink" } };

    const text = output?.text ?? "";
    const link = extractFirstLink(text);

    if (expectation.absent) {
      return link
        ? { score: 0, metadata: { rationale: `expected no link, found ${link}`, link } }
        : { score: 1, metadata: { rationale: "no link present" } };
    }

    if (!link) return { score: 0, metadata: { rationale: "no https link found" } };

    let url: URL;
    try {
      url = new URL(link);
    } catch {
      return { score: 0, metadata: { rationale: `unparseable link: ${link}`, link } };
    }

    if (url.origin !== "https://app.streamflow.finance" || url.pathname.replace(/\/+$/, "") !== "/sign/lock") {
      return { score: 0, metadata: { rationale: `not a lock link: ${link}`, link } };
    }

    const expected = expectation.params ?? {};
    const keys = Object.keys(expected);
    const missing: string[] = [];
    const wrong: string[] = [];
    const unexpected: string[] = [];

    for (const key of keys) {
      const want = expected[key];
      const actual = url.searchParams.get(key);
      if (want === null || want === undefined) {
        if (actual !== null) unexpected.push(key);
        continue;
      }
      if (actual === null) {
        missing.push(key);
        continue;
      }
      if (!valueMatches(want, actual, key)) wrong.push(`${key}=${actual} (expected ${want})`);
    }

    for (const key of url.searchParams.keys()) {
      if (!(key in expected)) unexpected.push(key);
    }

    const required = keys.filter((key) => expected[key] !== null && expected[key] !== undefined).length;
    const errors = missing.length + wrong.length + unexpected.length;
    const score = errors === 0 ? 1 : Math.max(0, 1 - errors / Math.max(1, required));
    const rationale = errors
      ? [
          missing.length ? `missing: ${missing.join(", ")}` : "",
          wrong.length ? `wrong: ${wrong.join(", ")}` : "",
          unexpected.length ? `unexpected: ${unexpected.join(", ")}` : "",
        ]
          .filter(Boolean)
          .join("; ")
      : "all expected params match";

    return {
      score: Number(score.toFixed(2)),
      metadata: {
        rationale,
        link,
        missing,
        wrong,
        unexpected,
        params: Object.fromEntries(url.searchParams),
      },
    };
  },
});
