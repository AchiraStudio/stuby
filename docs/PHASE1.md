# Phase 1 implementation brief: real accounts and a real security boundary

Status: draft · written 2026-11-14 on branch `alpha` · implements `plan.md` §5 Phase 1 (P1-1 … P1-11)
Window in the plan: 18 – 25 Nov. Exit gate: **two real accounts on one server cannot see each other's private data, and the isolation test runs in CI.**

This brief turns the Phase 1 table into pull-request-sized slices with file-level changes, designs for the parts the plan leaves open, tests, and the decisions the team must make first. It was written from a read of the code on 2026-11-14. `cargo check --workspace --all-targets` passes on this checkout (rustc 1.96.0). No tests were run and no Postgres was available, so every behavioural claim below is from reading, not from running.

---

## 1. Read this first

### 1.1 Phase 1 cannot start on top of the current auth code

S-01 is still present: `crates/stuby-api/src/routes/auth_extract.rs` still accepts `Authorization: Bearer <anything>`, `X-User-Id` and `X-User-Role`, and upserts into `app_users`. P1-5 ("no header influences a role") and P1-8 (session rules) rewrite the same file. **Slice 0 below (P0-1 and P0-3) must merge first**, or Phase 1 would be built on a bypass.

One extra hazard found while reading, not in the plan: migration `0002` installs trigger `trg_app_users_owner_admin`, which makes **any** `app_users` row with `label = 'owner'` an admin. Under S-01 an attacker sends `Authorization: Bearer owner`, the extractor inserts `label = 'owner'`, and the trigger grants admin in the database itself. Migration 0003 drops it, but **check any deployed database for forged rows before applying 0003** (§4, step 3).

### 1.2 Two of the plan's assumptions to correct

- The plan header says there is no Rust toolchain. There is one here (`rustc 1.96.0`, pinned by `rust-toolchain.toml`). Postgres is still missing locally, but `cargo run -p stuby-devdb` starts an embedded Postgres without Docker (see `crates/stuby-storage/src/testing.rs`), so the `*_pg` tests can run on a developer machine.
- P1-2 says `email` is `citext`. This brief uses `text` plus a unique index on `lower(email)` instead (reason in §4): no extension to enable on Supabase, and the same index works in SQLite.

### 1.3 Decisions needed before coding (details in §9)

| # | Decision | Recommendation |
|---|---|---|
| D-1 | Build native Argon2 accounts now, or wait for Supabase Auth (H-6)? | Native first behind a small seam; swap later if H-6 lands |
| D-2 | Which email domains count as "campus"? | Needs the team: `itb.ac.id` and which others? |
| D-3 | Which SMTP provider and sender address for staging? | Needs an owner; blocks end-to-end verification tests on staging |
| D-4 | What happens to the existing owner's study data? | Attach the bootstrap admin email to the existing owner row |

---

## 2. What the code does today (verified by reading)

