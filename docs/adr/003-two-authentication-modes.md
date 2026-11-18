# ADR-003: Two authentication modes

Status: Accepted (2026-11-14, pending team confirmation)

## Context
Desktop and self-hosted users want a single password; the competition needs real multi-user accounts.

## Decision
`AUTH_MODE=single` keeps the owner-password and local-login flows; `AUTH_MODE=multi` adds signup, email verification, reset and a campus-domain allowlist. Both produce the same `AuthUser`.

## Consequences
No regression for offline users; one code path downstream. Cost: two config paths to test.
