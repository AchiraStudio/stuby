# Feature inventory

Single source of truth for what is real. **Slides, abstract and README may only claim features whose status here is `shipped`.** Update this file in the same PR that changes a status.

Status: `shipped` works from a fresh clone and has a test · `partial` some of it works · `stub` UI exists, backend does not · `planned` has a plan task · `idea` not scheduled.

"Backend exists" below means a handler is present in code. It does not mean it was run: the audit machine had no Rust toolchain.

## 1. Learning core

| Feature | UI | Backend (RPC) | Status | Plan |
|---|---|---|---|---|
| Subjects | yes | `create_subject`, `list_subjects`, `delete_subject` | partial | verify in P0-7 |
| Documents list/edit/delete | yes | `list_documents`, `get_document`, `update_document`, `delete_document` | partial | |
| **Upload + text extraction** | upload UI present | none, no route | stub | P2-1, P2-2 |
| Reprocess document | button | `reprocess_document` unported | stub | P2-5 |
| Notes (save) | yes | `save_note` | partial | |
| Ask your notes | `notes_ask` UI | `notes_ask`, `notes_ask_delete` unported | stub | P2-3, P2-5 |
| Quiz take/grade | yes | `start_attempt`, `check_answer`, `finish_attempt`, `get_attempt`, `list_quizzes`, `delete_quiz` | partial | |
| **Quiz generation** | yes | `generate_quiz`, `explain_question` unported | stub | P2-5 |
| Flashcards + spaced repetition | yes | `cards_build`, `cards_due`, `cards_review`, `cards_stats`, `cards_export`, `start_review` | partial | |
| Concepts list | yes | `concepts_list` | partial | |
| Concept expansion | yes | `concepts_expand` unported | stub | P2-5 |
| Mind map | `MindMapView.tsx` | `mindmap_generate/get/delete` unported | stub | P2-5 |
| AI chat | `ChatView.tsx` | `chat_start/send/get/delete` unported | stub | P2-5 |
| Study games (9 actions) | `GamesHub.tsx`, `GameSession.tsx` | `play_hub` only; `play_map/turn/turn_get/finish/abandon/flag/get/runs/profile` unported | stub | P2-6 |
| Dashboard, progress, study log | yes | `dashboard`, `progress`, `log_study` | partial | |
| Settings | yes | `get_settings`, `save_settings` | partial | |
| LLM health check | settings | `llm_check` unported | stub | P2-8 |

## 2. Opportunities and people

| Feature | UI | Backend (v1) | Status | Plan |
|---|---|---|---|---|
| Browse opportunities | `OpportunitiesView.tsx` | `GET /opportunities` | partial | P3-1 |
| Admin opportunity CRUD | partial | `POST/PUT/DELETE /opportunities` | **insecure** until P0-1 | P0-1 |
| Track an opportunity (Saved/Applied/Done) | partial | `/tracked-opportunities` | partial | P3-1 |
| Study a competition guideline | partial | `POST /opportunities/{id}/study` | partial | P4-3 |
| Peer profiles | `profile/tabs.tsx` | `/profiles` | partial | P4-1 |

## 3. Hackathon abstract features

The abstract lists eight features. Rows below are the ones identified in the team chat; **copy the exact eight from the submitted abstract and map each here**.

| Feature | Status | Plan |
|---|---|---|
| Team finder for competitions | planned | P4-1 |
| Reminders and deadlines | planned | P4-2 |
| Guidebook deconstructor | planned | P4-3 |
| Feynman Teach-Back | planned | P4-4 |
| Global materials (OpenAlex, arXiv, Crossref) | planned | P4-5 |
| Notifications center | planned | P4-6 |
| Notes, quizzes, cards, mind map, chat, games | see §1 | P2 |
| *(remaining abstract items)* | | |

## 4. Community

| Feature | Status | Plan |
|---|---|---|
| Accounts beyond the single owner | planned | P1 |
| Follow, friends, block, mute | planned | P5-1 |
| Posts, reactions, comments | planned | P5-2 |
| Feed | planned | P5-3 |
| Study Reels (card format) | planned | P5-4 |
| Groups + grounded AI tutor | planned | P5-5 |
| Moderation, reports, deletion | planned | P5-6 |
| Short video reels | idea (out of scope this cycle) | none |

## 5. Platform

| Capability | Status |
|---|---|
| Web (React 19) | partial |
| Desktop (Tauri 2, embedded server, SQLite offline) | partial: offline mode lacks opportunities/profiles tables |
| Android (remote UI) | partial: needs a reachable server |
| Languages | Indonesian and English present; completeness unverified (P3-5) |
| Hosted production (Supabase + Docker host) | planned, Phase H; no running environment documented |
| AI provider chain, budgets, kill-switch | planned (AI-1…AI-4); today one unofficial gateway client, not wired to user features |
