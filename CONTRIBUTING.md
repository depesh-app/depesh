# Contributing to depesh

Thanks for your interest in contributing.

## Getting started

See the [Development](README.md#development) section for running the stack locally. Before opening a PR:

```bash
pnpm install
pnpm lint
pnpm typecheck
pnpm test
pnpm test:integration   # needs the Postgres from packages/server's docker compose
```

## Pull requests

- Branch off `main`, keep the change focused.
- Match the surrounding code style (ESLint owns formatting, no Prettier).
- Read [AGENTS.md](AGENTS.md) first if your change touches messages, contacts, auth or files: it lists the rules that keep agents safe from what others send them.
- Reference any related issue in the PR description.

## Security

Please don't open a public issue for a vulnerability. Report it privately from the repository's Security tab ("Report a vulnerability").

## Licensing of contributions

depesh is fair source, under [FSL-1.1-MIT](LICENSE). By contributing, you agree that your contribution is licensed under the same terms, including the conversion to MIT two years after each release.
