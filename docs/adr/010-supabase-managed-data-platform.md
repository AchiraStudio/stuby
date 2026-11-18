# ADR-010: Supabase is our managed data platform, reached only through our server

Status: Proposed (2026-11-14, pending team confirmation)

## Context
The project already uses Supabase Postgres (`.env.example`). Supabase also offers a Data API, Auth, Storage, Realtime and Edge Functions. Using all of them from the browser would create a second path to the data that bypasses our server and our authorization code. The Data API exposes `public` with grants to `anon`, `authenticated` and `service_role` by default.

## Decision
1. Runtime access is direct Postgres over the **session pooler** as `belajar_app` (no BYPASSRLS). Transaction pooler is an escape hatch (disable prepared statements).
2. The **Data API is off**; the browser never receives a Supabase key or token.
3. **Supabase Auth** is used only by our server as identity and email provider (signup, verification, reset); after verification the server issues its own `sid` session (ADR-002). The `service_role` key is never on the server.
4. **Storage** is a private bucket behind a `FileStore` trait, reached with dedicated S3-compatible access keys and signed URLs.
5. **pgvector** holds embeddings next to the chunks, protected by the same RLS.
6. **Realtime and Edge Functions are not used.**
7. Repo migrations are the single source of truth and reach Supabase only through the pipeline.

## Consequences
One authorization boundary and one place to audit. We give up some Supabase conveniences (client SDKs, Realtime). Supabase outages become our outages, mitigated by backups and the desktop fallback. The free plan pauses after a week of inactivity and lacks point-in-time recovery, so production needs Pro or a keep-alive during judging.
