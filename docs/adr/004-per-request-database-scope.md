# ADR-004: Per-request database scope

Status: Accepted (2026-11-14, pending team confirmation)

## Context
`app.user_id` is set once per pooled connection to the owner (finding S-02), so RLS cannot separate users.

## Decision
Each request opens a transaction and runs `set_config('app.user_id', $1, true)` (transaction-local). The pool-level setting remains only in `single` mode. Ownership checks rely on RLS, not on `row_security = off`.

## Consequences
RLS becomes the real boundary. Slight per-request overhead (one statement). Works with Supabase's session pooler; also safe with transaction pooling because the setting is transaction-local.
