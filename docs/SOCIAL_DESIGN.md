# Social and community design

Status: **design only**. Nothing here is built. Prerequisite: plan phase P1 (real accounts, per-request RLS scope). Phase P5 builds it, behind a feature flag defaulting to off.

## 1. Principles

1. Private study data stays private by default; sharing is an explicit act.
2. Safety before scale: report, block, mute and rate limits ship **with** the first public post.
3. Explainable ranking only. "Following" feed first.
4. Cards before video (ADR-006). No image or video uploads in the MVP.
5. Everything can be switched off by a flag without a migration.

## 2. Data model (proposed)

```
follows(follower_id, followee_id, created_at)               PK(follower_id, followee_id)
friend_requests(id, from_id, to_id, status, created_at)
blocks(blocker_id, blocked_id, created_at)                  PK(blocker_id, blocked_id)
mutes(muter_id, muted_id, created_at)

posts(id, author_id, kind, visibility, body, payload jsonb, created_at, edited_at, hidden_at, hidden_reason)
  kind        in ('text','study_card','material','achievement','team_post')
  visibility  in ('public','followers','private')
post_reactions(post_id, user_id, kind, created_at)          PK(post_id, user_id, kind)
post_comments(id, post_id, author_id, body, created_at, hidden_at)
reports(id, reporter_id, target_type, target_id, reason, status, created_at, handled_by)

team_posts(id, author_id, opportunity_id, title, description, needed_skills text[], team_size, status, created_at)
team_requests(id, team_post_id, requester_id, message, status, created_at)
team_members(team_post_id, user_id, role, joined_at)
team_checklist_items(id, team_post_id, text, done, assignee_id, due_at)

groups(id, owner_id, name, description, visibility, created_at)
group_members(group_id, user_id, role)
group_materials(group_id, document_id, pinned_by, created_at)
```

Indexes: `posts(author_id, created_at desc)`, `posts(created_at desc) WHERE visibility='public' AND hidden_at IS NULL`, GIN on `team_posts.needed_skills` and on skills/interests in `peer_profiles`, `follows(followee_id)`.

## 3. Row-level security

Helpers (SECURITY DEFINER, `search_path` pinned, execute granted only to `belajar_app`):

- `app.current_user_id()` → `NULLIF(current_setting('app.user_id', true), '')::uuid`
- `app.is_blocked(a, b)` → true if either blocked the other
- `app.is_following(a, b)`

Select policy on `posts` (sketch):

```
hidden_at IS NULL
AND NOT app.is_blocked(app.current_user_id(), author_id)
AND ( author_id = app.current_user_id()
      OR visibility = 'public'
      OR (visibility = 'followers' AND app.is_following(app.current_user_id(), author_id)) )
```

Insert/update/delete: `author_id = app.current_user_id()`; moderators hide through a dedicated function, not by bypassing RLS.

## 4. Feed

- **Following feed:** `posts` where author is followed, newest first, keyset pagination on `(created_at, id)`.
- **For you (later):** score = recency decay × overlap between post tags and the viewer's subjects. Show a "why am I seeing this" line. No engagement-maximizing signals.
- Limits: page ≤ 20; per-user post rate limits (e.g. 10 posts/hour for accounts < 7 days old).

## 5. Study Reels

A reel is a post with `kind='study_card'` and a `payload` like `{ "front": "...", "back": "...", "hint": "...", "source_doc_id": ..., "tags": [...] }`, generated from the author's own cards or notes. The viewer can swipe, flip, react, and **Save to my deck**, which copies the card into their own `cards` table (they own the copy; the original author is credited in a field). A generated card must be reviewed by its author before it can be shared.

## 6. Team finder

- Match score for post P and viewer V: `|skills(V) ∩ needed(P)| / |needed(P)|`, plus a bonus for complementary roles; the breakdown is returned to the client.
- Flow: author creates a team post for an opportunity → candidates request → author accepts or declines → accepted members get access to the checklist.
- Contact details are never shown before acceptance. Profile fields have per-field visibility.

## 7. Moderation and abuse

| Abuse | Mitigation |
|---|---|
| Spam | Rate limits, new-account friction, duplicate-content detection |
| Harassment | Block (two-way hide), mute, report, moderator queue, comment hiding |
| Scraping | Auth required, pagination caps, per-account request limits |
| Impersonation | Verified campus email, display-name uniqueness checks, report reason |
| Unsafe content | Text moderation pass before public visibility for new accounts; images off |
| Minors and privacy | Collect only what is needed; data export and full account deletion (P5-6) |

## 8. Open questions

- Is the campus email allowlist exactly the ITB domains? Confirm with the organizers and the university.
- Who moderates after the competition? Without a named owner, keep the public feed off.
- Is AI moderation acceptable under the handbook's data rules? Check before sending user posts to the gateway.
