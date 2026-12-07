import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { decryptBytes, keysFromEnv } from "../src/crypto";
import { completeOauth } from "../src/oauth/complete";
import { codeChallenge, createVerifier, tiktokAuthorizeUrl } from "../src/oauth/pkce";
import { advancePublish, type EngineDeps } from "../src/publish";
import { insertClaimedSchedule, resetDb, seedAccount } from "./db";
import { api } from "./http";
import { signToken } from "./jwt";
import type { FetchLike } from "../src/telegram";

beforeEach(async () => {
  await resetDb();
});

describe("oauth callbacks", () => {
  it("builds a tiktok authorize url and refuses pinterest while the flag is off", async () => {
    const token = await signToken();
    const started = await api("/api/admin/oauth/tiktok", { method: "POST", token, origin: true, body: {} });
    expect(started.status).toBe(200);
    const body = await started.json<{ authorizeUrl: string; state: string }>();
    const url = new URL(body.authorizeUrl);
    expect(url.origin).toBe("https://www.tiktok.com");
    expect(url.pathname).toBe("/v2/auth/authorize/");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("redirect_uri")).toBe("https://afiliasiku.test/auth/tiktok/callback");
    const blocked = await api("/api/admin/oauth/pinterest", { method: "POST", token, origin: true, body: {} });
    expect(blocked.status).toBe(403);
    const verifier = createVerifier();
    const challenge = await codeChallenge(verifier);
    expect(challenge).not.toContain("+");
    expect(challenge).not.toContain("/");
    expect(tiktokAuthorizeUrl({
      clientKey: "key",
      redirectUri: "https://afiliasiku.test/auth/tiktok/callback",
      state: body.state,
      challenge,
    })).toContain("code_challenge=");
  });

  it("exchanges a tiktok code once and stores ciphertext, not the token", async () => {
    const now = Date.now();
    await env.DB.prepare(
      `INSERT INTO oauth_states (state, platform, verifier, created_at, expires_at)
       VALUES ('11111111-1111-4111-8111-111111111111', 'tiktok', 'verifier-1', ?1, ?2)`,
    )
      .bind(now, now + 60_000)
      .run();
    const fetchImpl: FetchLike = async () =>
      new Response(JSON.stringify({ access_token: "access-secret", refresh_token: "refresh-secret", expires_in: 3600, open_id: "open-1" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    const done = await completeOauth({
      db: env.DB,
      env,
      fetchImpl,
      platform: "tiktok",
      code: "code-1",
      state: "11111111-1111-4111-8111-111111111111",
      redirectUri: "https://afiliasiku.test/auth/tiktok/callback",
      now,
    });
    expect(done.ok).toBe(true);
    const row = await env.DB.prepare("SELECT token_ciphertext, token_key_id FROM social_accounts WHERE platform = 'tiktok'")
      .first<{ token_ciphertext: string; token_key_id: string }>();
    expect(row?.token_ciphertext.includes("access-secret")).toBe(false);
    const plain = new TextDecoder().decode(await decryptBytes(keysFromEnv(env), Uint8Array.from(atob(row?.token_ciphertext ?? ""), (char) => char.charCodeAt(0))));
    expect(plain).toContain("access-secret");
    const again = await completeOauth({
      db: env.DB,
      env,
      fetchImpl,
      platform: "tiktok",
      code: "code-1",
      state: "11111111-1111-4111-8111-111111111111",
      redirectUri: "https://afiliasiku.test/auth/tiktok/callback",
      now,
    });
    expect(again.ok).toBe(false);
  });

  it("keeps pinterest on the manual kit until the flag is on", async () => {
    const seeded = await seedAccount({ platform: "pinterest", mime: "image/jpeg", withToken: true });
    const scheduleId = await insertClaimedSchedule({
      accountId: seeded.accountId,
      productId: seeded.productId,
      mediaId: seeded.mediaId,
      platform: "pinterest",
    });
    const deps: EngineDeps = { env, fetch: async () => new Response("nope", { status: 500 }), now: Date.now() };
    const result = await advancePublish(env.DB, scheduleId, deps);
    expect(result).toEqual({ action: "done", phase: "manual_kit" });
  });
});
