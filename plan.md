# Stuby — Master Plan

> Status: draft v1 · written 2026-11-14 on branch `alpha` · owner: team "Kita Hack ITB" (STACK 2026, GDGoC ITB, Case 1: Smarter Campus and Learning)
>
> This plan is based on a read-only audit of the repository at that date. Every finding cites the file it came from. **Nothing in this plan has been compiled or run**: the audit environment has no Rust toolchain, so test and build claims are "to verify", never "passing". Re-run the audit commands in §2 before you trust a finding that matters.

---

## 0. How to read this

| Section | What it is |
|---|---|
| §1 | One-paragraph truth about where the project stands |
| §2 | Audit findings, each with an ID (`S-` security, `F-` functional, `E-` engineering). Phases reference these IDs |
| §3 | Decisions we are locking in (short ADRs; full text in `docs/adr/`) |
| §4 | Target architecture |
| §5 | The phases (0, H = hosting, 1–6), step by step, each with tasks, files, acceptance criteria and exit gate |
| §6 | Calendar against the competition deadlines, and what to cut if time runs out |
| §7 | Risks and the competition rules we must not break |
| §8 | Definition of done, and the first 48 hours |

Effort sizes: **S** ≤ half a day, **M** 1–2 days, **L** 3–5 days, **XL** > 1 week. They assume one focused person and exist only to compare tasks; they are not commitments.

Workstreams (suggested for 4 people; rename to real names): **A** backend and security · **B** AI pipeline and ingestion · **C** frontend and UX · **D** product, docs, demo and QA.

---

## 1. Where the project really stands

Stuby is a study platform: upload material, get notes, quizzes, flashcards, mind maps, chat and study games, plus opportunity tracking (competitions) and peer profiles. A React 19 + Vite UI talks to a Rust (axum) server. The same server is embedded in a Tauri desktop app. Data lives in Postgres (Supabase, with row-level security) or SQLite for the offline desktop mode.

The honest state:

1. **The Rust server is a partial port.** Of the 52 RPC actions the UI knows about, **29 are implemented and 23 return "AI unavailable"** (`crates/stuby-application/src/handlers/mod.rs`). The router has **no upload route** and there are **no document parsers**, so the app cannot ingest new study material or generate notes, quizzes, mind maps, chat or games. The original Python agent that does all this still sits in the repo root.
2. **There is a critical authentication bypass on `/api/v1`** (S-01). It must be fixed before anything is deployed or demoed on a network.
3. **The app is single-user.** One owner password, one owner id baked into every database connection. Team finder, community and Study Reels all need real accounts.
4. **Nothing is hosted yet.** A Supabase project exists (`.env.example`) and `deploy/linux` has a systemd + Caddy recipe, but the repo documents no running environment, `supabase/` is empty, and the AI backend is an unofficial gateway reached over plain HTTP. Phase H fixes this.
5. **The README claims more than the code delivers**, CI has never run on GitHub, and the documents the README links to do not exist (and are git-ignored).

The plan therefore goes: **stop the bleeding → stand up hosting, Supabase and the AI service (Phase H, in parallel) → make accounts real → finish the core loop → polish → ship the hackathon features → social → harden and release.** Social features are deliberately last because they are the largest and the riskiest, and the competition scores clarity, fit and feasibility above scale.

---

## 2. Audit findings

Severity: **Critical** exploitable now · **High** breaks a core promise or blocks planned work · **Medium** · **Low**.

### 2.1 Security

| ID | Sev | Finding | Evidence | Fixed in |
|---|---|---|---|---|
| S-01 | **Critical** | `/api/v1` is mounted **outside** the `require_auth` layer, and the `AuthUser` extractor trusts request headers. `Authorization: Bearer <any string>` or `X-User-Id: <any string>` is accepted and mapped to a deterministic UUID; `X-User-Role: admin` grants admin. Result: any unauthenticated caller can be admin (create, edit, delete and read unpublished opportunities), impersonate any user id, and each request **upserts a row into `app_users`** (unbounded row creation). The `role` is read from a header, never from the database. | `crates/stuby-api/src/lib.rs` (`.nest("/api/v1", routes::v1())` after `.merge(protected)`); `crates/stuby-api/src/routes/auth_extract.rs` branches 1, 3, 4; `routes/opportunities.rs` `is_admin` checks | P0-1 |
| S-02 | High | Row-level security is keyed on `app.user_id`, which is set **once per pooled connection** to the owner (`set_config(..., false)` in `after_connect`). v1 handlers add `WHERE user_id = $1` by hand. So for any second user, RLS protects nothing and one forgotten `WHERE` leaks data. | `crates/stuby-storage/src/db.rs` ~L252; `routes/tracking.rs` `list_tracked` | P1-3 |
| S-03 | High | `check_tracked_owner` runs `SET LOCAL row_security = off` and discards the result (`let _ =`). For a role without `BYPASSRLS` this either errors or silently does nothing; it also means ownership checks bypass the safety net by design. To verify against Postgres. | `crates/stuby-storage/src/tracking.rs` ~L200 | P1-3 |
| S-04 | High | The AI client defaults to a plain-HTTP gateway at a raw IP (`http://20.239.192.10:9000`) and sends the bearer token in clear text. The gateway is unofficial and may change or be rate-limited. | `crates/stuby-ai/src/client.rs` L32 | P0-5, AI-1 |
| S-05 | Medium | Login throttling is in-memory and per client address only: lost on restart, no per-account limit, no lockout or alerting. Adequate for one owner, not for public signup. | `crates/stuby-api/src/auth.rs` `LoginLimiter` | P1-6 |
| S-06 | Medium | Credentials were pasted in the group chat export. `chats/` is untracked and a `.gitignore` entry for it is **uncommitted**. Treat any secret in there as burned. Git history has not been scanned. | `chats/`, `git diff .gitignore` | P0-2 |
| S-07 | Medium | Tauri's capability grants window commands (including toggling devtools) to **any** page on `http://127.0.0.1:*` / `http://localhost:*`, not just the embedded server's port. | `app/src-tauri/capabilities/default.json` | P1-9 |
| S-08 | Medium | No upload hardening exists yet because no upload exists. When it is built, file names, types, sizes and extraction (zip bombs, PDF parsers) are the main new attack surface. `documents.file_path` is joined to `files_dir` on delete, so paths must stay server-generated. | `handlers/documents.rs` L171; `config.rs` `files_dir` | P2-1 |
| S-10 | Medium | Supabase exposes the `public` schema through its Data API by default, with grants to `anon`, `authenticated` and `service_role`; the `anon` key is public by design. Stuby never uses the Data API, so it should be off. Current setting **not verified** (needs the dashboard). | Supabase dashboard; `.env.example` | H-3 |
| S-09 | Low | `AuthUser` falls back to a "test harness" header path in production code. Test-only auth must not be compiled into release builds. | `auth_extract.rs` | P0-1 |

