# ADR-012: The AI service is a provider chain with budgets

Status: Proposed (2026-11-14, pending team confirmation)

## Context
The only AI backend is an unofficial gateway over plain HTTP. AI cost and availability can sink a demo, and generated output is untrusted.

## Decision
Introduce `LlmProvider` with `PafGateway`, `OpenAiCompatible` and `Offline` adapters in an ordered chain; route tasks to tiers in config; record `ai_usage`; enforce per-user and global budgets with a circuit breaker and a runtime kill-switch; cache deterministic generations; version prompts and evaluate them; validate every output against a schema; keep embeddings behind the same trait.

## Consequences
The product survives a provider outage and a cost spike, and providers become a config decision. Cost: an abstraction layer, a usage table and an evaluation habit. Supersedes the narrower ADR-008 (which remains as the first step: trait, TLS, offline fallback).
