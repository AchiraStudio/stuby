# AI service

Status: current client documented from `crates/stuby-ai/src/client.rs`; everything marked *(target)* is a plan (`plan.md` tasks AI-1 … AI-9, P2-5, P2-7, P2-8), not code.

## 1. What exists today

- `stuby-ai` is an HTTP client for the **PAF-Model gateway**, an unofficial service. Its default base URL is a plain-HTTP raw IP (`http://20.239.192.10:9000`) and it authenticates with a bearer token. It can change, rate-limit or disappear without notice.
- Protocol: `POST /v1/chat/completions` (chat-completions style, streaming supported, tool calling used by `ask_tool` and `ask_structured`), `GET /v1/models` (health), `DELETE /v1/sessions/{id}` (gateway sessions for chat).
- Backends named in code: `qwen` and `deepseek`. Each "level" resolves to an ordered plan of backends; on 429, 504 and similar errors the client moves to the next backend, otherwise it retries the same one. The Qwen backend rejects image or file attachments (the client says so explicitly).
- Timeouts: 15 s connect, 340 s read; 10 s and 8 s for small calls (session delete, health).
- JSON helpers repair or extract JSON from model text. Golden tests in `crates/stuby-ai/tests/golden.rs` pin the helpers against output of the legacy Python.
- **Not ported:** the generation workflows that call it (23 RPC actions, see `docs/API.md`). Without them the client is not used by any user-visible feature yet.

## 2. Target: a provider chain (ADR-012)

```
feature code ──► AiService.run(task, input, user)
                    │  budget check · cache lookup · prompt version · schema
                    ▼
              provider chain (ordered by config, per task)
              1. PafGateway          existing client, TLS required outside dev
              2. OpenAiCompatible    base_url + key + model from config
              3. Offline             canned, deterministic output
                    │
                    ▼  validate against JSON schema → store → record ai_usage
```

`LlmProvider` trait (sketch): `complete(req) -> Response`, `stream(req) -> Stream`, `embed(texts) -> Vec<Vec<f32>>`, `health() -> Health`. Every adapter passes the same contract tests (success, malformed JSON, timeout, 429, empty body, cancel).

`OpenAiCompatible` exists because many commercial and open-model hosts speak the same chat-completions protocol, so one adapter with a configurable base URL, key and model name covers most of them. Pick the actual vendor in AI-9 after reading the handbook and each provider's terms and prices.

## 3. Task routing *(target)*

| Task | Tier | Output | Notes |
|---|---|---|---|
| Quiz generation | standard | JSON schema | Deterministic cache by chunk set + prompt version |
| Flashcards, concept expansion | fast | JSON schema | |
| Notes, summaries | standard | Markdown, length-capped | |
| Mind map | standard | JSON graph | Validate node/edge limits |
| Chat and "ask your notes" | standard | Stream | Retrieval first; answer must cite chunk ids |
| Teach-Back grading | strong | JSON rubric | Low temperature; human-labelled eval set |
| Guidebook deconstruction | strong | JSON checklist with citations | Long input; chunked map-reduce |
| Moderation of user posts | fast | JSON verdict | Must also have non-AI rules |
| Embeddings | embedding model | vectors | Dimension fixed per model; store model name |

Tiers map to concrete models in config, not in code. The existing per-level backend plans in `client.rs` are the starting point.

## 4. Budgets, usage and the kill-switch *(target)*

Table `ai_usage(id, user_id, task, provider, model, prompt_version, tokens_in, tokens_out, latency_ms, cost_estimate, status, created_at)`.

- Per-user daily budget (tokens or cost) and per-task rate limit; exceeding returns a translated, friendly error, never a stack trace.
- Global monthly cap; at 80 % alert the team; at 100 % switch to cache-only plus Offline.
- Circuit breaker per provider: open after N consecutive failures, half-open probe after a cool-down.
- Admin kill-switch (config flag read at runtime) that turns every AI feature into "temporarily unavailable" without a deploy.
- Daily spend and error rate on the dashboard (H-15).

## 5. Cache and idempotency *(target)*

Key = hash(task, prompt version, model tier, normalized input chunk ids and their content hashes). Hit → return stored result at zero cost. Jobs carry an idempotency key so a retried job never calls the provider twice. Entries invalidate when the source chunks change.

## 6. Retrieval and embeddings *(target, with H-8)*

Chunk (existing `chunks` table) → embed in batches → store in `chunk_embeddings` with an HNSW index (Supabase Postgres, `vector` extension). Query: hybrid of full-text rank and vector similarity, filtered by RLS-visible rows and the selected subject/documents. Answers return chunk ids so the UI can show sources. Re-embed when the embedding model changes; keep old vectors until the backfill finishes.

## 7. Prompts, evaluation and safety

- Prompts live in versioned files (`prompts/<task>/vN.md`); the version is stored on every output.
- Evaluation: a golden set per task. CI runs schema and refusal checks against the Offline provider; a nightly job runs the real provider and records quality trends; a prompt change must show its delta in the PR.
- Untrusted input: uploaded text and user posts are data, never instructions. Delimit them, keep them out of system slots, validate every response against a schema, cap lengths, escape on render (plan P2-7).
- Privacy: strip emails, phone numbers and identifiers from prompts where the task does not need them; show a consent notice before first AI use; limit retention of stored prompts and responses; document the data flow (what leaves the server, to whom, how long).
- Transport: TLS only outside dev; token never logged (tested); egress allowlist on the host so only configured provider hosts are reachable.

## 8. Self-hosting a model (out of scope, recorded for later)

The development machine has a local GPU rig for experiments, but hosting a model for users means a GPU server, which costs far more than API tokens at this scale and adds operations work. Revisit only if (a) no provider's terms fit the handbook, or (b) usage makes tokens the dominant cost. If revisited, the model would sit behind an OpenAI-compatible server and plug into the `OpenAiCompatible` adapter with no application changes.

## 9. Open decisions

| # | Question | Needed by |
|---|---|---|
| 1 | What does the STACK handbook allow for third-party AI services and generated content? | before AI-1 ships |
| 2 | Which provider(s) for the `OpenAiCompatible` slot, and their terms and prices? | 25 Nov |
| 3 | Is the PAF gateway permitted and stable enough to be primary, or only a development convenience? | 25 Nov |
| 4 | Daily per-user budget and global monthly cap? | before staging goes public |
| 5 | Embedding model and dimension? | before H-8 |

## 10. Configuration keys *(target)*

`AI_CHAIN` (ordered list), `AI_KILL_SWITCH`, `AI_DAILY_USER_BUDGET`, `AI_MONTHLY_CAP`, per provider: `AI_<NAME>_BASE_URL`, `AI_<NAME>_KEY`, `AI_<NAME>_MODEL_FAST|STANDARD|STRONG`, `AI_EMBED_MODEL`, `STUBY_ALLOW_INSECURE_AI` (dev only).