**Positive findings (keep them):** no SQL is built with `format!` or string concatenation in non-test code (checked by grep); queries go through a `SqlSafeStr` wrapper with bound arguments; sessions store only a SHA-256 hash of the token; cookie is `HttpOnly` + `SameSite=Strict`; Argon2id for passwords; one-shot constant-time local-login token; security headers and body limits are set; FORCE RLS and a restricted `belajar_app` role are in the baseline migration.

### 2.2 Functional gaps

| ID | Sev | Finding | Evidence |
|---|---|---|---|
| F-01 | High | 23 actions unported (list in `docs/FEATURES.md`): `chat_start/send/get/delete`, `concepts_expand`, `explain_question`, `generate_quiz`, `llm_check`, `mindmap_generate/get/delete`, `notes_ask`, `notes_ask_delete`, `play_abandon/finish/flag/get/map/profile/runs/turn/turn_get`, `reprocess_document`. They return `ai_unavailable()`. | `handlers/mod.rs`, `pipeline/mod.rs` |
| F-02 | High | No document ingestion: no upload route, no PDF/DOCX/PPTX/image extraction, no chunking, no embedding or retrieval. Legacy reference: `extract.py`, `pipeline.py`, `llm.py`. | `crates/stuby-api/src/lib.rs`; no extractor crate |
| F-03 | Medium | UI stubs say "belum tersedia" or "segera" in: `PlatformPages.tsx`, `profile/tabs.tsx`, `Dock.tsx`, `CommandMenu.tsx`, `GameSession.tsx`, `GamesHub.tsx`, `MindMapView.tsx`, `ChatView.tsx`, `MaterialQuizzes.tsx`, `OpportunitiesView.tsx`. | `app/src/features/**` |
| F-04 | Medium | Opportunities and peer profiles exist in the schema and API (migration 0002) but the UI for tracking, team search and profile discovery is incomplete. | `migrations/0002_*.sql`, `routes/{opportunities,profiles,tracking}.rs` |
| F-05 | Medium | `design.md` §21–23 specify community, profiles and environments; none of §21 or §23 is implemented. | `design.md` |
| F-06 | Low | SQLite (offline) mode runs a reduced migration set and rejects Postgres-only SQL (`current_setting`). Every new feature must declare whether it works offline. | `migrations_sqlite/0001_local.sql`, `local.rs` |

### 2.3 Engineering and repository health

| ID | Sev | Finding | Evidence |
|---|---|---|---|
| E-01 | High | CI has never run on GitHub (its own header says so); it triggers on pushes to `main` and on pull requests, so pushes to `alpha` are not checked; no Postgres service, so the `*_pg` integration tests and `stuby-storage/tests/postgres.rs` cannot run there; no macOS or Android job. | `.github/workflows/ci.yml` |
| E-02 | High | The v1 route tests authenticate with the same forged headers (`X-User-Role`, `Bearer <token>`), so they encode the S-01 behavior as correct and will fail when it is fixed. | `crates/stuby-api/tests/m2_*.rs`, `challenger_m2_bva.rs` |
| E-03 | Medium | README links seven documents that do not exist, and `.gitignore` lists them, so they could never be committed. `docs/` is empty. | `README.md` L132, L174; `.gitignore` L18–24 |
| E-04 | Medium | README "Status and limits" over-states features. A hackathon judge reading it, then using the app, will find the gap. The handbook forbids presenting planned features as done. | `README.md` |
| E-05 | Medium | The repo root still holds the legacy Python/Node implementation (`agent.py`, `pipeline.py`, `llm.py`, `server/`, `requirements.txt`), two `MyLearn-*.patch` files, `__pycache__`, `DELETED_FILES.txt`, `NEEDUPDATE`, plus build dirs (`dist`, `target`, `node_modules`). Confirm which are tracked with `git ls-files`. Keep the Python only while it is the porting reference. | repo root |
| E-06 | Low | Rename Belajar/MyLearn → Stuby is half done: role `belajar_app`, `belajar-devdb` in `.env.example`, `docs/MIGRATION_PLAN.md` referenced from the Tauri capability file. | `.env.example`, `capabilities/default.json`, workspace `repository` URL in `Cargo.toml` still points at `AchiraStudio/Belajar` |
| E-08 | Medium | `supabase/` is empty; the schema reaches Supabase outside the repo (README: "applied as a Supabase migration"), so repo migrations and production can drift. | `supabase/`, `README.md`, `.env.example` |
| E-09 | Medium | Free-plan Supabase projects pause after a week of inactivity and have no point-in-time recovery; a paused database during judging is a total outage. | supabase.com/pricing |
| E-10 | Low | Database region is `ap-south-1`; users are in Indonesia; the storage layer already carries latency workarounds for a remote DB. Not measured by this audit. | `.env.example`, `db.rs` |
| E-07 | Low | i18n lives in eight `messages*.ts` files (~1.3k lines). Coverage across all pages is unverified; there is no missing-key check. | `app/src/services/i18n/` |

---

## 3. Decisions locked in

Full text in `docs/adr/`. One line each:

