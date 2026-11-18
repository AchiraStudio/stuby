# ADR-008: AI is a replaceable dependency

Status: Accepted (2026-11-14, pending team confirmation)

## Context
The gateway is unofficial, reached over plain HTTP at a raw IP, and may change or throttle.

## Decision
A single `LlmProvider` trait in `stuby-ai`; TLS required outside dev; retries with jitter and a circuit breaker; per-user budgets; an offline fallback provider with canned output for demos; model output validated against schemas.

## Consequences
The demo survives a gateway outage; providers can be swapped. Cost: an abstraction to maintain.
