# Streamflow JS SDK

pnpm + Lerna monorepo publishing Solana protocol SDKs (`@streamflow/*`): TypeScript, dual ESM/CJS via tsup, Anchor-based.

## Read next

- Inside one package → `packages/<pkg>/AGENTS.md` (every publishable package has one). Package files add local rules; on conflict the nearer file wins unless a person said otherwise.
- TypeScript, imports, formatting → `packages/eslint-config/index.js`, `.prettierrc`, `tsconfig.json` (`packages/stream/tsconfig.json` overrides `noUncheckedIndexedAccess`).
- Releases, alphas, versions → `CONTRIBUTING.md` (alpha flow) and `lerna.json` (version). Never restate versions or formats here.
- Dependencies, exports → `pnpm-workspace.yaml` and the package's `packages/<pkg>/package.json` `exports`.
- Stream/lock creation, `createLock` / `createVesting*` params → `skills/stream-creation/SKILL.md` (consumer skill, linked from `packages/stream/README.md`; update it when those params change).
- Tool versions → `.nvmrc` and `engines` in `package.json`; CI matrix → `.github/workflows/version-tests.yml`.

## Where things live

- `packages/`: common, stream, staking, distributor, launchpad (publishable), `packages/eslint-config` (private), `packages/docs`. common ← stream, staking, distributor; launchpad → stream.
- `packages/distributor` alone wraps its entry (`export * as StreamflowDistributorSolana`) and exposes a `./solana` subpath; intentional, don't normalize.
- Specs: `packages/<pkg>/__tests__/solana/` (some packages add `api/`, `api-public/` under it) and `packages/common/__tests__/lib/`; `packages/launchpad` has none.
- `examples/`: one app per JS/TS × ESM/CJS × bundled/unbundled combination, see `examples/README.md`. `skills/`: consumer skills (e.g. `skills/stream-creation/SKILL.md`). `scripts/`: build helpers (`convertBN.sh`).
- `docs/`: committed TypeDoc output for GitHub Pages (`.github/workflows/docs.yml`); `packages/docs/` is the Fumadocs site deployed to Cloudflare.
- Build: `tsup.config.base.ts` plus each package's tsup config.

## Commands that mislead

Scripts live in `package.json` (root and each package); this section only notes what they hide:

- `pnpm lint` fixes in place and runs on pre-commit (`.husky/pre-commit`) after `lint-staged` (`prettier --write`, config in root `package.json`), not in CI — check `git status` after committing.
- `pnpm test` uses `--passWithNoTests`, so a package with no tests still passes; `packages/launchpad` has none.
- `pnpm tsc:lint` is a type check, not a lint.
- `watch:build-pack` calls `scripts/watch-build-pack.cjs`, which does not exist.
- One package or spec: `pnpm --filter @streamflow/<pkg> test <spec-path>`.

## Verifying a change

| Change | Verify |
|---|---|
| Code in one package | `pnpm --filter @streamflow/<pkg> tsc:lint`, the targeted spec, `pnpm --filter @streamflow/<pkg> lint` (review its diff) |
| Tests only | the targeted spec |
| Docs only | nothing to run for `*.md` (prettier-ignored); `.mdx` under `packages/docs/content/` is checked by `pnpm format:check` in CI |
| Public API, any `package.json` `exports`, anything under `packages/<pkg>/solana/descriptor/` | also `pnpm validate-packages` and `pnpm examples` |
| Before handoff | the `run:` steps of `.github/workflows/version-tests.yml`, in order — that is the CI, and it has no ESLint |

Name what you ran; report any command you could not run.

## Generated files (do not hand-edit)

`packages/*/solana/descriptor/*.ts` and their IDL JSON in `solana/descriptor/idl/` (also `packages/common/solana/descriptor`) come from Anchor out-of-repo: no in-repo codegen (`copyIdls` only copies into `dist/`), and the headers name an Anchor path that doesn't exist here. To change an IDL, get it from the program. They are public exports — run `pnpm validate-packages` after any change; `.prettierignore` skips them.

## Conventions

Conventions are what the surrounding code does; files drift. Before adding a helper, type, or pattern, read the adjacent code — same package, neighboring files, the nearest similar feature — and reuse it; no near-duplicates. Only unenforced norms are worth listing:

- `pk()` for `string | PublicKey`, `getBN()` / `getNumberFromBN()` for amounts — never local helpers.
- `prepare*Instructions()` paired with `execute()` for writes.
- Conventional Commits with an optional scope (`feat(staking): …`), as in `git log`; no hook enforces it.
- Editing agent docs: durable knowledge, gotchas, and where-to-look only; no line/method/file counts, no file trees, nothing tools already enforce.
