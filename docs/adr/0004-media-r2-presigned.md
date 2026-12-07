# ADR 0004: Media via R2 presigned URLs

Date: 2026-12-01

## Decision

The browser uploads with a presigned PUT from `aws4fetch` (`signQuery`, `allHeaders`, 15 minutes). `Content-Type`, `Content-Length`, and `x-amz-meta-sha256` are signed. `complete` calls `MEDIA.head` and checks size plus `customMetadata.sha256`. Reads for Meta and Telegram use a presigned GET (1 hour). YouTube and Telegram multipart use `MEDIA.get` with a range or a body stream. The bucket stays private. `r2.dev` is not used.

`r2_usage_month` counts bytes and Class A/B operations the Worker causes or authorizes. New uploads stop above 8 GB stored or when Class A is already at 700,000. Presigned GETs stop when Class A is at 700,000 or Class B is at 7,000,000 (70% of the free monthly quotas). Deletes are not counted. The month key is UTC, matching R2 billing.

Video cap is 200 MiB so a YouTube upload is 25 chunks of 8 MiB. The design text says "200 MB = 25 chunk"; this spike uses 200 × 1024 × 1024 bytes.

## Why

The R2 binding cannot mint presigned URLs. Signing locally avoids a subrequest and keeps the file out of Worker memory.

## Consequences

The GraphQL analytics sync from the design is not called. There is no live R2 analytics token in this local spike. The table is the guardrail the tests enforce. A leaked presigned GET lasts at most one hour and is only minted while the quota allows it.
