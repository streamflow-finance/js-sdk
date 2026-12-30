import { expect } from "vitest";
import { describeEval } from "vitest-evals";

import { skillHarness, type SkillEvalInput } from "../src/harness.js";
import { piJudgeHarness, RubricJudge } from "../src/judges.js";
import { streamCreationCases } from "./cases/stream-creation.js";

const SKILL_FILES = ["../skills/stream-creation/SKILL.md", "../skills/stream-creation/assets/advanced.md"];

describeEval(
  "stream-creation skill",
  {
    harness: skillHarness,
    judgeHarness: piJudgeHarness,
    judges: [RubricJudge],
    judgeThreshold: 0.6,
  },
  (it) => {
    it.for(streamCreationCases)(
      "$name",
      async (testCase, { run }: { run: (input: SkillEvalInput) => Promise<any> }) => {
        const result = await run({
          skillName: "stream-creation",
          skillFiles: SKILL_FILES,
          task: testCase.task,
          criteria: testCase.criteria,
        });
        expect(result.output.text.length).toBeGreaterThan(100);
      },
    );
  },
);
