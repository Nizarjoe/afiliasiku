import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { base32Decode, totpCode, totpStep } from "../src/crypto";
import { adminManifest } from "../src/routes";
import { resetDb, seedAccount } from "./db";
import { api, samplePath } from "./http";
import { signToken } from "./jwt";

beforeEach(async () => {
  await resetDb();
});

async function awayFromBoundary(): Promise<void> {
  const seconds = Math.floor(Date.now() / 1000) % 30;
  if (seconds >= 28) {
    await new Promise((resolve) => setTimeout(resolve, (30 - seconds + 1) * 1000));
  } else if (seconds <= 1) {
    await new Promise((resolve) => setTimeout(resolve, (2 - seconds) * 1000));
  }
}

describe("access jwt", () => {
  it("rejects every admin route without a jwt", async () => {
    const token = await signToken();
    for (const route of adminManifest) {
      const path = samplePath(route.path);
      const denied = await api(path, { method: route.method, origin: true });
      expect(denied.status, `${route.method} ${path}`).toBe(401);
      const allowed = await api(path, {
        method: route.method,
        origin: route.method !== "GET",
        token,
        body: route.method === "POST" ? {} : undefined,
      });
      expect(allowed.status, `${route.method} ${path} with jwt`).not.toBe(401);
    }
  });

  it.each([
    ["wrong aud", { aud: "other-aud" }],
    ["wrong iss", { iss: "https://evil.example" }],
    ["expired", { exp: Math.floor(Date.now() / 1000) - 10 }],
    ["nbf in the future", { nbf: Math.floor(Date.now() / 1000) + 600 }],
    ["unknown kid", { kid: "missing-kid" }],
    ["wrong email", { email: "other@example.com" }],
  ] as const)("rejects %s", async (_name, overrides) => {
    const token = await signToken(overrides);
    const response = await api("/api/admin/health", { token });
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "unauthorized" });
  });

  it("rejects a garbage assertion", async () => {
    const response = await api("/api/admin/health", { token: "not-a-jwt" });
    expect(response.status).toBe(401);
  });

  it("allows the owner", async () => {
    const token = await signToken();
    const response = await api("/api/admin/health", { token });
    expect(response.status).toBe(200);
    const body = await response.json<{ ok: boolean }>();
    expect(body.ok).toBe(true);
  });
});

describe("origin and totp step-up", () => {
  it("rejects cross-origin writes and allows the configured origin", async () => {
    const token = await signToken();
    const missing = await api("/api/admin/oauth/start", {
      method: "POST",
      token,
      body: { platform: "instagram" },
    });
    expect(missing.status).toBe(403);
    const wrong = await api("/api/admin/oauth/start", {
      method: "POST",
      token,
      body: { platform: "instagram" },
      headers: { origin: "https://evil.example" },
    });
    expect(wrong.status).toBe(403);
    const ok = await api("/api/admin/oauth/start", {
      method: "POST",
      token,
      origin: true,
      body: { platform: "instagram" },
    });
    expect(ok.status).toBe(200);
  });

  it("requires a fresh totp code and rejects a replay", async () => {
    await awayFromBoundary();
    const token = await signToken();
    const seeded = await seedAccount({ platform: "instagram" });
    const setup = await api("/api/admin/totp/setup", {
      method: "POST",
      token,
      origin: true,
      headers: { "x-setup-token": env.SETUP_TOKEN },
    });
    expect(setup.status).toBe(200);
    const setupBody = await setup.json<{ secret: string }>();
    const blocked = await api(`/api/admin/accounts/${seeded.accountId}/disconnect`, {
      method: "POST",
      token,
      origin: true,
    });
    expect(blocked.status).toBe(403);
    expect(await blocked.json()).toEqual({ error: "step_up_required" });
    const code = await totpCode(base32Decode(setupBody.secret), totpStep(Date.now()));
    const confirm = await api("/api/admin/totp/confirm", {
      method: "POST",
      token,
      origin: true,
      body: { code },
    });
    expect(confirm.status).toBe(200);
    const replay = await api("/api/admin/totp/confirm", {
      method: "POST",
      token,
      origin: true,
      body: { code },
    });
    expect(replay.status).toBe(401);
    expect(await replay.json()).toEqual({ error: "totp_replay" });
    const disconnect = await api(`/api/admin/accounts/${seeded.accountId}/disconnect`, {
      method: "POST",
      token,
      origin: true,
    });
    expect(disconnect.status).toBe(200);
  });
});
