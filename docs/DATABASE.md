# Database

Postgres 16 is the primary store (Supabase in production, embedded Postgres in tests). SQLite is used for the offline desktop mode with a reduced schema.

## 1. Files

| Path | Purpose |
|---|---|
| `crates/stuby-storage/migrations/0001_baseline.sql` | Core learning schema, roles, RLS |
| `crates/stuby-storage/migrations/0002_opportunities_and_profiles.sql` | `opportunities`, `tracked_opportunities`, `peer_profiles`, admin/role columns |
| `crates/stuby-storage/migrations_sqlite/0001_local.sql` | Offline subset |
| `scripts/db/create_app_role.sql` | Creates the restricted `belajar_app` login role (name predates the rename) |

## 2. Tables (as of `alpha`)

Postgres: `app_users`, `sessions`, `subjects`, `documents`, `chunks`, `notes`, `quizzes`, `questions`, `attempts`, `answers`, `study_events`, `jobs`, `settings`, `chat_sessions`, `chat_messages`, `ask_sessions`, `player`, `achievements`, `concepts`, `cards`, `game_runs`, `game_turns`, `mastery`, `evidence`, `quests`, `mindmaps`, `opportunities`, `tracked_opportunities`, `peer_profiles`.

SQLite has the same list minus the three opportunity/profile tables.

Eleven `CREATE POLICY` statements exist across the migrations. Run `\d+ <table>` in `psql` for the authoritative definition of any table; this document does not copy column lists because they change.

## 3. Security model

- The server connects as `belajar_app`: `NOSUPERUSER NOBYPASSRLS`. Never connect with the `postgres` or `service_role` credentials; both bypass RLS.
- Tables use `FORCE ROW LEVEL SECURITY` and an `owner_isolation` policy comparing `user_id` with `NULLIF(current_setting('app.user_id', true), '')::uuid`.
- `user_id` defaults from that same setting on insert, so application code does not write it.
- **Today the setting is per pooled connection** (owner only). For multi-user it must become per request (plan P1-3, ADR-004).

## 4. Migration rules

1. Forward-only, one concern per file, numbered `NNNN_name.sql`. Never edit a migration that has shipped.
2. Every new table gets: primary key, `created_at`, `user_id` where owned, RLS enabled **and forced**, a policy, and indexes for its foreign keys and common filters.
3. Add the SQLite twin if the feature must work offline; otherwise document that it does not.
4. Test on an empty database and on a copy of the previous release (plan P6-2).
5. Destructive changes (drop/rename) are split over two releases: stop using, then remove.

## 5. Supabase specifics

- Runtime connection: session pooler, port 5432, user `belajar_app.<project-ref>`. Details and the transaction-pooler alternative: `docs/HOSTING.md` §4.
- **Data API off** (`docs/HOSTING.md` §3). If it ever has to be on, revoke `anon`/`authenticated`/`service_role` grants on `public` and their default privileges first: grants are checked before RLS.
- Extensions: `vector` for embeddings.
- Supabase Auth owns `auth.users`; our `app_users.id` equals `auth.users.id` in `multi` mode. Do not create foreign keys into the `auth` schema from our tables; keep the mapping in `app_users` so the desktop SQLite mode works without it.
- The repo's `supabase/` folder is empty today; per plan H-4 it will hold `config.toml` and `seed.sql` only. Migrations stay in `crates/stuby-storage/migrations`.

## 6. Planned migrations *(target; names are proposals)*

| # | Name | Contents |
|---|---|---|
| 0003 | `accounts` | email (citext, unique), `email_verified_at`, `password_hash`, `display_name`, `status`; `email_verifications`, `password_resets`, `login_attempts`, `security_events` |
| 0004 | `uploads_and_chunks` | file hash, mime, size, page and offset columns on `chunks`, `tsvector` + GIN index |
| 0005 | `reminders_notifications` | `reminders`, `notifications` |
| 0006 | `teams` | `team_posts`, `team_requests`, `team_members`, `team_checklist_items`; GIN indexes on skill arrays |
| 0007 | `social_graph` | `follows`, `friend_requests`, `blocks`, `mutes` + helper functions `app.is_following`, `app.is_blocked` |
| 0008 | `posts` | `posts`, `post_reactions`, `post_comments`, `reports` |
| 0009 | `groups` | `groups`, `group_members`, `group_materials` |
| 0010 | `ai` | `ai_usage`, `ai_cache` (`docs/AI.md` §4–5) |
| 0011 | `embeddings` | `CREATE EXTENSION vector`; `chunk_embeddings(chunk_id, model, embedding vector(N))` with an HNSW index and RLS (can ship earlier, with P2-3) |

Column-level sketches for 0006–0009 are in `docs/SOCIAL_DESIGN.md`.