- **ADR-001 Port, don't bridge.** Finish the AI/ingestion pipeline in Rust inside `stuby-application` rather than running the Python agent as a sidecar. Reason: one deployable, the desktop app must work without Python, and the golden files in `parity/` already pin behavior. Fallback if the port slips: a clearly-labelled optional worker process behind the same job interface (no UI change).
- **ADR-002 Sessions are the only credential.** Remove header-based identity entirely. Role comes from the database. A test-only login helper may exist behind `#[cfg(test)]` or a feature that release builds cannot enable.
- **ADR-003 Two auth modes.** `AUTH_MODE=single` (current owner-password flow, desktop and self-host) and `AUTH_MODE=multi` (accounts, campus-email allowlist, verification). In `multi` mode identity comes from Supabase Auth called by our server (ADR-010). The same code paths, different `AuthUser` provider.
- **ADR-004 Per-request database scope.** Every request runs in a transaction that sets `app.user_id` with `set_config(..., true)` (transaction-local). The pool-level owner GUC remains only in `single` mode. RLS becomes the real boundary for multi-user.
- **ADR-005 Social data is visibility-scoped, not owner-scoped.** New social tables use `visibility` plus SECURITY DEFINER helper functions (`app.is_following`, `app.is_blocked`) in their RLS policies. Private study data keeps `owner_isolation`.
- **ADR-006 Study Reels are cards first, video later.** A reel is a swipeable AI-generated card (question, mnemonic, diagram, 30-second explainer) built from a user's own material. Short video is out of scope for this competition cycle.
- **ADR-007 Team matching is plain SQL.** Skill/interest overlap on `text[]` with GIN indexes and a transparent score. No ML ranking until there is data to learn from.
- **ADR-008 AI is a replaceable dependency.** One `LlmProvider` trait in `stuby-ai`, TLS required in non-dev, timeouts and circuit breaker, a deterministic offline fallback for demos, and every feature degrades to a clear message, never a crash.
- **ADR-009 Feature flags for anything unfinished.** UI hides, not stubs, what is not ready. The README lists only what a fresh clone can do.
- **ADR-010 Supabase is our managed Postgres, Auth backend and file store, reached only through our server.** Direct Postgres over the session pooler as `belajar_app`; Data API off; no Realtime or Edge Functions; Supabase Auth used server-side as identity and email provider (the browser never holds its tokens), with our own `sid` session on top; Storage through its S3-compatible endpoint behind a `FileStore` trait; `pgvector` for embeddings; repo migrations are the single source of truth.
- **ADR-011 One containerized server, co-located with the database.** A Docker image deployed to a single host in the same region as the Supabase project, Caddy for TLS, health-checked deploys with automatic rollback, desktop SQLite mode as the demo fallback. Scale-out comes later and needs no code change except moving the login limiter and scheduler lock to the database (already planned).
- **ADR-012 The AI service is a provider chain with budgets.** `PafGateway`, `OpenAiCompatible` and `Offline` adapters; task-to-tier routing in config; usage table, per-user and global budgets, kill-switch; content-hash cache; embeddings through the same trait; prompts versioned and evaluated.

---

## 4. Target architecture

```
                              Internet (HTTPS)
                                    │
                         ┌──────────▼───────────┐
                         │ Caddy (TLS, headers) │   one host, same region as the database (ADR-011)
                         └──────────┬───────────┘
                                    │
  React 19 SPA  ──────────► stuby-server (Docker image)
  Tauri shell (desktop,     ┌───────────────────────────────────────────┐
  Android remote UI)        │ stuby-api (axum)                          │
                            │  /api/session /login /signup /verify      │
                            │  /api/rpc/{action}  (legacy, shrinking)   │
                            │  /api/v1/**  (typed, sessions only)       │
                            │  /api/v1/uploads · /health · /health/deep │
                            └──────────────┬────────────────────────────┘
                                           │ AuthUser(session) + ScopedDb
                            ┌──────────────▼────────────────────────────┐
                            │ stuby-application                          │
                            │  handlers · jobs · pipeline · scheduler    │
                            │  ingest → chunk → embed → generate → store │
                            └───┬─────────┬───────────┬──────────┬──────┘
                                │         │           │          │
                 ┌──────────────▼──┐ ┌────▼─────┐ ┌───▼──────┐ ┌─▼───────────┐
                 │ stuby-storage   │ │ FileStore│ │ stuby-ai │ │ stuby-ingest│
                 │ sqlx            │ │  trait   │ │ Provider │ │ (new)       │
                 └───────┬─────────┘ └───┬──────┘ │  chain   │ └─────────────┘
                         │               │        └─┬──┬──┬──┘
   ┌─────────────────────▼───────────────▼───┐      │  │  └─ Offline (demo, tests)
   │ SUPABASE (ADR-010)                      │      │  └──── OpenAI-compatible host
   │  Postgres 16 + RLS + pgvector           │      └─────── PAF gateway (unofficial)
   │  session pooler :5432, role belajar_app │
   │  Auth (called by our server only)       │   Desktop mode: embedded server + SQLite,
   │  Storage (private bucket, S3 endpoint)  │   LocalFs files, Offline AI by default.
   │  Data API OFF · Realtime/Edge unused    │
   └─────────────────────────────────────────┘
```

Environments: `local` (devdb or SQLite), `staging` and `production` (separate Supabase projects and hosts). Details in `docs/HOSTING.md`.

New crate `stuby-ingest` keeps parsers (the riskiest dependencies) isolated and fuzzable. `stuby-core` stays pure (no I/O). All new routes live under `/api/v1`; the legacy RPC surface only shrinks.

---
## 5. Phases

Each phase has an **exit gate**: do not start the next phase's risky work until the gate is met. Task IDs (`P1-3`) are referenced from §2 and from commit messages.

### Phase 0 — Stop the bleeding (target: before 18 Nov)

Goal: nothing exploitable, nothing dishonest, a green build, and a demo that only shows what is real.

| ID | Task | Size | Done when |
|---|---|---|---|
| P0-1 | **Fix S-01.** Wrap `/api/v1` (except `/health`) in `require_auth`. Rewrite `AuthUser` to resolve the **cookie session only**, load `role`/`is_admin` from `app_users`, and delete the Bearer, `X-User-Id` and `X-User-Role` branches and the `app_users` upsert. Public opportunity reads stay public via an explicit `OptionalAuthUser` that also uses the session only. | M | A request with forged headers gets 401 on every protected v1 route and is treated as anonymous on public ones. New regression tests for each forged-header case |
| P0-2 | **Secrets.** Rotate every credential that appeared in `chats/` or in a pasted message. Run `git log -p -S'<fragment>'` and a secret scanner (gitleaks) over history. Commit the `.gitignore` change for `/chats` and the zip. | S | Scanner reports clean, or history is rewritten and the remote force-updated with the team's agreement |
| P0-3 | **Fix the v1 tests (E-02).** Replace header auth in `m2_routes.rs`, `m2_challenger_tests.rs`, `challenger_m2_bva.rs` with a helper that creates a real session. Add tests that forged headers are rejected. | M | Tests express the intended behavior. They still need a Rust toolchain and Postgres to run |
| P0-4 | **Truth in docs (E-03, E-04).** Rewrite README "Status and limits" to match §1. Remove the seven dead links, point at the new `docs/` files, and drop the ignore lines for them from `.gitignore`. | S | Every README link resolves |
| P0-5 | **AI transport.** Make `base_url` required config (no baked-in IP), reject `http://` unless `STUBY_ALLOW_INSECURE_AI=1`, never log the token. | S | Default build refuses plain HTTP |
| P0-6 | **CI that actually runs (E-01).** Keep `pull_request` and add `push` for `alpha` and `main`. Remove or archive the frozen legacy-suite jobs once P2-9 lands. Add a Postgres 16 service, run `cargo fmt --check`, `clippy -D warnings`, `cargo test --workspace`, `npm ci && npm run build && npm test` in `app/`. Cache cargo and npm. | M | Green run visible on GitHub for `alpha` |
| P0-7 | **Demo honesty pass.** Decide the demo storyline from what works today (dashboard, subjects, cards, progress, opportunities, profiles) and hide dead routes behind a flag (ADR-009). | S | No visible control leads to a "belum tersedia" screen |