| Area | Fact | Where |
|---|---|---|
| Identity | One owner. `ensure_owner` returns the first `app_users` row (or creates one). Every pooled connection gets `set_config('app.user_id', owner, false)` in `after_connect`. | `crates/stuby-storage/src/migrate.rs`, `db.rs` L252 |
| Handlers | About 37 non-test uses of `app.db` (grep count) go through one `Db` bound to the owner. `handlers::dispatch(&state.app, …)` has no notion of "which user". | `crates/stuby-application/src/handlers/*`, `legacy.rs` `rpc` |
| Legacy auth | `require_auth` accepts a session only if its user equals `app.db.user_id()`: a second user could never pass. | `legacy.rs` L62 |
| v1 auth | `AuthUser` (S-01). Role comes from a header. | `routes/auth_extract.rs` |
| Sessions | Hash-only tokens, `SessionStore` on its own 4-connection pool, absolute expiry only, no idle expiry, no session public id. | `crates/stuby-storage/src/sessions.rs` |
| Login | One password (`Auth`), `LoginLimiter` in memory per IP. `client_key` trusts the **first** `X-Forwarded-For` entry when `TRUST_PROXY=1`. | `crates/stuby-api/src/auth.rs`, `legacy.rs` L38 |
| RLS | Policy `owner_isolation` on every study table keyed to `app.user_id`; `app_users` and `sessions` have a `server_only` policy for `belajar_app`. | `0001_baseline.sql` L347-370 |
| Grants | `0001` granted DML on **all tables that existed then**. `0002` grants its own tables explicitly. **Any new table needs its own `GRANT`.** | `0001` L373, `0002` L209 |
| Config | `APP_PASSWORD` is required by `Config::from_lookup`; there is no mode switch. | `crates/stuby-server/src/config.rs` |
| Jobs | `jobs::recover(&db)` runs once at startup, unscoped, and updates `jobs`, `documents`, `attempts`, `chat_sessions` across all users. | `crates/stuby-application/src/jobs.rs` L138 |
| SQLite | Offline mode has `app_users` and `sessions` but no RLS, one fixed owner (`LOCAL_OWNER`). | `migrations_sqlite/0001_local.sql` |

**Consequence for P1-3 (important):** once the pool stops carrying an owner, `jobs::recover` would run with no `app.user_id`, every policy compares `user_id = NULL`, and the `UPDATE`s would silently touch **zero rows**. Fail-closed is the correct behaviour for requests, but startup recovery needs an explicit system path (§5, "System scope").

---

## 3. Slices (one PR each, in this order)

```
Slice 0  P0-1, P0-3          auth bypass fix + tests          (prerequisite, workstream A)
Slice 1  P1-1, P1-2          config + migration 0003          (A)
Slice 2  P1-3                per-request DB scope + isolation (A)  <- the gate
Slice 3  P1-4, P1-5, P1-8    accounts, roles, session rules   (A)
Slice 4  P1-6                persistent abuse limits          (A)
Slice 5  P1-7                frontend auth flow               (C, can start after the §6 contract is agreed)
Slice 6  P1-9, P1-10, P1-11  Tauri, headers, CI checks        (any, parallel; P1-11 needs P0-6)
```

Slices 5 and 6 do not depend on 2-4 being merged. Slice 5 can be built against `app/src/dev/mockApi.ts` once §6 is agreed.

### Slice 0: prerequisite (P0-1, P0-3)

Not Phase 1 work, listed so nobody starts Slice 3 before it. Notes that affect Phase 1:

- Do not just wrap `/api/v1` in `require_auth`. Public opportunity reads must stay public. Split `routes::v1()` into a `public` router (health, opportunity GETs using `OptionalAuthUser`) and a `protected` router with `route_layer(require_auth)`.
- Make `SessionStore::lookup` return more than a user id. Slice 3 needs `role`, `status` and `last_seen_at` from the same query, so give it its final shape now: `SessionUser { user_id, role, status, session_public_id }`, loaded with one `JOIN` of `sessions` and `app_users`. `AuthUser` then needs **zero** extra queries.
- Test helper for P0-3: `create_session_for(user)` that inserts a user and a session through `SessionStore` and returns a `Cookie: sid=…` header. Slices 2 and 3 reuse it.

### Slice 1: config and migration 0003 (P1-1, P1-2)

**Config** (`crates/stuby-server/src/config.rs`). Add:

| Key | Type | Rule |
|---|---|---|
| `AUTH_MODE` | `single` (default) \| `multi` | `local()` (desktop/Android) is always `single`; `multi` with `LOCAL_DB` is an error |
| `ALLOWED_EMAIL_DOMAINS` | comma list | required in `multi` |
| `PUBLIC_BASE_URL` | URL | required in `multi`; must be `https://` unless host is `localhost`/`127.0.0.1` |
| `MAIL_TRANSPORT` | `smtp` \| `log` | required in `multi`; `log` is refused when `COOKIE_SECURE=1` (it would print links) |
| `MAIL_SMTP_URL`, `MAIL_FROM` | string | required when transport is `smtp`; never printed by `Debug` |
| `BOOTSTRAP_ADMIN_EMAIL` | email | optional |
| `SESSION_IDLE_DAYS` | int, default 14 | used by Slice 3 |

