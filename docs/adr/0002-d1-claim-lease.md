# ADR 0002: D1 claim and lease

Date: 2026-12-01

## Decision

Schedules are claimed with one conditional `UPDATE … WHERE id IN (SELECT … ORDER BY run_at LIMIT 20) RETURNING`. The update sets `status = 'claimed'`, `lease_until = now + 15 min`, and `revision = revision + 1`. Due means `run_at <= now + 10 min`. Expired claims (`status = 'claimed'` and `lease_until < now`, phase not terminal) are eligible again so a crashed dispatcher does not stick.

The Workflow id is `sch-<id>-r<revision>-<platform>`. `create()` throwing "already exists" counts as success. Each publish step updates `publish_phase` with `WHERE id = ? AND revision = ? AND publish_phase = ?`. The Workflow passes the revision it was created with. A step that loads a different revision returns `stale` and does not call the platform.

## Why

D1 runs one query at a time, so the conditional update is the compare-and-swap. A Durable Object is not used. Bumping `revision` on reclaim makes the previous Workflow id a no-op instead of a second publisher.

## Consequences

The design snippet only selected `status = 'queued'`. This spike also reclaims an expired lease. That is required for a retry after a crash between claim and Workflow create. Terminal phases are excluded so a finished post is not claimed again.
