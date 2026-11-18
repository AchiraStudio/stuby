# ADR-011: One containerized server, co-located with the database

Status: Proposed (2026-11-14, pending team confirmation)

## Context
We need a reliable public demo with little operations effort. `deploy/linux` already has a systemd + Caddy recipe. Latency to the database is paid on every query.

## Decision
Ship a Docker image (non-root, health-checked) built in CI and deployed to one host in the same region as the Supabase project, with Caddy for TLS. Deploys are health-checked and roll back automatically. Staging and production are separate hosts or ports with separate databases. The desktop build in SQLite mode is the demo fallback.

## Consequences
Simple, cheap, reproducible. Single host is a single point of failure, accepted for the competition and mitigated by rollbacks, off-host backups and the fallback. Moving to several instances later requires the login limiter and scheduler lock to live in the database, which the plan already schedules.
