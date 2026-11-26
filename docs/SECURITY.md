# Security

Living document. The audit date is 2026-11-14. Status words: **open**, **planned** (has a plan task), **mitigated**.

## 1. Reporting

Do not open public issues for vulnerabilities. Email the maintainers privately (add the address here before release).

## 2. Known issues

| ID | Severity | Summary | Status |
|---|---|---|---|
| S-01 | Critical | `/api/v1` `AuthUser` trusted forged headers (`Authorization`, `X-User-Id`, `X-User-Role`) | mitigated (session-cookie-only auth + DB role lookup on `fix/auth-bypass`) |
| S-02 | High | `app.user_id` set per pooled Postgres connection (local SQLite now isolates each signed-up user in `<data_dir>/users/<user_id>.db`; Postgres per-request RLS still needed for multi-user cloud) | partial → planned P1-3 (Postgres) |
| S-03 | High | `SET LOCAL row_security = off` with discarded result in `check_tracked_owner` | planned P1-3 |
| S-04 | High | AI client defaults to plain HTTP to a raw IP; token sent in clear | planned P0-5 |
| S-05 | Medium | Login limiter in memory, per address only | planned P1-6 |
| S-06 | Medium | Credentials pasted into the team chat export; history not scanned | open → P0-2 |
| S-07 | Medium | Tauri capability applies to any loopback origin; devtools permission in release | planned P1-9 |
| S-08 | Medium | Future upload and parser attack surface | planned P2-1/2 |
| S-10 | Medium | Supabase's Data API exposes `public` with grants to `anon`/`authenticated`/`service_role` by default; Stuby never uses it. Current dashboard setting not verified | open → H-3 |
| S-09 | Low | Test-harness auth path compiled into production | open → P0-1 |

Details and evidence: `plan.md` §2.1.

## 3. What is already good

- No SQL built from strings in non-test code; `SqlSafeStr` + bound arguments.
- Session tokens: two concatenated UUIDv4 values (about 244 random bits), only the SHA-256 hash stored, cookie `HttpOnly` + `SameSite=Strict`.
- Argon2id password hashing for both local multi-account sign-up/sign-in (`app_users.password_hash`) and owner login; local-dev mode (`stuby-server --local`) enforces loopback-only binding; local-login token is one-shot and constant-time.
- Local SQLite multi-account isolation: each signed-up account gets its own `<data_dir>/users/<user_id>.db` and `<files_dir>/users/<user_id>` directory, while `sync_state` and `sync_outbox` stay scoped per `user_id` and ready for Supabase sync.
- Restricted DB role without `BYPASSRLS`; `FORCE ROW LEVEL SECURITY` in the baseline.
- Request body limits (4 KB login, 1 MB RPC); CSP and other headers set in `legacy::security_headers`.
- systemd unit with `NoNewPrivileges`, `ProtectSystem=strict`, namespace and syscall restrictions (`deploy/linux/stuby.service`).

## 4. Threat model (summary)

| Asset | Threat | Control |
|---|---|---|
| Accounts | Credential stuffing, enumeration, takeover | Argon2id, uniform errors, per-IP and per-account limits, verification, session rotation |
| Private study data | Cross-user read/write | Per-request RLS scope (ADR-004) + isolation test in CI |
| Uploads | Malicious or oversized files, path traversal, parser bugs | Allowlist + magic bytes, server-side names, size/page/time limits, fuzzing, isolated crate |
| AI | Prompt injection through documents, data exfiltration, cost abuse | Delimited untrusted content, schema-validated output, per-user budgets, no tool access for the model |
| Social content | Spam, harassment, scraping, impersonation | Report/block/mute, rate limits, new-account friction, no image uploads in MVP |
| Secrets | Leak via git, logs, client bundle | Gitleaks in CI, no tokens in logs (tested), server-only env |
| Desktop shell | Local page abusing Tauri commands | Restrict remote URLs to the embedded port, minimal permissions |

## 5. Rules for contributors

1. Identity comes from the session, never from a header you can set from a browser.
2. Authorization lives in the database (RLS) and is re-checked in the handler; tests prove both.
3. Never log request bodies, cookies, tokens or passwords.
4. No `unwrap()` on input paths; return typed errors.
5. New dependencies need a reason in the PR; CI runs `cargo audit`, `cargo deny`, `npm audit` (plan P1-11).
6. Secrets only in `.env` (git-ignored) or the deployment secret store. If one leaks, rotate first, then clean history.

## 6. Hardening checklist before any public deployment

- [ ] P0-1 merged and regression tests green
- [ ] Secrets rotated, history scanned
- [ ] `COOKIE_SECURE=1`, `TRUST_PROXY=1` only behind a proxy that overwrites `X-Forwarded-For` (see `deploy/linux/Caddyfile.example`)
- [ ] HTTPS and HSTS
- [ ] DB role is `belajar_app` (no BYPASSRLS); admin URL unset in production
- [ ] Supabase Data API **off**, Security Advisor clean, `service_role` key not on the server (`docs/HOSTING.md` §3)
- [ ] Supabase Auth redirect URLs exact, custom SMTP set, campus-domain check enforced in the server and the database
- [ ] Storage bucket private; downloads only through signed URLs
- [ ] AI kill-switch and budgets configured (`docs/AI.md` §4)
- [ ] AI gateway URL is `https://`
- [ ] Backups configured and a restore drill done
- [ ] Rate limits verified by a load test
