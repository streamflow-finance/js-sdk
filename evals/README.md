# Skill evals

Local-only LLM evals for the agent skills in [`../skills`](../skills). This package is private and is not part of
the pnpm workspace or Lerna, so it does not install, build or publish with the SDK packages.

## Run

```bash
cd evals
pnpm install --ignore-workspace
pnpm eval
```

Run one case:

```bash
pnpm eval -t "plain token lock"
```

## Models

`SUT_MODEL` is the model that receives the skill as its system prompt. `JUDGE_MODEL` grades the output against the
case rubric. Both default to a different model family.

```bash
SUT_MODEL=opencode/opencode-go/deepseek-v4.1-flash \
JUDGE_MODEL=opencode/opencode-go/deepseek-v4.1-flash \
pnpm eval -t "full lock link with recipient"
```

The model string picks the backend: `claude/<model>` uses an isolated `claude -p`, `opencode/<provider>/<model>` uses
`opencode run`, anything else uses the `pi` CLI.

## Cases

- `evals/cases/stream-creation.ts` - token locks, vesting math, unsigned transactions, batch limits, upfront
  allocation, and an ambiguous request.
- `evals/cases/token-lock-link.ts` - link parameters, human units, dates and cluster, key handling, and routing
  between a link and an unsigned transaction.

The token-lock-link suite also runs `LinkParamsJudge`, a deterministic check that parses the first link and compares
its query parameters with the case's expectation.
