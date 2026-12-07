import { normalizeCaption, textHash } from "../crypto";

export type HashHit = { platform: string; hash: string };

export type DuplicateScope = "same_platform" | "cross_platform";

export function duplicateScope(existing: HashHit[], platform: string, hash: string): DuplicateScope | null {
  const hits = existing.filter((row) => row.hash === hash);
  if (hits.length === 0) return null;
  if (hits.some((row) => row.platform === platform)) return "same_platform";
  return "cross_platform";
}

export async function captionIdentity(caption: string): Promise<{ normalized: string; hash: string }> {
  const normalized = normalizeCaption(caption);
  return { normalized, hash: await textHash(caption) };
}

export async function findCaptionHits(db: D1Database, hash: string): Promise<HashHit[]> {
  const drafts = await db
    .prepare("SELECT platform, text_hash AS hash FROM caption_drafts WHERE text_hash = ?1")
    .bind(hash)
    .all<HashHit>();
  const schedules = await db
    .prepare(
      `SELECT platform, text_hash AS hash FROM schedules
       WHERE text_hash = ?1 AND status != 'rejected'`,
    )
    .bind(hash)
    .all<HashHit>();
  return [...drafts.results, ...schedules.results];
}