**Exit gate P0:** S-01 closed and tested, secrets rotated, CI green, README truthful.

### Phase H — Hosted platform: Supabase, server hosting and the AI service (target: 14 – 30 Nov, runs beside P1)

Goal: Stuby runs on the internet for judges and users, on Supabase for data, one hosted server we control, and an AI service that survives outages and cost spikes. Nothing in the repo today documents a running hosted environment. Full detail: `docs/HOSTING.md` and `docs/AI.md`; decisions: ADR-010, ADR-011, ADR-012.

**Interpretation:** "the AI and hosted server" is read as (1) where the Rust server and the web app are hosted, and (2) how the AI backend is provided, secured and paid for. If you meant something more specific (for example self-hosting a model on your own GPU), tell the team and `docs/AI.md` §8 is where it goes.

#### H-A Supabase (data platform)

| ID | Task | Size | Done when |
|---|---|---|---|
| H-1 | **Environments.** `local` (stuby-devdb or SQLite), `staging` and `production` Supabase projects (the free plan allows two active projects), one secrets matrix. Never share a database between staging and production. | S | Three environments exist, each with its own role passwords and `DATABASE_URL` |
| H-2 | **Region decision (D-1).** Current project `stuby` is in `ap-south-1` (Mumbai). Users are in Bandung. Measure round-trip time from a Jakarta/Bandung network and from the planned host; if a nearer region (for example Singapore) is clearly faster, create the project there **before real data exists** and re-apply migrations. The server must sit in the same region as the database. | S | Measured numbers recorded in `docs/HOSTING.md`; decision made |
| H-3 | **Lock down the Supabase surface (S-10).** Stuby talks to Postgres directly, never through Supabase's Data API, so turn the Data API **off** (or at minimum revoke `anon`/`authenticated`/`service_role` grants on `public` and their default privileges). Run the Security Advisor and clear every finding. Give `belajar_app` only what it needs (no `CREATE`, no superuser, no `BYPASSRLS`), `statement_timeout` and `idle_in_transaction_session_timeout` set on the role, `sslmode=require`. Never put the `service_role` key on the server. | M | Advisor clean; an anonymous request to `/rest/v1/` returns nothing; role privileges documented |
| H-4 | **Migration pipeline.** One source of truth: `crates/stuby-storage/migrations`. The repo's `supabase/` folder is empty today and the README says the schema is "applied as a Supabase migration" outside the repo, which invites drift. Put `supabase/config.toml`, `seed.sql` and a README in it, apply migrations from CI with the sqlx migrator using the admin URL over the session pooler (IPv4), take a backup first, and add a drift check (`supabase db diff` or a schema dump comparison). Staging applies on merge to `alpha`; production applies on a tag after manual approval. | M | A migration reaches staging and production only through the pipeline |
| H-5 | **Connection strategy.** Use the **session pooler** (port 5432) as today: it supports session features and prepared statements and is reachable over IPv4. The direct connection is IPv6-only on the free and Pro plans, so a host without IPv6 cannot use it. If connection limits bite, move runtime traffic to the **transaction pooler** (port 6543), which requires disabling prepared statements (`statement_cache_capacity(0)` in sqlx). ADR-004's `SET LOCAL` scope is safe in both modes. Size `max_connections` of the sqlx pool and `JOB_WORKERS` to the plan's connection limit. Add `GET /api/v1/health/deep` that runs `SELECT 1`. | M | Load test (P6-6) shows no connection exhaustion; deep health check wired to the uptime monitor |
| H-6 | **Supabase Auth for identity (ADR-010).** Use Supabase Auth only as the identity and email provider, called **by the Rust server** (backend-for-frontend): signup, email verification, password reset and later OAuth. The browser never holds a Supabase token. After a verified login the server maps `auth.users.id` to `app_users.id` and issues its own `sid` cookie session, so the S-01 fix and ADR-002 stay unchanged. Needs only the project URL and the publishable key on the server. Enforce the campus-domain allowlist **twice**: in the server before calling signup, and in the database (a trigger or a before-user-created hook on `auth.users`). Configure custom SMTP (the built-in sender is meant for testing and is tightly rate-limited; verify current limits) and exact redirect URLs. This replaces most of P1-4. | L | Signup → verification mail → login → `sid` works on staging; a non-campus email is rejected at both layers |
| H-7 | **`FileStore` + Supabase Storage.** Define a `FileStore` trait with `LocalFs` (desktop and simple hosts) and `SupabaseS3` (hosted: private bucket via Supabase Storage's S3-compatible endpoint with dedicated access keys, not the `service_role` key). Server-generated object keys (`<user_id>/<sha256>`), short-lived signed URLs for downloads, per-user quota, deletion on document delete. Required by P2-1. | M | Upload and delete work against a private bucket; objects are unreachable without a signed URL |
| H-8 | **pgvector.** Enable the `vector` extension. Table `chunk_embeddings(chunk_id, model, embedding vector(N), created_at)` with an HNSW index, RLS like `chunks`, and a backfill job. Retrieval joins on `chunks` so RLS still applies. Feeds P2-3 and AI-6. | M | `notes_ask` retrieves by similarity on staging with RLS verified |
| H-9 | **What we deliberately do not use:** Supabase Realtime and Edge Functions (they need browser-side or edge access that bypasses our server-as-gateway design). Notifications use polling now and SSE later. Document this so nobody re-adds them casually. | S | Listed in ADR-010 |

#### H-B Hosted server

| ID | Task | Size | Done when |
|---|---|---|---|
| H-10 | **Containerize.** Multi-stage `Dockerfile` (build SPA → build `stuby-server` → slim runtime image, non-root, read-only root FS, healthcheck on `/api/v1/health`), `docker-compose.yml` for local full-stack, image published to GitHub Container Registry from CI with the commit SHA as tag. | M | `docker run` on a clean machine serves the app against staging |
| H-11 | **Provision the host (ADR-011).** Default: one small VPS in the region chosen in H-2, running the image behind Caddy (automatic HTTPS, `X-Forwarded-For` overwrite, 45 MB body cap) using the existing `deploy/linux` files as the base. Alternative: a container platform in the same region. Domain and DNS, firewall allowing only 80/443 and SSH from known IPs, key-only SSH, unattended security updates, secrets in a `0600` env file or the platform's secret store. | M | `https://<domain>/api/v1/health/deep` is green from outside |
| H-12 | **Deploy pipeline.** On a tag: CI builds and scans the image, applies migrations (H-4), deploys, waits for the health check, and **automatically rolls back** to the previous image on failure. Keep the last three images. | M | A bad release is rolled back without human action |
| H-13 | **Uptime and anti-pause.** External uptime monitor on the deep health check with alerts to the team chat. Free Supabase projects pause after one week of inactivity and have no point-in-time recovery, so for the judging window either move production to the Pro plan (about US$25 per month plus compute beyond the credit; confirm on supabase.com/pricing) or run a scheduled keep-alive that touches the database. Prefer Pro for anything judges will open. | S | Production cannot silently pause during 30 Nov – 16 Dec |
| H-14 | **Backups and restore drill.** Nightly encrypted `pg_dump` to storage outside Supabase (and outside the host), 14-day retention, restore tested once into staging and timed. | M | Restore drill documented with a measured time |
| H-15 | **Observability** (merges with P6-1): request-id logs shipped off-host, `/metrics` behind auth, alerts on 5xx rate, p95 latency, job-queue depth, AI error rate and daily AI spend. | M | One dashboard and three alerts exist |
| H-16 | **Cost sheet and credits.** Monthly cost table (Supabase, host, domain, SMTP, AI tokens, backups). Check student or hackathon credits the team can claim (GitHub Student Developer Pack, cloud and AI provider programmes, GDGoC perks). | S | Table in `docs/HOSTING.md` with owner for each line |
| H-17 | **Demo-day runbook.** Pre-warm the host and database 30 minutes before, seeded demo accounts and data, the offline AI provider armed, and a **fallback**: the desktop build running in SQLite mode on a laptop, plus a recorded video. | S | Rehearsed twice |

#### H-C AI service (details in `docs/AI.md`)

| ID | Task | Size | Done when |
|---|---|---|---|
| AI-1 | **Providers behind one trait (ADR-012).** Adapters: `PafGateway` (current, wraps `stuby-ai`'s client), `OpenAiCompatible` (configurable base URL, key and model; covers most commercial and open-model hosts that speak the chat-completions protocol), and `Offline` (canned output for demos and tests). Ordered fallback chain from config. | M | Switching provider is a config change; each adapter passes the same contract tests |
| AI-2 | **Task routing table.** Map each task (quiz generation, notes, flashcards, mind map, chat, teach-back grading, guidebook deconstruction, moderation, embeddings) to a tier (fast, standard, strong), a JSON schema, token limits, temperature and timeout. The existing client already has per-level backend plans (`qwen`, `deepseek`); keep that idea, move it into config. | M | Table lives in config and is tested |
| AI-3 | **Usage, budgets and kill-switch.** `ai_usage` table (user, task, provider, model, tokens in/out, latency, estimated cost, status). Per-user daily budget, global monthly cap, circuit breaker, one admin switch that turns every AI feature to the friendly "temporarily unavailable" state. | M | Exceeding a budget returns a translated message; kill-switch tested |
| AI-4 | **Cache and idempotency.** Content-hash cache (`ai_cache`) for deterministic generations (same chunk set, prompt version and model → same result); jobs are idempotent so retries never double-charge. | M | Re-generating the same quiz costs zero tokens |
| AI-5 | **Streaming chat** over SSE with cancel on disconnect; token counts recorded at stream end. | M | Closing the tab stops the upstream call |
| AI-6 | **Embeddings and retrieval** (with H-8): embedding provider behind the same trait, batch backfill, hybrid ranking (full-text + vector), citations by chunk id. | L | Answers cite chunks; retrieval test set passes |
| AI-7 | **Prompt registry and evaluation.** Prompts as versioned files, version stored on every output; a small golden evaluation set run in CI against the offline provider (schema and refusal checks) and nightly against the real provider (quality trend). | M | A prompt change shows its eval delta in the PR |
| AI-8 | **Privacy and safety.** No personal identifiers in prompts (redaction step), consent wording for AI processing, retention limits on stored prompts, prompt-injection fixtures (P2-7), content moderation on user-generated text before public visibility (P5-6). | M | Data-flow diagram in `docs/AI.md` reviewed |
| AI-9 | **Handbook and licence check.** Confirm in writing what the STACK handbook allows for third-party AI services and generated content, and record each provider's terms (the current gateway is unofficial). | S | Answer recorded in `docs/AI.md` §9 |

**Exit gate H:** the staging environment runs the Docker image on the chosen host against its own Supabase project, over HTTPS, with Supabase Auth signup working, the Data API closed, the AI chain falling back to the offline provider when the primary is blocked, a backup restored once, and an uptime alert that has fired and been acknowledged in a test.

> **If time is short:** do H-1, H-3, H-5, H-10, H-11, H-13, AI-1 (with `Offline`), AI-3. Defer H-6 (use the owner-password flow plus invite-only accounts for the demo), H-8 and AI-6 (full-text retrieval is enough), and H-12 (manual deploy with a written rollback).

### Phase 1 — Real accounts and a real security boundary (target: 18–25 Nov)

Goal: more than one person can safely use the same server. Everything social depends on this.

| ID | Task | Size | Done when |
|---|---|---|---|
| P1-1 | **Config:** `AUTH_MODE=single|multi`, `ALLOWED_EMAIL_DOMAINS`, `PUBLIC_BASE_URL`, `MAIL_*`. Validate at startup; refuse `multi` without HTTPS cookies or a mail transport. | S | Misconfiguration fails fast with a readable message |
| P1-2 | **Migration 0003 `accounts`:** `app_users` gains `email` (citext, unique), `email_verified_at`, `password_hash`, `display_name`, `status` (`active`/`suspended`), `created_at`; new `email_verifications`, `password_resets` (hashed tokens, expiry, single use), `login_attempts`. Mirror a reduced version in SQLite for `single` mode. | M | Migration applies on a fresh DB and on the current schema; rollback documented |
| P1-3 | **Per-request scope (ADR-004).** Add `Db::scoped(user_id) -> ScopedTx` that opens a transaction and runs `set_config('app.user_id', $1, true)`. Route all v1 and RPC handlers through it in `multi` mode. Delete the `row_security = off` helper and replace ownership checks with RLS-checked queries. | L | A test with two users proves user B cannot read or write user A's rows **even when the SQL omits `WHERE user_id`** |
| P1-4 | **Signup, verify, login, logout, reset** endpoints under `/api/v1/auth/*`. With H-6 done, signup, verification and reset are delegated to Supabase Auth by the server and this task shrinks to the `sid` session, mapping and uniform error handling; without it, build Argon2id accounts here. Constant-time paths, no account enumeration, email domain allowlist, verification link TTL 24 h. | L | End-to-end tests including expired, reused and tampered tokens |
| P1-5 | **Roles and admin.** `student`, `moderator`, `admin` from the database. Admin-only routes (opportunity CRUD) check the DB role. Bootstrap the first admin from an env email. | S | No header influences a role |
| P1-6 | **Abuse limits.** Persistent rate limits (DB-backed or `tower-governor`) per IP **and** per account for login, signup, reset and mail sending; progressive delay; audit log table `security_events`. | M | Limits survive a restart; events are queryable |
| P1-7 | **Frontend auth flow:** signup, verify-email landing, forgot/reset, session expiry handling, "log out everywhere". Keep the owner-password screen in `single` mode. | M | Works in both modes |
| P1-8 | **Session hygiene:** rotate session id on login, absolute and idle expiry, revoke on password change, list active sessions in settings. | M | Tests cover each rule |
| P1-9 | **Tauri hardening (S-07):** restrict `remote.urls` to the embedded port chosen at runtime, drop the devtools permission from release builds. | S | Another loopback page cannot call window commands |
| P1-10 | **Security headers and CSP review:** verify the policy in `legacy::security_headers` against the built SPA, add `Permissions-Policy`, HSTS behind TLS, and a CSP report endpoint in staging. | S | Browser console shows no violations in a full click-through |
| P1-11 | **Dependency and supply-chain checks in CI:** `cargo audit`, `cargo deny`, `npm audit --omit=dev`. | S | CI fails on known high-severity advisories |

**Exit gate P1:** two real accounts on one server cannot see each other's private data; the isolation test is in CI.

### Phase 2 — Finish the core learning loop (target: 18 Nov – 6 Dec, overlaps P1)

Goal: upload a file, get notes, quizzes, flashcards, a mind map, chat and games. This is the product; without it the competition story collapses. Workstream B owns it.

| ID | Task | Size | Done when |
|---|---|---|---|
| P2-1 | **Upload endpoint.** `POST /api/v1/uploads` multipart, streamed to disk (axum's `multipart` feature is already enabled in `Cargo.toml`), size from `MAX_UPLOAD_MB`, extension **and** magic-byte allowlist, server-generated file names (never the client's), per-user quota, virus-scan hook (ClamAV optional), content-addressed storage so duplicates are detected. Files go through the `FileStore` trait (H-7), so hosted uses a private Supabase bucket and desktop uses the local disk. | L | Oversized, mislabeled and path-traversal names are rejected by tests |
| P2-2 | **`stuby-ingest` crate:** PDF text (`pdf-extract` or `lopdf`), DOCX/PPTX (zip + XML), plain text and Markdown, images via OCR (feature-gated: Tesseract locally, or a vision call through the LLM provider). Hard limits on pages, decompressed size and time; run in a blocking pool with a timeout. Fuzz targets for each parser. | XL | Golden extractions match the Python output on the fixtures in `parity/` within an agreed tolerance |
| P2-3 | **Chunking and retrieval.** Deterministic chunker writing to the existing `chunks` table (extend it if it lacks offsets/page numbers), Postgres full-text search first (`tsvector`, `simple` + Indonesian/English configs). Add `pgvector` embeddings later behind a flag. | L | `notes_ask` can cite chunk ids |
| P2-4 | **Job framework hardening.** `jobs.rs` already starts/gets/recovers jobs; add retries with backoff, cancellation, progress, per-user concurrency caps, and structured error codes the UI can translate. | M | Killing the server mid-job recovers or fails cleanly |
| P2-5 | **Port generation actions in this order** (cheapest value first): `reprocess_document` → `generate_quiz` + `explain_question` → `notes_ask` + `notes_ask_delete` → `concepts_expand` → `mindmap_generate/get/delete` → `chat_*` → `llm_check`. Each port: read the Python, write the Rust, add a golden test, delete the `is_known` stub arm. | XL | `handlers::ACTIONS` has zero stub arms |
| P2-6 | **Study games** `play_*` (9 actions). Port the engine (`play_engine.py`, `play_director.py`, `play_games.py`, `play_protocol.py`) as pure logic in `stuby-core`, with the LLM only generating content. | XL | A full game round runs headless in a test |
| P2-7 | **Prompt and output safety.** Treat uploaded text as untrusted: delimit it, strip instruction-like content in system slots, validate every model response against a JSON schema before storing, cap lengths, escape on render. | M | Prompt-injection fixtures do not alter tool/system behavior |
| P2-8 | **`LlmProvider` trait (ADR-008) = tasks AI-1 to AI-5 of Phase H; this is the same work, build it once.** Retries with jitter, circuit breaker, token and cost counters, per-user daily budget, and a deterministic **offline fallback provider** that returns canned sample output for demos when the gateway is down. | M | Gateway outage shows a friendly state and the demo still works |
| P2-9 | **Delete legacy code** once each Python module has its Rust twin and a passing golden test: remove from the repo root, keep a `legacy/` tag in git history. Remove the `.patch` files, `__pycache__`, `DELETED_FILES.txt`, `NEEDUPDATE` (E-05). | S | Root contains only the workspace, `app/`, `docs/`, `deploy/`, `scripts/` |

**Exit gate P2:** a fresh clone on a clean machine can upload a PDF and produce notes, a quiz and cards, with the real gateway **and** with the offline provider.

> **If time is short:** ship P2-1, P2-2 (PDF and text only), P2-3, and P2-5 up to `notes_ask`. Games and mind maps can be flagged off (ADR-009) without hurting the pitch.

### Phase 3 — UI, UX and accessibility (runs alongside P2; workstream C)

| ID | Task | Size | Done when |
|---|---|---|---|
| P3-1 | **Remove every dead end (F-03).** For each stub in §2.2, either wire it to the finished backend or hide it behind a flag. Add a lint rule or test that fails on the strings "belum tersedia" and "segera" in shipped routes. | M | Grep is clean |
| P3-2 | **Onboarding.** First run: language, major, goals, one sample document the user can try without uploading anything. Empty states with a single clear next action on every page. | M | A new user reaches a generated quiz in under 3 minutes |
| P3-3 | **Navigation.** Rationalize the Dock and CommandMenu around four spaces: Learn, Practice, Opportunities, Community (flagged). Keyboard shortcuts documented. | M | Usability walk-through with three people outside the team |
| P3-4 | **Feedback and failure states.** Skeletons for slow AI jobs, a visible job tray with progress and cancel, toasts with retry, offline banner, translated error codes from the API. | M | Every API error code maps to a message |
| P3-5 | **i18n completeness (E-07).** Single source of truth per feature, a script that diffs keys across languages and fails CI on missing keys, plural and date formatting through `Intl`. Indonesian and English first. | M | Key-diff check is green |
| P3-6 | **Accessibility.** Roving focus in the Dock, focus traps in dialogs, visible focus rings, contrast ≥ 4.5:1, `prefers-reduced-motion`, labelled form controls, axe checks in vitest for each page. | M | Zero critical axe violations |
| P3-7 | **Responsive and mobile.** Audit at 360 px; the Android remote UI is a first-class target. Touch targets ≥ 44 px, bottom navigation on small screens. | M | Screenshots at 360, 768, 1280 px reviewed |
| P3-8 | **Performance budget.** Route-level code splitting, lazy-load heavy views (mind map, games), image and sticker sizes, Lighthouse ≥ 90 performance and accessibility on the main routes. | M | Budget enforced in CI |
| P3-9 | **Design tokens.** Consolidate colors, spacing and type into tokens; dark mode parity check. | S | No hard-coded colors outside the token file |

**Exit gate P3:** a stranger can use the main loop without help, on a phone, with a screen reader's basic checks passing.

### Phase 4 — Hackathon feature set (target: 25 Nov – 12 Dec)

These are the features in the abstract. Build them as thin, demonstrable slices on top of P1/P2, in this order. Each one must be real before it appears in a slide.

| ID | Feature | Design | Size | Done when |
|---|---|---|---|---|
| P4-1 | **Team finder** (competitions) | Tables `team_posts`, `team_requests`, `team_members`; skills/interests as `text[]` + GIN on `peer_profiles`; endpoint `GET /api/v1/teams/suggestions?opportunity_id=` ranks by shared skills and complementary roles with the score shown to the user; request/accept/decline flow; shared checklist per team. Tied to existing `opportunities`. | L | Two accounts form a team for one competition end to end |
| P4-2 | **Reminders and deadlines** | `reminders` table, a scheduler task in `stuby-application` (tokio interval, idempotent, DB-locked with `FOR UPDATE SKIP LOCKED`), in-app notifications table, optional email; deadline-aware study plans from tracked opportunities. | L | A due reminder fires exactly once, after a restart too |
| P4-3 | **Guidebook deconstructor** | Upload a competition guidebook → structured checklist: eligibility, deadlines, deliverables, judging criteria, with citations to chunk ids; user can push items to the team checklist. | M | Run on the real STACK handbook and review the output by hand |
| P4-4 | **Feynman Teach-Back** | The learner explains a concept; the model grades against the source chunks (rubric JSON: accuracy, gaps, misconceptions), then asks one follow-up. Scores feed spaced repetition. | M | Rubric validated by schema; a human-labelled set of 20 answers agrees within one band most of the time |
| P4-5 | **Global materials** | Search OpenAlex, arXiv and Crossref (all have public APIs) through a server-side proxy with caching, timeouts and an allowlist of hosts; save a result as a document with attribution. | M | Searching and importing a paper works; failures degrade gracefully |
| P4-6 | **Notifications center** | Bell icon, unread count, mark-read; used by reminders, team requests and (later) community. | S | Realtime not required: polling every 30 s is fine |

Items 4–8 of the abstract not listed here are covered by P2 (notes, quiz, cards, mind map, chat, games). Keep one table in `docs/FEATURES.md` mapping every abstract feature to its phase and status.

**Exit gate P4:** the demo script (§8) runs end to end on a clean database with two accounts.

### Phase 5 — Community and Study Reels (target: 7 – 16 Dec, feature-flagged)

Only start this after P1 and P4-1 are done. Ship an MVP, label it "beta", keep the flag off by default.

| ID | Task | Size | Done when |
|---|---|---|---|
| P5-1 | **Graph and profiles.** `follows`, `friend_requests`, `blocks`, `mutes`; public profile page (reuses `peer_profiles`, with per-field visibility). | M | Follow, unfollow, block work and block hides content both ways |
| P5-2 | **Posts.** `posts(kind: text|study_card|material|achievement, visibility: public|followers|private, body, payload jsonb)`, `post_reactions`, `post_comments` with RLS via `app.is_following` / `app.is_blocked`. Keyset pagination. | L | Visibility matrix test: every (viewer, visibility, relationship) combination |
| P5-3 | **Feed.** "Following" feed, newest first, first. A simple, explainable "For you" later (recency × overlap with your subjects). No opaque ranking. | M | Feed query plan uses an index; p95 under 200 ms on 100k posts in a load test |
| P5-4 | **Study Reels (ADR-006).** Vertical swipeable cards generated from the user's own cards and notes; share a card as a post; "save to my deck" copies it into the viewer's spaced-repetition. Swipe, snap scrolling and keyboard support. | L | Cards can be shared, viewed and saved by another account |
| P5-5 | **Groups and AI tutor.** `groups`, `group_members`, pinned materials; a tutor chat grounded only on pinned chunks and citing them. | L | Tutor answers cite pinned material and refuse out-of-scope questions |
| P5-6 | **Moderation and safety.** Report, block, mute; rate limits on post/comment/follow; text moderation pass (LLM or word list) before public visibility for new accounts; moderator queue; image uploads **off** for the MVP; data export and account deletion. | L | A reported post is hidden from public views pending review; deletion removes all of a user's rows |

**Exit gate P5:** an abuse walkthrough (spam, harassment, scraping, impersonation) has written mitigations, and the flag can be switched off without a migration.

### Phase 6 — Operations, quality and release (continuous; final week is mostly this)

| ID | Task | Size | Done when |
|---|---|---|---|
| P6-1 | **Observability.** Structured JSON logs with request ids, `/metrics` (Prometheus) behind auth, error tracking, an uptime check on `/api/v1/health`. No tokens or passwords in logs (test it). | M | Dashboards show latency, errors, job queue depth, AI latency |
| P6-2 | **Backups and migrations.** Documented backup and restore drill; forward-only migrations with a checked-in rollback note; a CI job that applies all migrations to an empty DB and to a snapshot of the previous release. | M | A restore drill is performed once and timed |
| P6-3 | **Test pyramid.** Unit (core), property tests for parsers and scoring, Postgres integration tests (in CI now), API contract tests against an OpenAPI file, Playwright smoke tests for the five main journeys. Coverage report, no target obsession. | L | `npm run check` runs everything and passes on CI |
| P6-4 | **Release engineering.** Version in one place, changelog from conventional commits, signed Tauri builds for Windows and Linux (macOS and Android when time allows), a GitHub Release with checksums. | M | `v0.x.0` tag produces downloadable artifacts |
| P6-5 | **Deployment.** Reproducible Docker image, `deploy/linux` scripts updated, TLS via Caddy, environment checklist in `docs/DEPLOYMENT.md`, staging environment that mirrors production. | M | A teammate deploys from the docs alone |
| P6-6 | **Load and abuse test.** k6 script for login, feed and upload; confirm limits trigger and the server stays responsive. | M | No crash, limits hit as designed |
| P6-7 | **Privacy and compliance.** Privacy notice, data inventory, retention periods, deletion path (P5-6), consent for AI processing, no personal survey data in the repo. | M | Reviewed by a teammate against Indonesia's PDP Law obligations; legal advice is outside this plan |

---

## 6. Calendar

Today is **14 Nov 2026**. The deadlines below come from the team chats and handbook summary and **must be re-confirmed against the official handbook**: 18 Nov, 30 Nov, 7 Dec, 16 Dec. If 18 Nov is an abstract or registration deadline, P0 plus an accurate abstract is all it needs.

| Window | Focus | Gate |
|---|---|---|
| 14 – 17 Nov | **P0** complete; **H-1, H-2, H-3** (Supabase environments, region, lockdown) started. Abstract and slides aligned with §1 (no unbuilt feature shown as built) | P0 gate |
| 18 – 25 Nov | **P1** (A), **H-4..H-6, H-10, H-11** (A + D: pipeline, Supabase Auth, Docker, host), **P2-1/2/3** and **AI-1/3** (B), **P3-1/2/4** (C), demo script (D) | P1 gate, staging live |
| 25 – 30 Nov | **H-12..H-14** (deploy rollback, uptime, backups), **P2-5** first half, **P4-1** team finder, **P4-2** reminders; semifinal submission material built from the *running* app | Submission on 30 Nov |
| 1 – 7 Dec | **P2-5/6**, **P4-3/4/5**, **P3-5..8**, P6-3 smoke tests | P2 gate |
| 7 – 16 Dec | **H-15..H-17** (observability, cost sheet, demo runbook), **P5** MVP behind a flag, **P6** release, video and final pitch, rehearsals | P4 and P6 done by 14 Dec; 15–16 Dec is freeze, rehearsal and bug fixes only |

**Phase H cut list:** see the note under Phase H (never cut H-3, H-5, H-11, H-13, AI-1 with `Offline`).

**Cut list, in this order, if the schedule slips:** P5-5 (groups/tutor) → P5-3 "For you" → P2-6 (games) → P4-5 (global materials) → P5 entirely → P4-4 (teach-back). Never cut: P0, P1-3, P1-4, P2-1/2/3, P4-1.

---

## 7. Risks and rules

| Risk | Impact | Mitigation |
|---|---|---|
| Unofficial AI gateway disappears or rate-limits during judging | Core features dead mid-demo | ADR-008 offline provider; pre-generated demo data; a second provider adapter behind the trait |
| Supabase free project pauses or hits limits (500 MB database, 1 GB storage, 5 GB egress) during judging | Total outage or read-only database | Pro plan for the judging window or a keep-alive, uptime alerts, storage quotas, demo fallback (H-13, H-17) |
| Data API left on, or `service_role`/`anon` key misused | Cross-user data exposure | H-3: Data API off, grants revoked, advisor clean, no `service_role` key on the server |
| AI spend or rate limits spike (a viral demo, a loop in a job) | Budget burned, features down | Per-user and global caps, kill-switch, cache, offline provider (AI-3, AI-4) |
| Single host failure | Demo outage | Health-checked deploys with rollback, off-host backups, desktop fallback, recorded video (H-12, H-14, H-17) |
| Parser vulnerabilities and resource exhaustion | Server crash or compromise | Isolated crate, fuzzing, hard limits, run on a worker with a timeout, no shell-outs |
| Social scope balloons | Nothing finishes | Flag-gated MVP, §6 cut list, cards before video |
| No Rust toolchain on some teammates' machines | Unverified changes merged | CI is the source of truth; no merge on red |
| Moderation burden of public content | Abuse and legal exposure | New-account friction, report/block/mute, images off in MVP, flag defaults to off |
| Originality rules | Disqualification | Keep a log of what is team-written; cite third-party libraries and datasets; do not copy competitors' code or assets |
| "Planned as built" in the pitch | Penalty under the handbook | Every claim in slides maps to a row in `docs/FEATURES.md` with status `shipped` |
| Personal data from surveys or chats committed to git | Privacy breach | `/chats` ignored, scan history (P0-2), data inventory (P6-7) |

Scoring weights as understood from the handbook (verify): Problem Clarity 30 · Fit 20 · Value/Originality 25 · Feasibility 15 · Abstract Clarity 10. Feasibility and clarity are won by a small, honest, working product, which is why P0 and P2 come before P5.

---

## 8. Definition of done and the first 48 hours

**A task is done when:** code merged to `alpha` through a PR with green CI; tests cover the new behavior including at least one failure path; `docs/` updated if an API, table, config key or command changed; no new "TODO" without an issue; feature status updated in `docs/FEATURES.md`.

**Demo script (rehearse weekly):** sign up two students with campus emails → student A uploads a PDF → notes, quiz and cards appear → A tracks a competition and the guidebook deconstructor builds a checklist → A posts a team request → B sees a suggested match, requests to join, A accepts → shared checklist and reminder appear → (flagged) A shares a Study Reel card, B saves it to their deck.

**First 48 hours**

1. `git switch -c fix/auth-bypass` → P0-1 and P0-3 (one PR, nobody deploys `alpha` until it merges).
2. Rotate secrets and scan history (P0-2) in parallel; commit the `.gitignore` change.
3. P0-6 CI so the PR above is actually checked.
4. P0-4 README truth and the dead-link cleanup while CI runs.
5. In parallel (D): create the staging Supabase project, turn its Data API off, measure latency from Bandung (H-1, H-2, H-3).
6. Team meeting: confirm deadlines against the handbook, assign workstreams A–D, agree on the cut list.

---

*Companion documents: `docs/HOSTING.md`, `docs/AI.md`, `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/API.md`, `docs/SECURITY.md`, `docs/DEPLOYMENT.md`, `docs/TESTING.md`, `docs/CONTRIBUTING.md`, `docs/FEATURES.md`, `docs/SOCIAL_DESIGN.md`, `docs/adr/`.*
