# Semifinal plan (30 Nov 2026)

The proposal, the video and the app follow this page. Change it here first.
Subject to change: UI and games are not final, and more are coming.

## 1. Stack

| Layer | Now | Planned |
|---|---|---|
| Client | React 19, TypeScript, Vite (responsive web); Tauri 2 desktop and Android | |
| Server | Rust: axum 0.8, sqlx (`crates/stuby-*`) | PDF text reader |
| Database | SQLite (local, offline); PostgreSQL support in `stuby-storage` | Hosted PostgreSQL (Supabase) |
| AI | `stuby-ai` client for an OpenAI-style chat API, not wired to features | Google Gemini API |
| Reminders | Saved / Applied / Done status on tracked opportunities | Push alerts (Firebase Cloud Messaging) |

Gemini's OpenAI-compatible address uses a different path from the `/v1/chat/completions` the client appends today,
so wiring it needs a small change in `stuby-ai`.

## 2. One AI pipeline

    PDF upload -> text read page by page -> one AI call -> study pack (saved)
                                                             |-> notes, mind map
                                                             |-> quizzes, flashcards
                                                             |-> game content
    Stuby Tutor and the guidebook reader read the same saved pages.

Nothing else calls the AI, except a safety check on community posts.

## 3. Games: three templates, AI only writes the content

Code: `app/src/features/games/arcade/`. Rules, physics and scoring are fixed. A **content pack** is the only input.

| Game | What you do | Uses from the pack |
|---|---|---|
| Bamboo Drop | Drop bubbles; a term touching its meaning pops and shoves its neighbours | `term`, `short`, `detail` |
| Daily Word | Guess one term a day in six tries; a new clue after each miss | `term` (3 to 10 letters), `clues` |
| Block Study | Place blocks; a question earns the next three | `short` as the question, `term` as the options |

```json
{ "title": "Networks",
  "items": [ { "term": "TCP", "short": "Checks every piece",
               "detail": "TCP checks that every piece arrives and keeps the order.",
               "clues": ["It works at the transport layer", "It resends lost pieces"], "page": 12 } ] }
```

`core/pack.ts` holds the limits, the validator (`parsePack`) and the AI instruction (`buildPackPrompt`).
A pack needs at least 6 usable items. The AI adds, replaces or removes items; it never changes game code.

Status: all three are **playable prototypes with a hand-written demo pack**. A pack made with any AI chat can be
loaded by hand (Copy AI prompt, then Load pack). Not done: the server making packs from your own files, XP and
daily quests from these games, and spaced repetition (missed pairs only come back first on the same device).
The six AI chat modes are no longer on the games screen; their server code stays.

## 4. REST API

Exists:

| Endpoint | For |
|---|---|
| `POST /api/signup`, `/api/login`, `/api/logout`, `GET /api/session` | accounts |
| `POST /api/rpc/{action}` | dashboard, documents, quizzes, flashcards, progress, settings |
| `GET /api/v1/opportunities` | listings |
| `GET, POST /api/v1/tracked-opportunities`, `PATCH /{id}` | saved and applied |
| `GET /api/v1/profiles` | peer profiles |

To build:

| Endpoint | For | Item |
|---|---|---|
| `POST /api/v1/documents` | upload a PDF and read it page by page | 1 |
| `POST /api/v1/documents/{id}/pack` | one AI call makes the study pack | 2, 4 |
| `POST /api/v1/tutor/ask` | answer with page sources | 3 |
| `GET, POST /api/v1/posts`, `POST /api/v1/posts/{id}/report` | community and reports | 5 |
| `POST /api/v1/guidebooks` | stages and dates from a guidebook | 6 |

Team finder filters `/api/v1/profiles`; reminders hang off `tracked-opportunities`.

## 5. Still to build, and when

| Week | Item | Owners |
|---|---|---|
| 1 (1 to 6 Dec) | 1. Upload and read your own PDFs | Nathan (reader), Rafi (API and screen) |
| 1 | 2. AI study pack: notes, quizzes, mind maps | Nathan (AI), Rafi (screens) |
| 2 (7 to 12 Dec) | 3. Stuby Tutor answers with page sources | Nathan, Rafi |
| 2 | 4. AI-written content for the three games | Rafi (loading), Nathan (animation) |
| 3 (13 to 15 Dec) | 5. A shared, moderated community | Rafi, Nathan |
| 3 | 6. Guidebook reader, reminders and team finder | Rafi, Nathan |

Brian: screen states and polish each week. Gracia: tracking, output review, QA and the pilot.

Week 3 is the tightest. If it slips, team finder moves behind reminders.

## 6. Final Day (16 Dec)

1. Marking a stage "Applied" cancels its pending push alerts, shown live (item 6).
2. Source page badges in Tutor answers open the page they name (item 3).
3. Upload a PDF on stage and play all three games with its content (items 2 and 4).
