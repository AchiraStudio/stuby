# ADR-009: Feature flags hide unfinished work

Status: Accepted (2026-11-14, pending team confirmation)

## Context
Several screens say 'belum tersedia' or 'segera'; the handbook forbids presenting planned work as done.

## Decision
Unfinished routes and controls are hidden behind flags, and a test fails on the stub strings in shipped routes. `docs/FEATURES.md` records the true status.

## Consequences
Honest demos and a cleaner UX. Cost: small flag plumbing.
