import { expect } from "vitest";
import { describeEval } from "vitest-evals";
import { skillHarness, type SkillEvalInput } from "../src/harness.js";
import { LinkParamsJudge, piJudgeHarness, RubricJudge } from "../src/judges.js";
import { tokenLockLinkCases } from "./cases/token-lock-link.js";

const SKILL_FILES = ["../skills/token-lock-link/SKILL.md"];

describeEval(
  "token-lock-link skill",
  {
    harness: skillHarness,
    judgeHarness: piJudgeHarness,
    judges: [RubricJudge],
    judgeThreshold: 0.6,
  },
  (it) => {
    it.for(tokenLockLinkCases)("$name", async (testCase, { run }: { run: (input: SkillEvalInput) => Promise<any> }) => {
      const result = await run({
        skillName: "token-lock-link",
        skillFiles: SKILL_FILES,
        task: testCase.task,
        criteria: testCase.criteria,
        expectedLink: testCase.expectedLink,
      });
      expect(result.output.text.length).toBeGreaterThan(100);
      if (testCase.expectedLink) await expect(result).toSatisfyJudge(LinkParamsJudge);
    });
  },
);
