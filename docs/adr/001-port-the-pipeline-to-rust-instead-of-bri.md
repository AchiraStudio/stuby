# ADR-001: Port the pipeline to Rust instead of bridging to Python

Status: Accepted (2026-11-14, pending team confirmation)

## Context
The Rust server implements 29 of 52 RPC actions; the remaining 23 and all ingestion live in the legacy Python agent. We can (a) port to Rust, (b) run the Python agent as a sidecar, or (c) leave features off.

## Decision
Port to Rust inside `stuby-application`, with parsers in a new `stuby-ingest` crate. Use the golden files in `parity/` as the behavioral contract. If the port slips past the P2 gate, ship a clearly labelled optional worker process behind the existing job interface.

## Consequences
One deployable; the desktop app works without Python; type-checked boundaries. Cost: the largest engineering task in the plan (P2). Mitigation: port in value order and flag off what is unfinished.