Also: `APP_PASSWORD` stays required only in `single`. `COOKIE_SECURE` must be `1` in `multi` unless `PUBLIC_BASE_URL` is localhost. Put the validation in `from_lookup` so it is unit-testable like the existing tests, with messages in the existing Indonesian style (`"X wajib diisi"` / `"X tidak valid: …"`). Extend the existing `debug_output_never_contains_secrets` test to cover `MAIL_SMTP_URL`.

**Migration `crates/stuby-storage/migrations/0003_accounts.sql`** (epoch-second `double precision` timestamps, matching 0001; do not introduce `timestamptz`):

```sql
-- 1. Normalise anything S-01 could have written, BEFORE adding constraints.
UPDATE app_users SET role = 'student' WHERE role NOT IN ('student','moderator','admin');
UPDATE app_users SET is_admin = CASE WHEN role = 'admin' THEN 1 ELSE 0 END;

-- 2. The label = 'owner' admin trigger is a privilege-escalation hazard in multi mode.
DROP TRIGGER IF EXISTS trg_app_users_owner_admin ON app_users;
DROP FUNCTION IF EXISTS set_owner_admin();

ALTER TABLE app_users
  ADD COLUMN email             text,
  ADD COLUMN email_verified_at double precision,
  ADD COLUMN password_hash     text,                       -- NULL for the single-mode owner
  ADD COLUMN display_name      text,
  ADD COLUMN status            text NOT NULL DEFAULT 'active',
  ADD CONSTRAINT app_users_status_chk CHECK (status IN ('active','suspended')),
  ADD CONSTRAINT app_users_role_chk   CHECK (role IN ('student','moderator','admin')),
  ADD CONSTRAINT app_users_admin_chk  CHECK ((is_admin = 1) = (role = 'admin'));
CREATE UNIQUE INDEX uq_app_users_email ON app_users (lower(email)) WHERE email IS NOT NULL;

-- 3. Sessions: idle expiry and a non-guessable id the UI can show and revoke.
ALTER TABLE sessions
  ADD COLUMN public_id    uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN last_seen_at double precision;
CREATE UNIQUE INDEX uq_sessions_public_id ON sessions(public_id);

-- 4. One-time tokens (only the SHA-256 is stored, like sessions).
CREATE TABLE email_verifications (
  id         bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  created_at double precision NOT NULL,
  expires_at double precision NOT NULL,
  used_at    double precision
);
CREATE TABLE password_resets ( /* same columns */ );
CREATE INDEX idx_email_verifications_user ON email_verifications(user_id);
CREATE INDEX idx_password_resets_user ON password_resets(user_id);

-- 5. Counters for P1-6.
CREATE TABLE login_attempts (
  id      bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  bucket  text NOT NULL,              -- 'login_ip' | 'login_acct' | 'signup_ip' | 'reset_acct' | ...
  subject text NOT NULL,              -- IP or SHA-256 of the normalised email
  at      double precision NOT NULL
);
CREATE INDEX idx_login_attempts ON login_attempts(bucket, subject, at);

-- 6. Auth tables are server-only, like sessions in 0001. New tables are NOT covered by 0001's grants.
ALTER TABLE email_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE password_resets     ENABLE ROW LEVEL SECURITY;
ALTER TABLE login_attempts      ENABLE ROW LEVEL SECURITY;
CREATE POLICY server_only ON email_verifications TO belajar_app USING (true) WITH CHECK (true);
CREATE POLICY server_only ON password_resets     TO belajar_app USING (true) WITH CHECK (true);
CREATE POLICY server_only ON login_attempts      TO belajar_app USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON email_verifications, password_resets, login_attempts TO belajar_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO belajar_app;
-- repeat the anon/authenticated REVOKE block from 0001 (Supabase grants new tables to its API roles)

-- Rollback note (forward-only policy, P6-2): drop the three tables, drop the added columns and
-- constraints, recreate set_owner_admin() from 0002. Do not roll back after real accounts exist.
```

