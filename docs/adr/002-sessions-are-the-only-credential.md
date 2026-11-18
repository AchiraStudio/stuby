# ADR-002: Sessions are the only credential

Status: Accepted (2026-11-14, pending team confirmation)

## Context
`AuthUser` accepts `Authorization: Bearer <any>`, `X-User-Id` and `X-User-Role`, and `/api/v1` is mounted outside `require_auth` (finding S-01).

## Decision
Identity is resolved from the `sid` session cookie only. Role and admin flag are read from `app_users`. Header-based identity is deleted. Tests create real sessions through a helper that is not compiled into release builds.

## Consequences
Closes S-01 and S-09. Existing v1 tests must be rewritten (P0-3). No more anonymous row creation in `app_users`.
