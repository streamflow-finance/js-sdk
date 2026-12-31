# Streamflow JS SDK

pnpm + Nx monorepo publishing Solana protocol SDKs (`@streamflow/*`): TypeScript, dual ESM/CJS via tsup, Anchor-based.

## Read next

- Inside one package → `packages/<pkg>/AGENTS.md` (every publishable package has one). Package files add local rules; on conflict the nearer file wins unless a person said otherwise.
- TypeScript, imports, formatting → `.oxlintrc.json` (lint), `.oxfmtrc.json` (format; also owns import order through `sortImports`), `tsconfig.json` (`packages/stream/tsconfig.json` overrides `noUncheckedIndexedAccess`). oxlint has no `import/order` rule, so import order is the formatter's job.
- Releases, alphas, versions → `CONTRIBUTING.md` (alpha flow) and `packages/common/package.json` `version` (one version for all SDK packages — nx's default release set, every non-private library with a package.json, is versioned together with the fixed relationship). Never restate versions or formats here.
- Task graph and release → `nx.json` and root `package.json` scripts. Every root script is `nx run-many` scoped to `directory:packages/*` because Nx also infers `examples/*` as projects; `build` additionally excludes `@streamflow/docs`; `typecheck` runs wherever the target is defined — `examples/*` and `@streamflow/docs` included — so CI runs the full `typecheck` only on Node ≥ 22 (`packages/docs` needs it; see `version-tests.yml`); releases are `nx release version` / `nx release publish` with git commit+tag disabled in `nx.json` (`release.version.git`), idempotent publish (already-published versions are skipped per registry).
- Dependencies, exports → `pnpm-workspace.yaml` and the package's `packages/<pkg>/package.json` `exports`.
- Stream/lock creation, `createLock` / `createVesting*` params → `skills/stream-creation/SKILL.md` (consumer skill, linked from `packages/stream/README.md`; update it when those params change).
- Tool versions → `.nvmrc` and `engines` in `package.json`; CI matrix → `.github/workflows/version-tests.yml`.

## Where things live

- `packages/`: common, stream, staking, distributor, launchpad (publishable), `packages/docs`. common ← stream, staking, distributor; launchpad → stream.
- `packages/distributor` alone wraps its entry (`export * as StreamflowDistributorSolana`) and exposes a `./solana` subpath; intentional, don't normalize.
- Specs: `packages/<pkg>/__tests__/solana/` (some packages add `api/`, `api-public/` under it) and `packages/common/__tests__/`; `packages/launchpad` has none.
- `examples/`: one app per JS/TS × ESM/CJS × bundled/unbundled combination, see `examples/README.md`. `skills/`: consumer skills (e.g. `skills/stream-creation/SKILL.md`); the stream package copies `skills/` into `dist/skills` on build (`copySkills`), so editing them changes the published stream package. `evals/`: LLM evals for `skills/`, a private standalone package outside the pnpm workspace (own lockfile); see `evals/README.md`. `scripts/`: `derive-version.mjs` (prints the SDK version; `pnpm derive-version` is how the workflows read it), `convertBN.sh` (build helper) and `local-unpublish.sh` (unpublishes the SDK packages from a local registry; `REGISTRY` env, default `http://localhost:4873/`).
- `.husky/`: `pre-commit` (lint-staged with oxfmt, then `lint:fix`) and `pre-push` (`lint`, `test` — Nx-cached, so unchanged packages replay instantly).
- `docs/`: committed TypeDoc output for GitHub Pages (`.github/workflows/docs.yml`); `packages/docs/` is the Fumadocs site deployed to Cloudflare.
- Build: `tsup.config.base.ts` plus each package's tsup config.

## Verifying a change

| Change | Verify |
|---|---|
| Code in one package | `pnpm --filter @streamflow/<pkg> typecheck`, the targeted spec, `pnpm --filter @streamflow/<pkg> lint` |
| Tests only | the targeted spec |
| Docs only | nothing to run for `*.md` (formatter-ignored); `.mdx` under `packages/docs/content/` is checked by `pnpm format:check` in CI |
| Public API, any `package.json` `exports`, anything under `packages/<pkg>/solana/descriptor/` | also `pnpm validate-packages` and `pnpm examples` |
| Before handoff | the `run:` steps of `.github/workflows/version-tests.yml`, in order — that is the CI |

One package or spec: `pnpm --filter @streamflow/<pkg> test <spec-path>`.

Name what you ran; report any command you could not run.

## Generated files (do not hand-edit)

`packages/*/solana/descriptor/*.ts` and their IDL JSON in `solana/descriptor/idl/` (also `packages/common/solana/descriptor`) come from Anchor out-of-repo: no in-repo codegen (`copyIdls` only copies into `dist/`), and the headers name an Anchor path that doesn't exist here. To change an IDL, get it from the program. They are public exports — run `pnpm validate-packages` after any change; `.oxfmtrc.json` `ignorePatterns` skips them.

## Conventions

Conventions are what the surrounding code does; files drift. Before adding a helper, type, or pattern, read the adjacent code — same package, neighboring files, the nearest similar feature — and reuse it; no near-duplicates. Only unenforced norms are worth listing:

- `pk()` for `string | PublicKey`, `getBN()` / `getNumberFromBN()` for amounts — never local helpers.
- `prepare*Instructions()` paired with `execute()` for writes.
- Conventional Commits with an optional scope (`feat(staking): …`), as in `git log`; no hook enforces it.
- Editing agent docs: durable knowledge, gotchas, and where-to-look only; no line/method/file counts, no file trees, nothing tools already enforce.
