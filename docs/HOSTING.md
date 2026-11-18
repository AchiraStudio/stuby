# Hosting: Supabase and the Stuby server

Status: **design and checklist**. Nothing here is verified as running; the audit found no documented hosted environment. Plan tasks are in `plan.md` Phase H. Provider facts were checked on 2026-11-14 against the sources at the end; confirm prices and limits again before paying.

## 1. Topology

```
Browser / Tauri ──HTTPS──► Caddy ──► stuby-server (Docker) ──► Supabase Postgres (session pooler :5432)
                                          │                    ├─ Auth      (server-side calls only)
                                          │                    ├─ Storage   (private bucket, S3 endpoint)
                                          │                    └─ pgvector  (embeddings)
                                          └──────────────────► AI provider chain (PAF gateway / OpenAI-compatible / Offline)
```

The browser talks **only** to our server. It never receives a Supabase key or token, so row access and file access are enforced by one codebase (ADR-010).

## 2. Environments

| Env | Database | Server | AI | Purpose |
|---|---|---|---|---|
| local | `stuby-devdb` (embedded Postgres) or SQLite | `npm run server` | Offline provider | Daily development |
| staging | Supabase project #1 | Docker on the staging host (may be the same VPS, different port and database) | Real provider with a low budget | CI deploys on merge to `alpha`; demo rehearsals |
| production | Supabase project #2 | Docker on the production host | Real provider with budgets | Judges and users; deploys on tag with approval |

The free plan allows two active projects, which fits staging + production. Never point staging at the production database.

## 3. Supabase configuration checklist

| # | Setting | Value | Why |
|---|---|---|---|
| 1 | Region | Closest to users **and** the server (decide in H-2; current project is `ap-south-1`) | Every query pays a round trip |
| 2 | Data API | **Off** | We use direct Postgres only. Left on, `public` is exposed with grants to `anon`, `authenticated`, `service_role` |
| 3 | Grants | If the Data API stays on for any reason: revoke those grants on `public` and their default privileges | Grants are checked before RLS |
| 4 | Security Advisor | Zero findings | Catches tables without RLS, exposed functions |
| 5 | Runtime role | `belajar_app`: `LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`, no `CREATE` on schemas | Least privilege; RLS always applies |
| 6 | Role limits | `statement_timeout`, `idle_in_transaction_session_timeout` | A runaway query cannot hold the pool |
| 7 | TLS | `sslmode=require` in `DATABASE_URL` | No clear-text credentials |
| 8 | Keys | `service_role` key is **never** on the server or in CI for runtime; the server holds the project URL and the publishable key only if Supabase Auth is used | Service role bypasses RLS |
| 9 | Auth | Email confirmations on; custom SMTP; exact redirect URLs; disable unused providers; campus-domain check also enforced in the database | Built-in mail sender is for testing and tightly rate-limited (verify) |
| 10 | Storage | One **private** bucket; object keys `<user_id>/<sha256>`; access through our server with signed URLs | No public objects |
| 11 | Extensions | `vector` (pgvector); `pg_trgm` optional for fuzzy search | Retrieval and team search |
| 12 | Network | Restrict database access to the host's IP if the plan offers network restrictions | Shrinks the attack surface |
| 13 | Backups | Plan-dependent. Do not rely on them on the free plan; run our own nightly dump (§6) | Free plan has no point-in-time recovery |

## 4. Connecting from Rust

| Mode | Endpoint | Use it for | Notes |
|---|---|---|---|
| Direct | `db.<ref>.supabase.co:5432` | Nothing by default | IPv6 only on free and Pro unless the IPv4 add-on is bought, so many hosts cannot reach it |
| **Session pooler** | `aws-<n>-<region>.pooler.supabase.com:5432` | **Runtime and migrations (default)** | IPv4; supports session features and prepared statements; one backend connection per client connection |
| Transaction pooler | `…pooler.supabase.com:6543` | Runtime if connection limits become a problem | No named prepared statements: set sqlx `statement_cache_capacity(0)`; session-level `SET`s do not persist, which is fine because ADR-004 uses `SET LOCAL` inside a transaction |

Rules: pool `max_connections` ≤ the plan's connection budget divided by the number of server instances; `JOB_WORKERS` ≤ pool size − 2; username format for the pooler is `belajar_app.<project-ref>`.

## 5. Server hosting

**Default (ADR-011):** one small VPS in the database's region, Docker image from CI, Caddy in front, systemd or Compose to supervise. Reuse `deploy/linux/Caddyfile.example` and `stuby.env.example` as the starting point.

| Option | Pros | Cons |
|---|---|---|
| VPS (any provider with a nearby region) + Docker + Caddy | Cheapest, full control, IPv4, no cold starts, reuses current scripts | You patch and monitor it |
| Container platform (a PaaS with a nearby region) | Push-to-deploy, managed TLS, built-in rollbacks | Region availability and price vary; persistent files need a volume or Supabase Storage (use Storage) |
| Team laptop + tunnel | Free | Not acceptable for judging; keep only as the emergency fallback |

Host hardening: key-only SSH, firewall to 80/443 (+ SSH from known IPs), unattended upgrades, non-root container with read-only root filesystem, secrets in a `0600` env file or the platform secret store, logs shipped off-host.

## 6. Backups and recovery

- Nightly `pg_dump --format=custom` over the session pooler as an admin role, encrypted (age or gpg), uploaded outside Supabase and outside the host, 14-day retention.
- Before every migration: a labelled dump.
- Restore drill: restore the latest dump into staging, run the smoke test, record the elapsed time here. **Not yet done.**
- Uploaded files live in the Supabase bucket; replicate it weekly to cold storage if originals matter, otherwise note that extracted text in the database is the system of record.

## 7. Uptime

External monitor on `GET /api/v1/health/deep` (server up **and** `SELECT 1` succeeds). Alerts to the team chat on two consecutive failures. Free Supabase projects pause after one week of inactivity, so for the judging window use the Pro plan or a scheduled keep-alive; the monitor alone also generates traffic but is not a guarantee, so do not rely on it.

## 8. Cost sheet (fill in; verify prices)

| Line | Plan | Monthly | Owner |
|---|---|---|---|
| Supabase production | Free now; Pro recommended for judging (about US$25 per org plus compute beyond the included credit) | | |
| Supabase staging | Free | $0 | |
| Host (VPS or container platform) | | | |
| Domain + DNS | | | |
| Transactional email (SMTP) | Free tier of a mail provider | | |
| AI tokens | Budget cap from `docs/AI.md` | | |
| Off-site backups | | | |
| **Total** | | | |

Free-plan reference limits seen in the sources: 2 active projects, 500 MB database, 1 GB file storage, 5 GB egress, pause after one week of inactivity, no point-in-time recovery.

## 9. Demo-day runbook

1. T-60 min: open the site, log in, run one generation; check the uptime monitor and AI budget.
2. T-30 min: confirm the database is awake (deep health), seeded accounts exist, the offline AI provider is armed.
3. During: the second person watches logs and the AI kill-switch.
4. If hosting fails: switch to the desktop build in SQLite mode on a laptop, or the recorded video. Decide this fallback before the presentation, not during it.

## Sources

- Supabase pricing and plan limits: https://supabase.com/pricing
- Connecting to Postgres, pooler modes and IPv4/IPv6 table: https://supabase.com/docs/guides/database/connecting-to-postgres
- Hardening the Data API and revoking default grants: https://supabase.com/docs/guides/api/securing-your-api and https://supabase.com/docs/guides/database/hardening-data-api
- Change making new `public` tables non-exposed by default (28 Apr 2026): https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically
