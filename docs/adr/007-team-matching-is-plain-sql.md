# ADR-007: Team matching is plain SQL

Status: Accepted (2026-11-14, pending team confirmation)

## Context
Team finder needs ranking; ML needs data we do not have.

## Decision
Rank by overlap of `text[]` skills and interests (GIN indexed) with a transparent score and shown breakdown.

## Consequences
Explainable, testable, fast. Cost: crude; replace only when real usage data exists.
