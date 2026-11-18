# API

Two surfaces coexist. New work goes into `/api/v1`; the RPC surface only shrinks (plan P2-5 retires its stubs).

## 1. Session endpoints (public)

| Method | Path | Notes |
|---|---|---|
| POST | `/api/login` | Body ≤ 4 KB. Argon2id check, limiter 6 attempts / 60 s per client address. Sets cookie `sid` (`HttpOnly`, `SameSite=Strict`, `Secure` when `COOKIE_SECURE=1`) |
| GET | `/api/local-login?token=…` | One-shot token used by the desktop app; consumed on first use, constant-time compare |
| POST | `/api/logout` | Revokes the session |
| GET | `/api/session` | Reports whether the caller is authenticated |

## 2. Legacy RPC (login required)

`POST /api/rpc/{action}` with a JSON body (≤ 1 MB). `GET /api/status` for server status. Each action has its own timeout (`legacy::timeout_for`).

52 actions are declared in `ACTIONS` (`crates/stuby-application/src/handlers/mod.rs`).

**Implemented (29):** `cards_build`, `cards_due`, `cards_export`, `cards_review`, `cards_stats`, `check_answer`, `concepts_list`, `create_subject`, `dashboard`, `delete_document`, `delete_quiz`, `delete_subject`, `finish_attempt`, `get_attempt`, `get_document`, `get_job`, `get_settings`, `list_documents`, `list_quizzes`, `list_subjects`, `log_study`, `ping`, `play_hub`, `progress`, `save_note`, `save_settings`, `start_attempt`, `start_review`, `update_document`.

**Declared but not ported (23)** — return an "AI unavailable" error: `chat_delete`, `chat_get`, `chat_send`, `chat_start`, `concepts_expand`, `explain_question`, `generate_quiz`, `llm_check`, `mindmap_delete`, `mindmap_generate`, `mindmap_get`, `notes_ask`, `notes_ask_delete`, `play_abandon`, `play_finish`, `play_flag`, `play_get`, `play_map`, `play_profile`, `play_runs`, `play_turn`, `play_turn_get`, `reprocess_document`.

There is no upload action or route yet (plan P2-1).

## 3. `/api/v1`

| Method | Path | Auth today | Auth required (target) |
|---|---|---|---|
| GET | `/api/v1/health` | none | none |
| GET | `/api/v1/opportunities` | optional | optional; unpublished hidden unless admin |
| POST | `/api/v1/opportunities` | header-derived admin ⚠ | admin (DB role) |
| GET | `/api/v1/opportunities/{id}` | optional | optional |
| PUT / DELETE | `/api/v1/opportunities/{id}` | header-derived admin ⚠ | admin |
| POST | `/api/v1/opportunities/{id}/study` | header ⚠ | session |
| GET / POST | `/api/v1/tracked-opportunities` | header ⚠ | session |
| PATCH / DELETE | `/api/v1/tracked-opportunities/{id}` | header ⚠ | session, owner |
| GET / PUT | `/api/v1/profiles/me` | header ⚠ | session |
| GET | `/api/v1/profiles` | header ⚠ | session |
| GET | `/api/v1/profiles/{id}` | header ⚠ | session, visibility-checked |
| GET | `/api/v1/study/documents/{id}` | header ⚠ | session, owner |

⚠ = vulnerable until plan task P0-1 lands: the extractor accepts `Authorization: Bearer <anything>`, `X-User-Id` and `X-User-Role`.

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
