# ADR 0005: Publisher via Cron and Workflows

Date: 2026-12-01

## Decision

The minute cron claims due schedules and starts `PublishWorkflow` (`sch-<id>-r<rev>-<platform>`). The Workflow `sleepUntil(run_at)`, then calls `advancePublish` once per step. Each step does at most one external platform call.

Non-idempotent calls (container create, publish, Telegram send, YouTube init) write `intent:<name>` before the call. If the step resumes and the intent is still there without an id, it sets `needs_verification` and does not call again. YouTube chunks are resumable: a crash marks `uncertain`, and the next step probes with `PUT bytes */total` instead of creating a second video.

Instagram and Threads can reach `published`. Facebook `file_url` and Telegram end at `needs_verification` after one accepted call. Telegram above 50 MiB and anything that is not IG, Threads, Facebook, YouTube, or Telegram becomes `manual_kit` with zero sends. A published media object is deleted when no other schedule still needs it. `needs_verification` and `manual_kit` set `retain_until` to 7 days.

The hourly cron alerts at 70% of the free Class A/B quotas or 50% of free R2 storage, warns on tokens inside 7 days, and starts the backup Workflow at 00:00 WIB.

## Why

Workers Free gives 10 ms CPU and 50 external subrequests per invocation. One call per step, and 8 MiB YouTube chunks, keeps a 200 MiB upload at 27 external calls in the local mock (1 token + 1 init + 25 PUTs) on a clean run.

## Consequences

Crash tests drive `advancePublish` directly so a kill between the call and the D1 write is deterministic. The Workflow class calls that same function. Sleeps in unit tests are acknowledged immediately. CPU per step was not measured.