Why `lower(email)` and not `citext`: normalise email to lowercase in code, enforce uniqueness in the index, no extension needed on Supabase, and SQLite supports expression indexes, so one rule serves both engines.

**SQLite `migrations_sqlite/0002_accounts.sql`:** add `sessions.last_seen_at`, `sessions.public_id` (text, filled in code), and the `app_users` columns, so the single `SessionStore::lookup` join works on both engines. No token tables, no RLS: `single` mode has no signup. (This is a slightly larger mirror than "reduced version", chosen so there is one query, not two.)

**Tests:** config validation matrix (each rule above, both modes); migration applies to a fresh database and to a database already at 0002 containing an `owner` row and a forged row; SQLite migration applies; the `owner`-label trigger no longer exists.

### Slice 2: per-request database scope (P1-3), the gate

This is the largest and riskiest slice and the one the exit gate depends on. Design:

**Fail-closed pool.** Add `Db::connect_scoped(options, max_connections)`. It builds the same pool as `Db::connect` but **without** the `after_connect` `set_config`. A query on an unscoped connection sees no rows (policies compare to `NULL`) and cannot insert (the `user_id` default is `NULL`, which violates `NOT NULL`). `single` mode keeps `Db::connect` unchanged. `ensure_owner` is not called in `multi`.

**A scoped handle, so the 37 call sites do not change.**

```rust
impl Db {
    /// A handle for one user. Cheap clone of the pool. Each statement runs as
    /// BEGIN; set_config('app.user_id', $1, true); <statement>; COMMIT.
    pub fn scoped(&self, user_id: Uuid) -> Db { ... }   // no-op returning self on SQLite
}
impl App {
    pub fn for_user(&self, user_id: Uuid) -> App { App { db: self.db.scoped(user_id), ..self.clone() } }
}
```

- `Db::begin()` on a scoped handle sets the config right after `BEGIN`, so explicit transactions are scoped too.
- `set_config(..., true)` is transaction-local (ADR-004), which makes it safe under both the session pooler and the transaction pooler (H-5).
- `legacy::rpc` and the v1 handlers call `state.app.for_user(user.user_id)`; nothing inside `handlers/*` changes.

**Cost, and what to do about it.** A standalone statement becomes four round trips instead of one (`BEGIN`, `set_config`, query, `COMMIT`). ADR-011 puts the server in the same region as the database, where a round trip is a few milliseconds, so this should be acceptable; with today's Mumbai database and a Bandung client (100-300 ms per trip, per the comment in `db.rs`) it is not. Order of work: build the simple version, measure on staging after H-2, and only then optimise. If needed the optimisation is **one transaction per request** (an axum extractor that opens it and a handler-level `Db` that reuses it), which costs three extra round trips per request instead of per statement.

**System scope.** Some work has no user: `jobs::recover` at startup, the reminder scheduler (P4-2), session purge. Do not give the app role `BYPASSRLS`. Instead add `SECURITY DEFINER` functions owned by the migration role for exactly those tasks (for example `app.recover_jobs()`), granted to `belajar_app`, and call those. For Slice 2 only `recover_jobs()` is needed; add it in migration `0004`, with a test that it works on a pool with no scope.

**Background jobs.** `jobs.rs` spawns tasks from `app`; make sure the clone captured by the job is the scoped one (`state.app.for_user(...)`), and add a test that a job started by user A cannot write to user B's rows.

