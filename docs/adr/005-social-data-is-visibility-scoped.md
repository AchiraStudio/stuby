# ADR-005: Social data is visibility-scoped

Status: Accepted (2026-11-14, pending team confirmation)

## Context
Existing policies are `owner_isolation`; posts, comments and profiles must be readable by others under rules.

## Decision
Social tables carry a `visibility` and use SECURITY DEFINER helpers `app.is_following` and `app.is_blocked` in policies. Private study tables keep owner-only policies.

## Consequences
Policies stay in the database; one visibility test matrix covers them. Cost: helper functions must be reviewed carefully (search_path pinned, minimal grants).
