# Contributing

## Setup

Requirements: Rust 1.96.0 (pinned by `rust-toolchain.toml`, installed automatically by rustup), Node 22+, a Postgres for integration tests (`cargo run -p stuby-devdb` starts a throwaway one). Python is needed only for `npm run parity:golden` while the legacy code exists.

```bash
git clone https://github.com/AchiraStudio/stuby.git && cd stuby
git switch alpha
npm install
npm run check        # must pass before you open a PR
```

## Branches and commits

- `main` is release-quality; `alpha` is integration. Work on `feat/…`, `fix/…`, `docs/…` branches from `alpha`; open PRs into `alpha`.
- Conventional commits: `feat(api): …`, `fix(storage): …`, `docs: …`, `test: …`, `chore: …`. Reference plan tasks: `feat(auth): signup endpoint (P1-4)`.
- Small PRs (< 400 changed lines excluding generated files). One concern each.
- Never commit secrets, `.env`, chat exports, survey data or personal data. `chats/` is ignored; keep it that way.

## Pull request checklist

- [ ] CI green (fmt, clippy `-D warnings`, tests, app build and tests)
- [ ] Tests for success, unauthenticated, wrong-owner and validation failure (see `docs/TESTING.md` §4)
- [ ] No SQL built from strings; no identity from headers
- [ ] Docs updated: `docs/API.md`, `docs/DATABASE.md`, `docs/FEATURES.md` as applicable
- [ ] UI: empty/loading/error states, i18n keys in both languages, keyboard and screen-reader basics
- [ ] No new `TODO` without an issue

## Code style

- Rust: `cargo fmt`, clippy clean, no `unwrap()`/`expect()` on request paths, errors via `AppError`. Keep `stuby-core` free of I/O.
- TypeScript: strict, no `any` without a comment, feature folders under `app/src/features/<name>`, shared pieces in `components/` and `services/`.
- Text shown to users goes through i18n; never hard-code strings.

## Review rules

Two kinds of change need a second reviewer who did not write them: anything in `auth*`, migrations, RLS policies, upload and parser code, and CI. Reviewers check the PR checklist first, then the diff.

## Competition rules (STACK 2026)

- Everything we present must be our own work or properly credited; list third-party libraries and datasets in `docs/CREDITS.md` (create when first needed).
- Do not describe planned features as completed in slides, README or video. `docs/FEATURES.md` is the arbiter.