**Ownership checks.** Delete `check_tracked_owner`'s `SET LOCAL row_security = off` (`stuby-storage/src/tracking.rs` L200). With a scoped handle, `SELECT … WHERE id = $1` on another user's tracked row returns no row; answer **404, not 403**, so ids cannot be probed. Review the other hand-written `WHERE user_id = $1` filters in `routes/tracking.rs` and `routes/profiles.rs`: keep them (defence in depth) but make sure a test passes when they are removed.

**The gate test** (`crates/stuby-storage/tests/isolation.rs`, uses `stuby_storage::testing`):

1. Create users A and B. A, through a scoped handle, inserts one row into every owner-isolated table.
2. B, scoped, runs `SELECT * FROM <table>` with **no `WHERE`**: zero rows. `UPDATE` and `DELETE` affect zero rows. `INSERT` with `user_id = A` fails the `WITH CHECK`.
3. An **unscoped** handle sees zero rows and cannot insert.
4. **Guard test so new tables cannot be forgotten:** query `information_schema.columns` for every `public` table with a `user_id` column and assert each has `relrowsecurity` and `relforcerowsecurity`, or is on a short reviewed allow-list (`sessions`, token tables). A future migration that adds an unprotected table fails CI.
5. Peer profiles and tracked opportunities have visibility rules beyond owner isolation: assert them separately (admin sees all tracked rows, B sees only A's *public* profile fields per the 0002 policy).

Exit criteria for the slice: the test above passes against a real Postgres, and `grep` finds no `row_security = off`.

### Slice 3: accounts, roles, sessions (P1-4, P1-5, P1-8)

Assumes decision D-1 (native). If H-6 lands first, only the identity calls change; the `sid` session, mapping and uniform errors below stay.

**New code**

| File | Purpose |
|---|---|
| `crates/stuby-core/src/email.rs` | Pure functions: `normalize(&str) -> Option<String>` (trim, lowercase, one `@`, ASCII only for now, length caps) and `domain_allowed(email, &[domain])`. A domain matches when the host equals an allowed entry **or ends with `.` + entry**, so `students.itb.ac.id` matches `itb.ac.id` but `evilitb.ac.id` does not. Property-test it. |
| `crates/stuby-storage/src/accounts.rs` | `AccountStore` on the same unscoped pool style as `SessionStore`: `create_user`, `find_by_email`, `set_password`, `mark_verified`, `issue_token(kind)`, `consume_token(kind, hash, now)`. Token consumption is a single atomic statement: `UPDATE … SET used_at = $now WHERE token_hash = $1 AND used_at IS NULL AND expires_at > $now RETURNING user_id`. |
| `crates/stuby-api/src/passwords.rs` | Argon2id `hash` / `verify` on `spawn_blocking` (reuse the pattern in `auth.rs`), a precomputed dummy hash so a **missing account costs the same time as a wrong password**, password policy (10-128 characters, not equal to the email). |
| `crates/stuby-api/src/mail.rs` | `trait Mailer { async fn send(&self, to, subject, text) }` with `Smtp` (new dependency `lettre` with rustls; needs a `cargo deny` look, P1-11), `Log` (dev only) and `Memory` (tests, lets a test read the link). |
| `crates/stuby-api/src/routes/auth.rs` | The endpoints in §6. Return 404 for all of them when `AUTH_MODE=single`. |

**Behaviour rules**

- **No account enumeration.** `signup` and `forgot` always answer `202` with the same body. For an already-registered email, `signup` sends a "you already have an account" mail instead of a verification link. `login` answers one generic `401`; only after the password is correct and the account is unverified does it say "verify your email".
- **Verification links never act on GET.** The mail links to an SPA route (`/verify?token=…`); the page `POST`s the token. This stops mail scanners and link previews from consuming it. TTL 24 h for verification, 1 h for reset, single use.
- Login requires a verified email and `status = 'active'`.
- **Roles (P1-5).** `AuthUser.role` comes from the `SessionUser` join. Add an `AdminUser` / `require_role` extractor and use it on opportunity create, update and delete and on unpublished reads. Delete `parse_or_deterministic_uuid`, the header branches and the `app_users` upsert (done in Slice 0). Bootstrap: at startup in `multi`, if `BOOTSTRAP_ADMIN_EMAIL` is set and no admin has it, give the **existing owner row** (`email IS NULL`, oldest) that email and `role = 'admin'` (D-4), or create the account if there is no owner row. The admin sets a password through the normal reset flow. Never demote automatically; log the bootstrap without the email.
- **Session rules (P1-8), enforced inside the lookup SQL:** absolute expiry (`expires_at`), idle expiry (`last_seen_at + SESSION_IDLE_DAYS`), `status = 'active'`. Touch `last_seen_at` at most once every 5 minutes (a conditional `UPDATE`, so reads do not write every request). **Rotate on login:** revoke any session the request already presents, then issue a new token. **Revoke all** on password change and on reset. List sessions by `public_id`, never by the sequential `id`, and let a user revoke one.
- **CSRF.** The cookie is `SameSite=Strict`; additionally reject state-changing requests whose `Origin` is present and not equal to `PUBLIC_BASE_URL`'s origin, and require `Content-Type: application/json`. Cheap, and covers browsers that treat Strict loosely.
- **Legacy surface in `multi`.** `legacy::is_authenticated` must stop comparing to `db.user_id()`; it returns the `SessionUser`, `require_auth` stores it in request extensions, and `rpc` uses `state.app.for_user(user.user_id)`. `/api/login` (owner password) is disabled in `multi`. `/api/session` additionally returns `{ mode, user: { id, email, displayName, role } }` so the frontend can choose the right screen (keep `authenticated` for compatibility).

**Tests** (add to the helper from Slice 0): forged headers rejected on every protected route; signup → mail captured → verify → login happy path; expired, reused and tampered tokens each fail; unverified and suspended users cannot log in; non-campus email rejected; identical response bodies and similar timings for "exists" and "does not exist"; reset revokes other sessions; idle-expired and revoked sessions fail; role cannot be influenced by any header or body field; `single` mode returns 404 on `/api/v1/auth/*` and still logs in with the password.

### Slice 4: persistent abuse limits (P1-6)

- Replace `LoginLimiter` (memory, per IP) with a DB-backed limiter over `login_attempts`: count rows in a window, insert, purge old rows from the existing session-purge tick. Keep the in-memory limiter as a cheap first check in `single` mode.
- Suggested starting limits (tune after the load test, P6-6): login 6 per minute per IP **and** 10 per 15 minutes per account; signup 5 per hour per IP; forgot/reset 3 per hour per account and 10 per hour per IP; verification mail resend 3 per hour per account; a global cap of outbound mail per day so a script cannot burn the SMTP quota.
- **Progressive delay, not lockout.** After repeated failures for an account, delay responses (up to a ceiling) instead of locking it; a lockout lets an attacker disable a victim's account.
- `security_events` table (migration `0004`, with the `recover_jobs()` function): `user_id` nullable, `kind`, `ip`, `user_agent`, `detail jsonb`, `at`. Kinds: `signup`, `verify`, `login_ok`, `login_fail`, `logout_all`, `reset_requested`, `reset_done`, `role_changed`, `rate_limited`, `bootstrap_admin`. Never store tokens, passwords or full email addresses in `detail`. Index `(user_id, at)` and `(kind, at)`.
- **`client_key` fix:** it currently takes the **first** `X-Forwarded-For` entry, which a client controls if the proxy appends instead of overwriting. Either document that Caddy must overwrite the header (H-11 says it does) and test it, or take the right-most trusted hop. Pick one and write it in `docs/DEPLOYMENT.md`.
- Tests: limits survive a server restart; per-account and per-IP limits trigger independently; events are written for each kind.

### Slice 5: frontend auth flow (P1-7)

Files under `app/src/features/auth/` (`AuthGate.tsx`, `LoginView.tsx` exist). Add `SignupView`, `VerifyEmailView`, `ForgotPasswordView`, `ResetPasswordView`, and a "Sessions" panel in settings (list, revoke one, "log out everywhere"). The gate reads `mode` from `/api/session`: `single` shows the existing owner-password screen unchanged; `multi` shows email + password with links to sign up and reset. The existing `UNAUTHORIZED_EVENT` handling covers session expiry mid-use; show a translated "session expired" notice and call `dropCache` (already used on logout). Update `app/src/dev/mockApi.ts` and `auth.test.tsx`. Add the new strings to all eight `messages*.ts` files (E-07 says there is no missing-key check yet, so review by hand until P3-5). Accessibility basics for forms: labelled inputs, `autocomplete` attributes (`email`, `current-password`, `new-password`), error text tied to fields with `aria-describedby`, no password rules hidden until failure.

### Slice 6: hardening and CI (P1-9, P1-10, P1-11)

- **P1-9 Tauri.** `app/src-tauri/capabilities/default.json` grants window commands to `http://127.0.0.1:*/*` and `http://localhost:*/*`, and includes `core:webview:allow-internal-toggle-devtools`. Two changes: move the devtools permission into a separate capability that exists only in debug builds, and pin the remote URL to the port the embedded server actually bound. Capabilities are static JSON, so pinning needs either a reserved port with a fail-closed fallback or a capability registered at runtime after the port is known; **check the Tauri 2 documentation for the supported runtime API before choosing**, this brief has not verified it. Test: a page on another loopback port cannot call a window command.
- **P1-10 headers.** The CSP lives in `legacy::security_headers`. Add `Permissions-Policy` (deny camera, microphone, geolocation, etc.), `Strict-Transport-Security` only when `cookie_secure` is on (it is meaningless over plain HTTP), and a `report-uri` endpoint enabled in staging only. Make sure Caddy does not add a second CSP. Verify with a full click-through of the built SPA and an empty console.
- **P1-11 CI.** Add `cargo audit`, `cargo deny check`, and `npm audit --omit=dev` jobs. These need P0-6 (CI that actually runs, on `alpha`) first. The isolation test also needs the Postgres 16 service from P0-6; without it the exit gate cannot be met in CI.

---

## 4. Order of operations on day one

1. Slice 0 PR (or confirm it is in review). Do not deploy `alpha` anywhere before it merges.
2. Settle D-1 to D-4 in a 30-minute call; record the answers at the bottom of this file.
3. **Inspect any deployed database before applying 0003:** `SELECT id, label, role, is_admin, created_at FROM app_users ORDER BY created_at`: look at every row other than the real owner, and at any with `role <> 'student'`. Rows that exist only because of S-01 (labels that are bearer strings, `student-default`, `admin-user`) should be deleted, with their data, before multi-user mode is switched on. On a fresh staging project this is a no-op.
4. Slice 1 PR, then Slice 2. Start Slice 5 in parallel from the §6 contract.

## 5. Staging checklist for the exit gate

- [ ] Staging runs with `AUTH_MODE=multi`, HTTPS, `COOKIE_SECURE=1`, a real mail transport.
- [ ] Two campus-email accounts sign up, verify and log in on different browsers.
- [ ] Account A creates a subject, uploads/creates a document, tracks an opportunity; account B sees none of it through the UI **and** through direct API calls (replay A's ids against B's session: expect 404).
- [ ] A non-campus email is refused.
- [ ] Forged `Authorization`, `X-User-Id`, `X-User-Role` headers are refused on every protected route.
- [ ] The isolation test and the table-guard test are green in CI on Postgres 16.
- [ ] `single` mode still works: desktop build starts and logs in without configuration.

## 6. API contract (agree this, then C and A can work in parallel)

All under `/api/v1/auth`, JSON, errors use the existing v1 error model (`{"error":{"code","message","retryable"}}`). Messages are translated in the frontend by `code`.

| Method and path | Body | Success | Notes |
|---|---|---|---|
| `POST /signup` | `{email, password, displayName}` | `202 {}` | Same answer whether or not the email exists |
| `POST /verify` | `{token}` | `200 {}` | Does not log in |
| `POST /resend-verification` | `{email}` | `202 {}` | Rate limited |
| `POST /login` | `{email, password}` | `200 {user}` + `Set-Cookie: sid` | Generic `401 invalid_credentials`; `403 email_not_verified` only after a correct password |
| `POST /logout` | none | `200 {}` | Clears cookie, revokes this session |
| `POST /logout-all` | none | `200 {revoked: n}` | |
| `POST /forgot` | `{email}` | `202 {}` | |
| `POST /reset` | `{token, password}` | `200 {}` | Revokes all sessions |
| `GET /me` | none | `200 {id,email,displayName,role}` | `401` when anonymous |
| `GET /sessions` | none | `200 [{id (public), createdAt, lastSeenAt, userAgent, current}]` | |
| `DELETE /sessions/{id}` | none | `204` | Only the caller's own sessions; otherwise `404` |

Error codes to translate: `invalid_credentials`, `email_not_verified`, `email_domain_not_allowed`, `weak_password`, `token_invalid` (covers expired, used and unknown, deliberately one code), `rate_limited` (with `retryAfterSeconds`), `account_suspended`.

## 7. What this phase does not do

Supabase Auth integration (H-6), OAuth, 2FA, email change, account deletion and data export (P5-6), image/avatar upload, moderation. `moderator` exists as a role value but nothing checks it until P5.

## 8. Risks specific to Phase 1

| Risk | Mitigation |
|---|---|
| Per-statement transactions make pages slow against a remote database | ADR-011 co-location; measure on staging; fall back to one transaction per request (§Slice 2) |
| A handler or job runs with no scope and silently does nothing | The fail-closed design makes this a visible bug (empty results), not a leak; add a debug assertion that logs when a scoped-only table is queried on an unscoped handle |
| New table added later without RLS | The `information_schema` guard test in Slice 2 |
| Mail provider limits or deliverability stop signups during judging | Pre-verify the judge/demo accounts; keep `MAIL_TRANSPORT=log` out of staging; an admin-side "mark verified" command for emergencies |
| `lettre` and Argon2 add dependency and CPU cost | `cargo deny` in P1-11; Argon2 on `spawn_blocking` with a concurrency cap so a login flood cannot starve the runtime |
| Two modes double the test matrix | Run the auth tests in both modes from one parameterised helper; desktop CI job stays on `single` |

## 9. Open decisions (fill in)

| # | Question | Options | Answer | Decided by / date |
|---|---|---|---|---|
| D-1 | Identity backend | Native Argon2 now (recommended) · wait for H-6 Supabase Auth | | |
| D-2 | Campus email domains | `itb.ac.id` + ? | | |
| D-3 | SMTP provider, sender address, owner of the credentials | | | |
| D-4 | Existing owner data | Attach bootstrap admin email to the existing owner row (recommended) · start clean | | |
| D-5 | Is email verification mandatory for the demo accounts? | Yes (recommended) · pre-verified seed accounts for the demo only | | |

## 10. Effort and what to cut

Using the plan's sizes: Slice 1 M, Slice 2 L, Slice 3 L, Slice 4 M, Slice 5 M, Slice 6 S+S+S. Roughly 9-12 focused days of backend work plus 2-3 days of frontend, against the plan's 18-25 Nov window, so it is tight with two people on workstream A. If it slips, cut in this order: the CSP report endpoint (P1-10), the sessions list UI (keep "log out everywhere"), Tauri pinning (P1-9) down to just removing devtools from release builds, per-account progressive delay (keep per-IP and per-account counters). **Never cut:** Slice 0, Slice 2, the signup/verify/login/reset core of Slice 3, and the CI isolation test.
