# Streamflow

Streamflow is on-chain token distribution on Solana. It covers token locks, vesting schedules, merkle airdrops, staking pools, and a token launchpad with dynamic vesting.

The [app](https://app.streamflow.finance?utm_medium=github.com&utm_source=referral&utm_campaign=js-sdk-repo) is the UI. This repository is the JavaScript SDK, for calling the programs from an app, a script, or a backend. The [Rust SDK](https://github.com/streamflow-finance/rust-sdk) is for calling the programs from another Solana program.

The protocol has passed a security audit. Reports are on [Notion](https://www.notion.so/streamflow/Streamflow-Security-Audits-3250070c0b3a4a0690385d96316d645c). The partner oracle audit is in the [Rust SDK repo](https://github.com/streamflow-finance/rust-sdk/blob/main/partner_oracle_audit.pdf).

## Start here

- App: https://app.streamflow.finance?utm_medium=github.com&utm_source=referral&utm_campaign=js-sdk-repo
- Developer portal: https://developers.streamflow.finance
- Questions against this repository: [DeepWiki](https://deepwiki.com/streamflow-finance/js-sdk) [![Ask DeepWiki](https://deepwiki.com/badge.svg)](https://deepwiki.com/streamflow-finance/js-sdk)
- API reference: [![Streamflow](https://img.shields.io/badge/Streamflow-Typedoc-white?labelColor=7187ff&style=flat&logo=data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjQiIGhlaWdodD0iMjQiIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHBhdGggZD0iTTYuNDI0MzIgM0MzLjQyODU1IDMgMSA1LjQxODA1IDEgOC4zOTk5OUgxNy4yQzIwLjE4MjMgOC4zOTk5OSAyMi41OTk5IDUuOTgyMzQgMjIuNTk5OSAzTDYuNDI0MzIgM1oiIGZpbGw9IiMxOTNERjkiLz4KPHBhdGggZD0iTTYuNDI0MzIgMTUuNkMzLjQyODU0IDE1LjYgMSAxOC4wMTgxIDEgMjFINi4zOTk5OUM5LjM4MjMyIDIxIDExLjggMTguNTgyMyAxMS44IDE1LjZINi40MjQzMloiIGZpbGw9IiMxOTNERjkiLz4KPHBhdGggZD0iTTEgOS4yOTk5OEgxNy4zNTc0QzIwLjI1MjggOS4yOTk5OCAyMi41OTk5IDExLjc2NzMgMjIuNTk5OSAxNC43SDYuMjQyMkMzLjM0Njc4IDE0LjcgMSAxMi4yMzI2IDEgOS4yOTk5OFoiIGZpbGw9IiMxOTNERjkiLz4KPC9zdmc+Cg==&link=https://developers.streamflow.finance/docs/api)](https://developers.streamflow.finance/docs/api)
- Rust SDK: https://github.com/streamflow-finance/rust-sdk and https://docs.rs/streamflow-sdk/

## Packages

- [`@streamflow/stream`](./packages/stream/README.md): locks and vesting.
- [`@streamflow/distributor`](./packages/distributor/README.md): merkle airdrops.
- [`@streamflow/staking`](./packages/staking/README.md): stake pools and reward pools.
- [`@streamflow/launchpad`](./packages/launchpad/README.md): a launchpad with dynamic vesting.
- [`@streamflow/common`](https://www.npmjs.com/package/@streamflow/common): shared utilities and types. You do not install it yourself unless you want it directly.

## Installation

`@solana/web3.js` and `bn.js` are peer dependencies. You do not need a separate install of `@streamflow/common`.

### @streamflow/stream: locks and vesting

```pnpm
  pnpm add @streamflow/stream
```
```npm
  npm install @streamflow/stream
```
```yarn
  yarn add @streamflow/stream
```

### @streamflow/distributor: merkle airdrops

```pnpm
  pnpm add @streamflow/distributor
```
```npm
  npm install @streamflow/distributor
```
```yarn
  yarn add @streamflow/distributor
```

### @streamflow/staking: stake pools and reward pools

```pnpm
  pnpm add @streamflow/staking
```
```npm
  npm install @streamflow/staking
```
```yarn
  yarn add @streamflow/staking
```

### @streamflow/launchpad: launchpad with dynamic vesting

```pnpm
  pnpm add @streamflow/launchpad
```
```npm
  npm install @streamflow/launchpad
```
```yarn
  yarn add @streamflow/launchpad
```

## Agent skills

Skills for AI coding agents live in [`skills/`](./skills):
- `stream-creation` - create token locks and vesting streams in code with `@streamflow/stream`, including unsigned transactions for an external wallet;
- `token-lock-link` - build an app.streamflow.finance link that a user opens to review and sign a token lock with their own wallet.

```bash
# install from this repository
npx skills add streamflow-finance/js-sdk
# or, in a project that already depends on @streamflow/stream
npx skills sync
```

## Browser

In a browser you need polyfills for Node built-ins. The SDK imports `node:` modules, for example `node:crypto`. Some dependencies import those modules without the `node:` prefix, so polyfill both forms.

Use your bundler's Node polyfill plugin:

1. Vite: https://www.npmjs.com/package/vite-plugin-node-polyfills
2. Rsbuild: https://github.com/rspack-contrib/rsbuild-plugin-node-polyfill
3. Webpack: https://www.npmjs.com/package/node-polyfill-webpack-plugin

## Contributing

See [CONTRIBUTING](./CONTRIBUTING.md).

## Release notes

See [RELEASE NOTES](./RELEASE_NOTES.md) for updates and migration guides.

## News

Updates are posted on [X/Twitter](https://x.com/streamflow_fi).
