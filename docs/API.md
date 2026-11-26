# API

Two surfaces coexist. New work goes into `/api/v1`; the RPC surface only shrinks (plan P2-5 retires its stubs).

## 1. Auth & session endpoints (public)

| Method | Path | Notes |
|---|---|---|
| POST | `/api/signup`, `/api/v1/auth/signup` | Body ≤ 4 KB (`{ display_name, email, password }`). Validates email & password (min 8 chars), hashes with Argon2id, creates local UUID account + `sync_state` + `sync_outbox` entry, sets `sid` cookie, returns `201 Created` `{ ok, user }`. Returns `409 Conflict` on duplicate email. |
| POST | `/api/login`, `/api/v1/auth/login` | Body ≤ 4 KB (`{ email, password }` or legacy single-owner `{ password }`). Argon2id check, limiter 6 attempts / 60 s per client address. Sets cookie `sid` (`HttpOnly`, `SameSite=Strict`, `Secure` when `COOKIE_SECURE=1`) and returns `{ ok, user }`. |
| GET | `/api/local-login?t=…` | One-shot token for headless/local automation; consumed on first use, constant-time compare. |
| POST | `/api/logout`, `/api/v1/auth/logout` | Revokes the active server-side session and clears the `sid` cookie. |
| GET | `/api/session`, `/api/v1/auth/me` | Reports `{ authenticated, has_accounts, local_mode, user }`. |

## 2. Legacy RPC (login required)

`POST /api/rpc/{action}` with a JSON body (≤ 1 MB). `GET /api/status` for server status. Each action has its own timeout (`legacy::timeout_for`).

52 actions are declared in `ACTIONS` (`crates/stuby-application/src/handlers/mod.rs`).

**Implemented (29):** `cards_build`, `cards_due`, `cards_export`, `cards_review`, `cards_stats`, `check_answer`, `concepts_list`, `create_subject`, `dashboard`, `delete_document`, `delete_quiz`, `delete_subject`, `finish_attempt`, `get_attempt`, `get_document`, `get_job`, `get_settings`, `list_documents`, `list_quizzes`, `list_subjects`, `log_study`, `ping`, `play_hub`, `progress`, `save_note`, `save_settings`, `start_attempt`, `start_review`, `update_document`.

**Declared but not ported (23)** — return an "AI unavailable" error: `chat_delete`, `chat_get`, `chat_send`, `chat_start`, `concepts_expand`, `explain_question`, `generate_quiz`, `llm_check`, `mindmap_delete`, `mindmap_generate`, `mindmap_get`, `notes_ask`, `notes_ask_delete`, `play_abandon`, `play_finish`, `play_flag`, `play_get`, `play_map`, `play_profile`, `play_runs`, `play_turn`, `play_turn_get`, `reprocess_document`.

There is no upload action or route yet (plan P2-1).

## 3. `/api/v1`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/health` | none |
| POST | `/api/v1/auth/signup`, `/api/v1/auth/login`, `/api/v1/auth/logout` | public (rate-limited on signup/login) |
| GET | `/api/v1/auth/me` | public (returns session + user if signed in) |
| GET | `/api/v1/sync/status` | session (`sid` cookie) — returns local/cloud storage mode, provider (`supabase`), `ready_for_cloud`, and `pending_changes` |
| GET | `/api/v1/opportunities` | optional; unpublished hidden unless admin |
| POST | `/api/v1/opportunities` | session + DB admin role |
| GET | `/api/v1/opportunities/{id}` | optional |
| PUT / DELETE | `/api/v1/opportunities/{id}` | session + DB admin role |
| POST | `/api/v1/opportunities/{id}/study` | session |
| GET / POST | `/api/v1/tracked-opportunities` | session |
| PATCH / DELETE | `/api/v1/tracked-opportunities/{id}` | session, owner |
| GET / PUT | `/api/v1/profiles/me` | session |
| GET | `/api/v1/profiles` | session |
| GET | `/api/v1/profiles/{id}` | session |
| GET | `/api/v1/study/documents/{id}` | session, owner |

All `/api/v1` authenticated routes derive identity strictly from the server-side `sid` session cookie (`AuthUser` extractor); forged headers (`Authorization`, `X-User-Id`, `X-User-Role`) are ignored.

List filters: opportunities accept `category`, `major`, `search`; tracked accepts `status` (`Saved`, `Applied`, `Done`).

## 4. Error envelope

`/api/v1` returns `{ "error": { "code": "<snake_case>", "message": "<human text>" } }` with a matching HTTP status. Codes seen in code: `unauthorized`, `internal_error`, and validation codes per route. **Known issue:** several handlers put the raw storage error string in `message` for 500s; replace with a generic message and log the detail (plan P1 hardening).

## 5. Conventions for new endpoints

- Path under `/api/v1`, plural nouns, ids in the path, filters in the query.
- Sessions only; role from the database; owner checks via RLS plus an explicit test.
- Pagination: keyset (`?after=<cursor>&limit=≤50`), never offset on social tables.
- Idempotent writes accept an `Idempotency-Key` header where retries are likely (uploads, reminders).
- Every endpoint gets: success test, unauthenticated test, wrong-owner test, validation-failure test.
- Publish an OpenAPI file (`docs/openapi.yaml`) once P6-3 starts; contract tests read it.
