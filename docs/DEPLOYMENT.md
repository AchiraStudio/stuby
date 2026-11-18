# Deployment

Hosted environments (Supabase, Docker host, uptime, backups, costs, demo-day runbook) are covered in `docs/HOSTING.md`; AI provider configuration is in `docs/AI.md`. This file covers building and running the pieces.

Three ways to run Stuby: **desktop** (Tauri, embedded server), **Linux server** (systemd + Caddy), **dev** (two terminals). Hosting requirement: do not expose any build to a network until plan task P0-1 (auth bypass) is merged.

## 1. Configuration

All keys are read in `crates/stuby-server/src/config.rs` from the environment or an env file.

| Key | Default | Meaning |
|---|---|---|
| `DATABASE_URL` | none | Postgres URL for the **restricted** `belajar_app` role |
| `DATABASE_ADMIN_URL` | unset | Only for a plain local Postgres so the migrator can create the schema; leave unset on Supabase (schema applied as a Supabase migration) |
| `APP_PASSWORD` or `APP_PASSWORD_HASH` | none | Owner login (≥ 8 chars) or an Argon2 hash |
| `HOST`, `PORT` | `127.0.0.1`, `8080` | Bind address |
| `TIMEZONE` | `Asia/Jakarta` | Day boundaries for streaks and due dates |
| `DAY_START_HOUR` | `0` | When a "study day" starts |
| `SESSION_DAYS` | `30` | Session lifetime |
| `COOKIE_SECURE` | off | Set `1` behind HTTPS |
| `TRUST_PROXY` | off | Set `1` only behind a proxy that **overwrites** `X-Forwarded-For` |
| `STATIC_DIR` | built `app/dist` if present | Frontend files |
| `FILES_DIR` | `data/files` | Uploaded files (unused until P2-1) |
| `MAX_UPLOAD_MB` | `40` | Upload ceiling (no upload route yet) |
| `JOB_WORKERS` | `4` | Background job concurrency |

AI gateway settings live in `stuby-ai` (`client.rs`): base URL, token, timeouts. Plan P0-5 makes the URL required and rejects plain HTTP.

Planned keys: `AUTH_MODE`, `ALLOWED_EMAIL_DOMAINS`, `PUBLIC_BASE_URL`, `MAIL_*`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (Auth, server-side only), `FILE_STORE` (`local` or `supabase`), `SUPABASE_S3_*` (Storage keys), `AI_*` (see `docs/AI.md` §10), `STUBY_ALLOW_INSECURE_AI`.

## 2. Development

```bash
npm install                 # also installs app/ dependencies
npm run server              # cargo run -p stuby-server  (needs a Postgres, or the desktop SQLite mode)
npm run dev:react           # Vite dev server
npm run dev:mock            # UI against mocked API, no server needed
npm run check               # fmt + clippy + tests + app build + app tests
```

A throwaway Postgres for local work: `cargo run -p stuby-devdb` prints a connection string (the older docs say `belajar-devdb`).

## 3. Linux server

Files: `deploy/linux/install.sh`, `stuby.service`, `stuby.env.example`, `Caddyfile.example`.

1. Build: `cargo build --release -p stuby-server` and `npm --prefix app run build`.
2. Install binary to `/opt/stuby/bin/stuby-server`, frontend to `/opt/stuby/web`, create user `stuby` and `/var/lib/stuby`.
3. Copy `stuby.env.example` to `/etc/stuby/stuby.env`, fill `DATABASE_URL` and the password. Mode `0600`, owned by root or `stuby`.
4. `systemctl enable --now stuby`. The unit is sandboxed (`ProtectSystem=strict`, `NoNewPrivileges`, namespaces and syscalls restricted; only `/var/lib/stuby` is writable).
5. Caddy: copy `Caddyfile.example`, replace the domain. It terminates TLS, overwrites `X-Forwarded-For`, and caps request bodies at 45 MB (40 MB upload + multipart overhead). Keep that cap in step with `MAX_UPLOAD_MB`.
6. Verify: `curl -fsS https://<domain>/api/v1/health`.

## 3a. Docker *(target, plan H-10)*

Multi-stage image: build the SPA, build `stuby-server`, copy into a slim non-root runtime image with a healthcheck on `/api/v1/health`. CI publishes it to a container registry tagged with the commit SHA; the host pulls and restarts it behind Caddy. Not implemented yet.

## 4. Desktop (Tauri)

`npm run tauri:build` (or `app/scripts/build-desktop.cjs`). The shell starts the embedded server on a loopback port and signs in with a one-shot token. Android: `npm --prefix app run android:build`; the Android build loads a remote UI, so it needs a reachable server URL.

## 5. Database

- Production DB: Supabase project, session pooler on port 5432, `belajar_app` role created from `scripts/db/create_app_role.sql`.
- Migrations: Supabase migration for production; sqlx migrator for local/test. Keep the two in sync (plan P6-2).
- Backups: enable Supabase PITR or scheduled `pg_dump`; document the restore drill result here once done.

## 6. Release checklist

- [ ] CI green on the release commit
- [ ] Version bumped (workspace, `package.json`, Tauri config) and changelog updated
- [ ] Migrations applied to staging copy of production
- [ ] Smoke test: login, upload (after P2-1), generate, logout
- [ ] Tag and publish artifacts with checksums
- [ ] Rollback plan: previous binary kept; migrations are forward-only, so rollback means *restore + previous binary*, not down-migration
